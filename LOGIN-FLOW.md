# What happens when you click Connect?

**Keycloak checks your password. NestJS handles the tokens. Vue only gets your profile.**

## Who runs where?

| Address | What runs there |
| --- | --- |
| `http://localhost:5173` | Vite, the dev server. It serves the Vue page and is the browser's entry point to our app. |
| `http://localhost:3000` | NestJS, our backend. It owns `/auth/login`, `/auth/callback`, and `/api/me`. |
| `http://localhost:8080` | Keycloak. It shows the login form, checks your password, and issues codes and tokens. |

### How and why Vite forwards requests

In [`frontend/vite.config.ts`](frontend/vite.config.ts), `server.proxy` tells Vite where to send paths beginning with `/auth` or `/api`:

```ts
proxy: {
  '/auth': 'http://localhost:3000',
  '/api': 'http://localhost:3000',
},
```

When a request matches, Vite sends it to NestJS with the same path, query parameters, and cookie, then relays NestJS's response. **Forwarding is not a redirect:** the browser stays on port `5173` and never needs to request port `3000` directly. A **302 redirect**, by contrast, tells the browser to make a new request to the address in the response's `Location` header.

This gives the browser one address for both Vue and our API. Vue can call `/api/me` with a relative URL, without needing cross-origin (CORS) configuration between the frontend and backend. `/auth/callback` is a NestJS route, **not a Vue page**, even though its browser-facing URL uses port `5173`.

## Login at a glance

In the diagram, arrows between the browser and NestJS go through Vite. The token exchange between NestJS and Keycloak does not.

```text
Browser / Vue                         NestJS (our backend)                  Keycloak
|                                     |                                     |
| GET /api/me                         |                                     |
|------------------------------------>|                                     |
| 401: Not signed in                  |                                     |
|<------------------------------------|                                     |
|                                     |                                     |
| 1. Click Connect: GET /auth/login   |                                     |
|------------------------------------>|                                     |
|                                     | Save a pending login                |
| 2. Redirect (302) to Keycloak       |                                     |
|    + set app session cookie         |                                     |
|<------------------------------------|                                     |
|                                     |                                     |
| 3. Follow the redirect and submit your password on Keycloak               |
|-------------------------------------------------------------------------->|
| 4. Redirect (302) to /auth/callback?code=ABC&state=XYZ                    |
|<--------------------------------------------------------------------------|
|                                     |                                     |
| 5. Follow the redirect: send        |                                     |
|    code, state and app cookie       |                                     |
|------------------------------------>|                                     |
|                                     | Check state                         |
|                                     | 6. Exchange code using PKCE         |
|                                     |------------------------------------>|
|                                     | Return ID token and access token    |
|                                     |<------------------------------------|
|                                     | Verify ID token and nonce           |
|                                     | Store tokens and rotate session ID  |
|                                     |                                     |
| 7. Redirect (302) back to /         |                                     |
|    + replace app session cookie     |                                     |
|<------------------------------------|                                     |
|                                     |                                     |
| 8. Vue asks for GET /api/me         |                                     |
|    Browser sends the new cookie     |                                     |
|------------------------------------>|                                     |
| 200: name, email, sub               |                                     |
|<------------------------------------|                                     |
Vue shows "Hello, Demo Patient"
```

## Step by step

### 1–3. Start the login and sign in on Keycloak

When Vue first loads, it calls `/api/me`. NestJS returns `401` because there is no signed-in session yet, so Vue shows **Connect**.

Clicking **Connect** sends the browser to `/auth/login`. NestJS creates a pending login in server memory. It saves three random values: `state` to match the callback to this login, a `nonce` to match the ID token to this login, and a private PKCE *verifier*. NestJS sends a `302` to Keycloak with `state`, `nonce`, and the PKCE *challenge* (a SHA-256 fingerprint of the verifier). The verifier itself stays on the server for now.

That same `302` sets our app's session cookie, **`poc.sid`**. The browser saves it before following the redirect. The cookie is set by NestJS, not Vue or Keycloak. On Keycloak's page, you submit your username and password **to Keycloak**, not to NestJS.

### 4. Keycloak tells the browser to go back to our app

Once Keycloak accepts your credentials, it returns a response like this:

```http
HTTP/1.1 302 Found
Location: http://localhost:5173/auth/callback?code=ABC&state=XYZ
```

The registered callback is **`http://localhost:5173/auth/callback`**. `ABC` and `XYZ` are examples; a real redirect uses that login's values and may include extra parameters. The `code` is a short-lived, one-time ticket, not an OAuth token. `state` is the value NestJS sent at the start. **Keycloak tells the browser where to go; it doesn't call the callback itself.**

### 5. The browser delivers the code, state, and app cookie

The browser follows `Location` automatically. No Vue code runs the callback. The browser's new request looks roughly like this (all values are examples):

```http
GET /auth/callback?code=ABC&state=XYZ HTTP/1.1
Host: localhost:5173
Cookie: poc.sid=OLD_SESSION
```

The URL comes from Keycloak. **The cookie comes from the browser's cookie store**: it's the one NestJS set in step 2. Vite sees `/auth`, so it forwards the request to NestJS on port `3000`. NestJS uses `poc.sid` to look up the pending login, where it can find the original state, nonce, and PKCE verifier. If there is no pending login, it stops. The OIDC library checks that the returned `state` matches the saved value before exchanging the code. **The user is not signed in to our app yet.**

### 6. NestJS trades the code for tokens and checks the identity

While the browser waits for the callback response, NestJS calls Keycloak's token endpoint directly. It authenticates as the app and sends the one-time code and the original PKCE verifier. Keycloak checks the code and verifies that the verifier matches the challenge from the initial redirect. A code alone isn't enough.

Keycloak sends an **ID token** (who signed in) and an **access token** (for calling a protected API) to NestJS, with no refresh token in this demo. NestJS verifies the ID token's signature with Keycloak's public keys and checks its nonce. If validation fails, no signed-in session is created. The browser never makes this token request and doesn't receive either token.

### 7. NestJS replaces the cookie and redirects back to Vue

NestJS creates a new session ID and saves the user's profile and tokens in that server-side session. Its callback response has `Location: /` and sets a new value for `poc.sid`. Vite relays this response, the browser replaces the old cookie, and then it loads `http://localhost:5173/`.

The cookie is only a reference to the session. It doesn't hold your password, tokens, or profile. It's `HttpOnly`, so Vue's JavaScript can't read it, but the browser can still send it on requests to the app.

### 8. Vue asks NestJS who is signed in

Vue calls `/api/me` again. The browser automatically attaches the new `poc.sid`, Vite forwards the request, and NestJS looks up the signed-in session. This time NestJS returns `200` with `name`, `email`, and `sub` (Keycloak's identifier for the user). Vue displays **Hello, Demo Patient**. `/api/me` reads from the session; it doesn't use the access token or call Keycloak.

## See it in the browser

Before clicking **Connect**, open DevTools → **Network** and turn on **Preserve log**. After signing in, filter for `callback` to see `/auth/callback` return `302`. Clear the filter to see the next request load `/` and the new `/api/me` return `200`. Compare that with the `401` from before login. To find the app cookie, open **Application → Cookies → `http://localhost:5173`** and look for `poc.sid`. Don't copy actual codes or cookie values into notes or screenshots.

For setup and the live walkthrough, see [README.md](README.md).
