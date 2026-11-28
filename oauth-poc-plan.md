# POC Plan: OIDC login with backend callback (BFF)

## 1. Goal
Demonstrate the authentication workflow: who redirects where, who receives the authorization code, who exchanges it, and who holds the tokens.

Flow: Authorization Code + PKCE with OpenID Connect. The NestJS backend is a confidential client.

## 2. Scope
**In:** login, callback, code exchange, app session, "who am I", readable logs, README.

**Out:** option B (frontend-only flow), attack demos, logout, refresh tokens, database, payments, UI polish, responsive design, production deployment.

Do not add anything out of scope. The normal protections of the flow (state, nonce, PKCE, ID token validation) are required.

## 3. Stack
| Part | Choice | Browser-facing address |
|---|---|---|
| Frontend | Vue 3 + Vite | http://localhost:5173 |
| Backend | NestJS (runs on the host, port 3000) | reached through the Vite proxy |
| Provider | Keycloak in Docker Compose, `start-dev` | http://localhost:8080 |
| OIDC library | `openid-client` | |
| Session | `express-session`, in-memory store (POC only) | |

- Only Keycloak runs in Docker.
- Use current stable versions, check their official documentation, and pin them (no `latest` image tag).
- Do not hand-write the OAuth/OIDC protocol or token validation.

## 4. URLs and proxy
- Vite proxies `/auth` and `/api` to `http://localhost:3000`. Vue must not use these prefixes for its own pages.
- Redirect URI, identical in Keycloak and NestJS: `http://localhost:5173/auth/callback`
- The backend takes this URI from configuration. When processing the callback, build the callback URL from this public address plus the received query string, not from the proxied host.
- Issuer: `http://localhost:8080/realms/poc`
- The library may reject plain HTTP by default. Allow it for this local POC only, through an explicit setting, with a comment.
- CORS should not be needed.

## 5. Keycloak setup (automated)
Provide a realm import file, loaded at startup with `--import-realm`:
- Realm: `poc`
- Client: `payment-poc-backend`
  - OpenID Connect, client authentication ON (confidential)
  - Standard flow ON; implicit flow and direct access grants OFF
  - PKCE required, method S256
  - Refresh-token issuance disabled for this client in the automated realm import (`use.refresh.tokens: "false"`). Verify that the code exchange response contains no refresh token; report only presence or absence, never token values.
  - Valid redirect URI: exactly the one in section 4
  - A local-only dummy client secret
- One fake user: `patient1`, enabled, with a non-temporary dummy password, first name, last name, verified fake email, and no required actions
- Admin account for the console, set through environment variables, local-only values

An import skips a realm that already exists. Document how to reset Keycloak after changing the import file.

## 6. Backend routes
**GET /auth/login**
1. Generate `state`, `nonce` and PKCE `code_verifier`.
2. Store them in the server-side session.
3. Save the session, then redirect (302) to Keycloak with: client_id, redirect_uri, response_type=code, scope `openid profile email`, state, nonce, code_challenge, method S256.

**GET /auth/callback**
1. Read the temporary values from the session. If missing, or if the provider returned an error, fail with a clear message.
2. Using the library: check `state`, exchange the code with the `code_verifier` and client authentication, and validate the ID token including `nonce`.
3. Regenerate the session ID.
4. Store the user's `iss`, `sub`, name and email in the new session. Keep tokens server-side only.
5. Make sure the temporary values are gone, save the session, redirect to `/`.

**GET /api/me**
- With an authenticated session: return name, email and `sub`.
- Otherwise: 401.
- Never return tokens.

Session cookie: HttpOnly, SameSite=Lax, path `/`. `Secure` is off only because this POC uses HTTP on localhost.

## 7. Frontend
One page:
- On load, call `/api/me`.
- On 401, show a "Connect" button.
- The button does a **full page navigation** to `/auth/login` (not fetch, Axios or a Vue Router navigation).
- When authenticated, show "Hello, <name>" and the `sub`.

The frontend has no OAuth library, client secret or token.

## 8. Logs
Add numbered, plain-language backend logs:
1. Login requested
2. state, nonce and PKCE values created
3. Redirecting browser to Keycloak
4. Callback received with a code
5. Exchanging code (server to server)
6. Tokens received and ID token validated
7. App session created
8. /api/me answered

Never log full codes, tokens, secrets, cookies or the code_verifier. Show only whether they are present, or a short masked form. Check that default request logging doesn't print the callback query string.

## 9. Deliverables
- `docker-compose.yml` and the realm import file
- `backend/` and `frontend/`
- `.env.example` with all settings and local dummy values; real `.env` files ignored by Git
- `README.md` containing:
  - prerequisites, start, stop and reset commands
  - a sequence diagram (Mermaid) of the implemented flow
  - a short demo script (section 11)

## 10. Build order
Verify each step before the next.
1. Keycloak starts, the realm is imported, and `/realms/poc/.well-known/openid-configuration` responds.
2. NestJS and Vue start, and the proxy works.
3. `/auth/login` shows the Keycloak login page.
4. The callback and code exchange succeed.
5. `/api/me` and the Vue page show the user.
6. Logs and README are complete.

## 11. Demo script
1. Open a new private window. Open DevTools > Network and enable "Preserve log".
2. Open http://localhost:5173. `/api/me` returns 401.
3. Click Connect: see the redirect from `/auth/login` to Keycloak.
4. Log in as `patient1`.
5. See Keycloak redirect to `/auth/callback?code=...&state=...`.
6. In the backend logs, see the code exchange. The browser makes no token request.
7. See the page greet the patient. In DevTools, show that the app gave the browser a session cookie, and that no OAuth tokens appear in the app's responses, URLs or web storage. Keycloak sets its own cookies for its login session; these are separate.

To replay, close all private windows and open a new one.

## 12. Done when
- [ ] A clean start works by following only the README
- [ ] No manual configuration in the Keycloak console is needed
- [ ] The full login works in a browser
- [ ] `/api/me` returns 401 before login and the user after it
- [ ] The app sends no OAuth tokens to the browser
- [ ] Logs show the numbered steps without secrets

## 13. Rules for the agent
- Share a short implementation plan before coding.
- If something conflicts with this plan or can't be done, stop and explain.
- Don't silently disable a protection to make the login work.
- Report what you actually ran and tested, and what you could not test.
