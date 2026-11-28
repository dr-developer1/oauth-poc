import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import type { Request } from 'express';
import * as oidc from 'openid-client';
import type { Provider } from './oidc.provider.js';

export const PROVIDER = Symbol('OIDC provider');

@Injectable()
export class AuthService {
  private readonly logger = new Logger('AuthController');

  constructor(@Inject(PROVIDER) private readonly provider: Provider) {}

  async startLogin(session: Request['session']): Promise<string> {
    this.logger.log('1. Login requested');
    // Keep the expected state, nonce and PKCE verifier in the server session.
    const state = oidc.randomState();
    const nonce = oidc.randomNonce();
    const verifier = oidc.randomPKCECodeVerifier();
    const challenge = await oidc.calculatePKCECodeChallenge(verifier);
    session.login = { state, nonce, verifier };
    this.logger.log('2. State, nonce and PKCE values created');

    const authorizationUrl = oidc.buildAuthorizationUrl(this.provider.config, {
      redirect_uri: this.provider.redirectUri.href,
      response_type: 'code',
      scope: 'openid profile email',
      state,
      nonce,
      code_challenge: challenge,
      code_challenge_method: 'S256',
    });

    // Persist the values before the browser leaves for Keycloak.
    await this.save(session);
    this.logger.log('3. Redirecting browser to Keycloak');
    return authorizationUrl.href;
  }

  async completeLogin(req: Pick<Request, 'session'>, query: string): Promise<void> {
    // Use the public callback address and preserve the incoming query for the library.
    const callbackUrl = new URL(this.provider.redirectUri);
    callbackUrl.search = query;

    const login = req.session.login;
    if (!login) throw new BadRequestException('No pending login. Start again from the app.');
    if (callbackUrl.searchParams.has('error')) {
      throw new BadRequestException('Keycloak returned a login error. Start again from the app.');
    }
    if (!callbackUrl.searchParams.get('code')) {
      throw new BadRequestException('The login callback did not contain a code.');
    }
    this.logger.log('4. Callback received with a code');

    // Consume the temporary values before exchanging the one-time code.
    delete req.session.login;
    await this.save(req.session);
    this.logger.log('5. Exchanging code (server to server)');
    const tokens = await oidc.authorizationCodeGrant(this.provider.config, callbackUrl, {
      expectedState: login.state,
      expectedNonce: login.nonce,
      pkceCodeVerifier: login.verifier,
      idTokenExpected: true,
    }).catch(() => {
      // Provider or library errors can include sensitive request details.
      throw new BadRequestException('Could not verify the login callback or complete the code exchange.');
    });
    const claims = tokens.claims();
    if (!claims || !tokens.id_token || typeof claims.name !== 'string' || typeof claims.email !== 'string') {
      throw new BadRequestException('Keycloak did not provide the expected user profile.');
    }
    if (tokens.refresh_token !== undefined) {
      this.logger.warn('Unexpected refresh token present; login stopped.');
      throw new BadRequestException('Unexpected refresh token from Keycloak. Check the realm import.');
    }
    this.logger.log('6. Tokens received and ID token validated (refresh token absent)');

    // Rotate the session ID at login and keep tokens only in the new server session.
    await new Promise<void>((resolve, reject) => {
      req.session.regenerate((error) => error ? reject(error) : resolve());
    });
    req.session.user = { iss: claims.iss, sub: claims.sub, name: claims.name, email: claims.email };
    req.session.tokens = { accessToken: tokens.access_token, idToken: tokens.id_token };
    await this.save(req.session);
    this.logger.log('7. App session created');
  }

  private save(session: Request['session']): Promise<void> {
    return new Promise((resolve, reject) => {
      session.save((error) => error ? reject(error) : resolve());
    });
  }
}
