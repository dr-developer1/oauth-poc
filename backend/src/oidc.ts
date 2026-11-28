import * as oidc from 'openid-client';

export function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}; see .env.example`);
  return value;
}

export async function discoverProvider() {
  const issuer = new URL(env('OIDC_ISSUER'));
  const redirectUri = new URL(env('OIDC_REDIRECT_URI'));
  if (redirectUri.href !== 'http://localhost:5173/auth/callback') {
    throw new Error('This POC requires the localhost callback from .env.example.');
  }
  const allowLocalHttp = process.env.OIDC_ALLOW_LOCAL_HTTP === 'true' &&
    issuer.hostname === 'localhost' && issuer.protocol === 'http:';

  const config = await oidc.discovery(
    issuer,
    env('OIDC_CLIENT_ID'),
    undefined,
    oidc.ClientSecretBasic(env('OIDC_CLIENT_SECRET')),
    {
      execute: [
        // Opt in to HTTP only for the localhost Keycloak demo.
        ...(allowLocalHttp ? [oidc.allowInsecureRequests] : []),
        // The code grant does not verify the ID token signature by default.
        oidc.enableNonRepudiationChecks,
      ],
    },
  );
  for (const endpoint of ['authorization_endpoint', 'token_endpoint', 'jwks_uri'] as const) {
    const url = config.serverMetadata()[endpoint];
    if (!url || new URL(url).origin !== issuer.origin) {
      throw new Error(`Expected a same-origin Keycloak ${endpoint}`);
    }
  }
  return { config, redirectUri };
}

export type Provider = Awaited<ReturnType<typeof discoverProvider>>;
