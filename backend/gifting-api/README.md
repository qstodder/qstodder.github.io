# Family gifting

The static page lives at `/gifting/`. This separate Cloudflare Worker serves its assets and same-origin API on the apex and www hosts, without changing the other site pages or the wedding Worker. Family answers and shared question definitions live in a dedicated D1 database. No family answers are stored in browser localStorage or committed to Git.

## Run locally

From this folder, install dependencies with `npm install`, copy `.dev.vars.example` to `.dev.vars`, then run:

```sh
npm run db:local
npm run dev
```

Open `http://localhost:8787/gifting/`. The example local password is `shoe`. The local D1 database is separate from production. Run validation tests with `npm test`.

If using the repository's already installed Wrangler, invoke `../wedding-api/node_modules/.bin/wrangler` instead of installing again.

## Deploy

1. Run `wrangler login` with an account that manages `qstodder.com`.
2. The production D1 binding is configured in `wrangler.jsonc`. For a different Cloudflare account, run `wrangler d1 create family-gifting` and replace the database ID with the returned value.
3. Run `wrangler d1 migrations apply DB --remote`.
4. Run `wrangler secret put GIFTING_PASSWORD` and enter `shoe` when prompted. The password is validated on the server, never embedded in the JavaScript sent to visitors.
5. Run `wrangler deploy`.

The Worker includes the assets from `../../gifting`, so deploying this Worker publishes the whole app without requiring a GitHub Pages push. Both `qstodder.com` and `www.qstodder.com` must be proxied through Cloudflare for the configured routes to work. Routes cover exactly `/gifting` and `/gifting/*`.

## Behavior

- Shared password with an opaque, HttpOnly session cookie, valid for 14 days. Lock revokes the current session.
- Ten login attempts per IP address in a 15-minute window. Sessions are stored as SHA-256 hashes, and expired sessions are cleaned on login.
- Every read/write of family data requires a valid session. Same-origin checks protect mutations.
- Full name is the only required profile field. Short answers, multiple choice (choose any), and either/or questions are supported. Either/or includes an optional no-preference answer.
- Anyone admitted may add/edit people and change the common questions. Removing a question hides its answers; retained data is not exposed in profile views. Editing active questions preserves answers belonging to removed questions.
- Optimistic version checks reject stale writes instead of overwriting someone else's changes. Close the form and refresh before retrying.
- A fresh database starts with sensible starter questions and no people. Test records remain local.

The short shared password is intended for the requested family entrance. Keep Cloudflare account credentials and local `.dev.vars` out of Git.
