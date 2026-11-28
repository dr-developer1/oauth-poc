import type {} from 'express-session';

declare module 'express-session' {
  interface SessionData {
    login?: { state: string; nonce: string; verifier: string };
    user?: { iss: string; sub: string; name: string; email: string };
    tokens?: { accessToken: string; idToken: string };
  }
}
