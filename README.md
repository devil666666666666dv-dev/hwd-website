# HWD Interior Design

Netlify + Decap CMS. Build with `node build.mjs`; publish `dist`.

Editable content: `site.json`. Uploaded photos: `uploads/`. CMS: `/admin/`, GitHub account required. Only the configured website owner with repository push access can enter the CMS.

CMS authentication uses the project's own Netlify Function rather than Netlify's shared OAuth broker. `build.mjs` copies `cms-auth.mjs` into the configured Functions directory. Run `npm test` before deployment.

GitHub OAuth App: HWD Website CMS (4061618). Keep Token expiration enabled. Add the exact Redirect URI `https://hwd-website.netlify.app/.netlify/functions/cms-auth`. Existing Netlify OAuth provider settings can remain while the replacement is tested.

In Netlify, add `CMS_GITHUB_CLIENT_SECRET` as a secret environment variable available to Functions in production, then deploy. Enter the full secret belonging to OAuth App 4061618. The client ID is public and pinned in the function. Never store the secret in this repository, static files, build output, logs, or chat.

The function uses a secure, HttpOnly, ten-minute state cookie and PKCE. It verifies the owner account and repository push access, requires an access token expiring within eight hours, and discards the refresh token. When GitHub expires the access token, sign in again; the function does not silently extend sessions. Provider failures are reported with sanitized error codes, without revealing credentials.

The pinned CMS vendor archive contains the official Decap CMS 3.18.0 distribution and its license notices; the build verifies its SHA-256 integrity and copies assets to the published admin directory.
