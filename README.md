# Local OIDC login POC

Vue runs at `http://localhost:5173`. Vite forwards `/auth` and `/api` to NestJS on port `3000`. Keycloak runs in Docker on port `8080`; the `poc` realm, confidential client, and fake user are imported automatically. The browser gets an app session cookie, not OAuth tokens.

## Prerequisites

- Node.js `^22.18.0 || >=24.12.0` and pnpm (tested with Node 26.13.1 and pnpm 12.23.0).
- Docker running with Compose, and ports `5173`, `3000`, and `8080` free.

## Start

From the repository root:

```sh
test -f .env || cp .env.example .env
pnpm --dir backend install --frozen-lockfile
pnpm --dir frontend install --frozen-lockfile
docker compose up -d
```

Wait for discovery to respond (the first startup can take a few seconds):

```sh
curl -fsS --retry 20 --retry-all-errors --retry-delay 2 \
  http://localhost:8080/realms/poc/.well-known/openid-configuration
```

In one terminal, from the repository root:

```sh
pnpm --dir backend build
pnpm --dir backend start:prod
```

In another terminal:

```sh
pnpm --dir frontend dev
```

Open <http://localhost:5173>. Use `localhost`, not `127.0.0.1`, so the issuer, redirect URI, and browser session all match the configuration.

## Stop and reset

Stop both host processes with **Ctrl+C** in their terminals, then run `docker compose stop` to preserve the Keycloak volume. Stopping NestJS clears its in-memory sessions.

Keycloak skips import if the realm already exists. To apply a changed realm import or restore the original demo data, stop both host processes and run the following from the repo root. **This deletes this Compose project's Keycloak volume, including realm changes and Keycloak sessions.** It does not delete `.env` or project files.

```sh
docker compose down --volumes
docker compose up -d
```

Wait for discovery again, restart the two host processes as above, and use a new private browser window. For a simple replay without deleting data, close all private windows and open a new one.

## Flow

New to the flow? Start with the [step-by-step login walkthrough](LOGIN-FLOW.md). It explains why the callback URL uses port `5173`, how Vite forwards it to NestJS on port `3000`, and how the one-time code, tokens, and `poc.sid` session cookie move through the login.

```mermaid
sequenceDiagram
    participant B as Browser / Vue
    participant V as Vite
    participant N as NestJS
    participant K as Keycloak

    B->>V: GET /api/me
    V->>N: Forward request
    N-->>B: 401 via Vite
    B->>V: Connect: navigate to /auth/login
    V->>N: Forward request
    Note over N: Save state, nonce and PKCE verifier in session
    N-->>B: 302 to Keycloak + app session cookie (via Vite)
    B->>K: Authorize with state, nonce and S256 challenge
    B->>K: Submit fake user credentials
    K-->>B: 302 to public callback with code and state
    B->>V: GET /auth/callback with code, state and cookie
    V->>N: Forward callback and query unchanged
    Note over N: openid-client checks state
    N->>K: Exchange code with verifier and client authentication
    K-->>N: Access token + ID token, no refresh token
    N->>K: Fetch JWKS for signature verification when needed
    Note over N: Validate ID token and nonce, then rotate session ID and store tokens
    N-->>B: 302 to / + new app session cookie (via Vite)
    B->>V: GET /api/me with session cookie
    V->>N: Forward request
    N-->>B: 200 with name, email and sub (via Vite)
```

`backend/src/auth/` owns login and callback. `backend/src/session/` owns the session data shape and `/api/me`. `backend/src/main.ts` configures `express-session` with its in-memory store. `openid-client` explicitly enables ID-token signature verification. The library's local HTTP exception is enabled only for an HTTP issuer whose hostname is `localhost` and only when `OIDC_ALLOW_LOCAL_HTTP=true`. The `poc.sid` cookie uses `HttpOnly`, `SameSite=Lax` and `Path=/`; `Secure` is off only for this localhost HTTP demo. The demo settings and fake credentials are not for production.

## Demo script

1. Open a private window. In DevTools → Network, enable **Preserve log**. Open <http://localhost:5173> and find the `401` from `/api/me`.
2. Click **Connect**. Observe the full-page redirect from `/auth/login` to Keycloak.
3. Sign in as `patient1` using `POC_USER_PASSWORD` from `.env`. Find the request to `/auth/callback?code=…&state=…` (there may be other parameters). The authorization code is not an OAuth token.
4. Read NestJS logs 1–8. The initial `/api/me` 401 logs step 8 before login; steps 4–7 show the callback, server-side exchange, validation, and new session. Step 6 reports that no refresh token was issued. There should be no browser request to Keycloak’s token endpoint.
5. Confirm the page greets **Demo Patient** and shows the subject. Inspect the successful `/api/me` response for just `name`, `email`, and `sub`. Check that `poc.sid` changes at the callback and that no OAuth tokens appear in app responses, URLs or web storage. Keycloak’s own login cookies are separate from `poc.sid`. Do not copy code or cookie values into logs or slides.
