import { BadRequestException, Controller, Get, Header, Inject, Logger, Req, Res, UnauthorizedException } from '@nestjs/common';
import type { Request, Response } from 'express';
import * as oidc from 'openid-client';
import type { Provider } from './oidc.js';

export const PROVIDER = Symbol('OIDC provider');

declare module 'express-session' {
  interface SessionData {
    login?: { state: string; nonce: string; verifier: string };
    user?: { iss: string; sub: string; name: string; email: string };
    tokens?: { accessToken: string; idToken: string };
  }
}

@Controller()
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

  constructor(@Inject(PROVIDER) private readonly provider: Provider) {}

  @Get('auth/login')
  @Header('Cache-Control', 'no-store')
  async login(@Req() req: Request, @Res() res: Response) {
    this.logger.log('1. Login requested');
    // Keep the expected state, nonce and PKCE verifier in the server session.
    const state = oidc.randomState();
    const nonce = oidc.randomNonce();
    const verifier = oidc.randomPKCECodeVerifier();
    const challenge = await oidc.calculatePKCECodeChallenge(verifier);
    req.session.login = { state, nonce, verifier };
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
    await new Promise<void>((resolve, reject) => {
      req.session.save((error) => error ? reject(error) : resolve());
    });
    this.logger.log('3. Redirecting browser to Keycloak');
    res.redirect(302, authorizationUrl.href);
  }

  @Get('auth/callback')
  @Header('Cache-Control', 'no-store')
  @Header('Referrer-Policy', 'no-referrer')
  async callback(@Req() req: Request, @Res() res: Response) {
    // Use the public callback address and preserve the incoming query for the library.
    const callbackUrl = new URL(this.provider.redirectUri);
    const queryStart = req.originalUrl.indexOf('?');
    if (queryStart !== -1) callbackUrl.search = req.originalUrl.slice(queryStart);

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
    await new Promise<void>((resolve, reject) => {
      req.session.save((error) => error ? reject(error) : resolve());
    });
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
    await new Promise<void>((resolve, reject) => {
      req.session.save((error) => error ? reject(error) : resolve());
    });
    this.logger.log('7. App session created');
    res.redirect(302, '/');
  }

  @Get('api/me')
  @Header('Cache-Control', 'no-store')
  me(@Req() req: Request) {
    const user = req.session.user;
    this.logger.log(`8. /api/me answered (${user ? 200 : 401})`);
    if (!user) throw new UnauthorizedException();
    // Return only the profile fields the frontend needs, never session tokens.
    const { name, email, sub } = user;
    return { name, email, sub };
  }
}
