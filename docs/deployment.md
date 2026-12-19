# Production Deployment

## Architecture & Live Endpoints

- **Frontend (Vercel):** `https://spendwise-web-2026.vercel.app`
- **Backend (Railway):** `https://spendwise-backend-production-6d076317.up.railway.app`
- **Database:** Neon PostgreSQL

All browser API and authentication requests go to the Vercel origin under `/api/*` and are rewritten by `client/vercel.json` to the Railway backend.

---

## Railway Backend

The repository does not contain a `railway.json`, `railway.toml`, `Procfile`, or `Dockerfile`. Railway service settings are managed in the Railway dashboard and must be verified there.

Based on `server/package.json` and `server/src/server.js`:

- **Root directory:** `server` (verify in Railway service settings)
- **Install / build command:** `npm ci --omit=dev` (or `npm ci`; verify in Railway service settings)
- **Start command:** `npm start` (`node src/server.js` in `server/package.json`)
- **Node.js runtime:** Tested on Node `22.20.0` (`.github/workflows/ci.yml` uses Node `22`; verify the configured Node version in Railway)
- **Port & host binding:** `server/src/server.js` binds to `0.0.0.0` on `process.env.PORT || 5000` (Railway injects `PORT`)
- **Health check path:** `/api/health` (verify in Railway service settings)

### Required Railway Environment Variables

Set these environment variables in Railway's service variables. Keep credentials out of source control, logs, tickets, and shell history.

- `NODE_ENV=production` — enables production Better Auth cookie settings (`useSecureCookies: true`), strict HTTPS origin validation in `server/src/config/webConfig.js`, and TLS enforcement in `server/src/config/db.js`.
- `DATABASE_URL` — Neon PostgreSQL **pooled** connection string for the running service. `server/src/config/databaseUrl.js` accepts `sslmode=require` or `verify-full`, applies `ssl: { rejectUnauthorized: true }` itself, and rejects insecure SSL modes (`disable`, `no-verify`, `prefer`) and `host` / `ssl*` / `uselibpqcompat` query overrides.
- `BETTER_AUTH_SECRET` — unique, high-entropy secret of at least 32 characters (enforced at startup in `server/src/config/auth.js` when `NODE_ENV=production`).
- `BETTER_AUTH_URL` — `https://spendwise-web-2026.vercel.app` (must be the exact public HTTPS frontend origin with no trailing path, query, hash, or credentials, validated by `server/src/config/webConfig.js`).
- `CLIENT_URL` — `https://spendwise-web-2026.vercel.app` (must be the exact public HTTPS frontend origin; used for CORS in `server/src/app.js` and Better Auth `trustedOrigins` in `server/src/config/auth.js`).

> [!NOTE]
> `PORT` is supplied by Railway at runtime. Verify all variable names and values in the Railway dashboard—repository files cannot confirm live dashboard configuration.

---

## Vercel Frontend

Vercel routing and headers are configured in `client/vercel.json`. Project-level dashboard settings (root directory, framework preset, install/build commands, and output directory) cannot be verified from repository files alone and must be confirmed in the Vercel dashboard.

Based on `client/package.json` and `client/vercel.json`:

- **Root directory:** `client` (verify in Vercel project settings)
- **Framework preset:** Vite (verify in Vercel project settings)
- **Build command:** `npm run build` (`vite build` in `client/package.json`)
- **Output directory:** `dist` (Vite default)
- **Environment variables:** No frontend database or auth secrets are needed on Vercel. (`client/.env.example` lists `VITE_API_URL` for reference, but `client/src/lib/api.js` and `client/src/lib/auth-client.js` use relative `/api` paths.)

### How the Vercel `/api/*` Rewrite Works

`client/vercel.json` defines:

1. **API Rewrite:** Forwards `/api/:path*` to `https://spendwise-backend-production-6d076317.up.railway.app/api/:path*`.
2. **No-Store Cache Headers:** Applies `Cache-Control: private, no-store, max-age=0`, `CDN-Cache-Control: no-store`, `Vercel-CDN-Cache-Control: no-store`, and `x-vercel-enable-rewrite-caching: 0` to `/api/:path*` (reinforced by `server/src/app.js` on `/api`).
3. **SPA Fallback:** Rewrites `/(.*)` to `/index.html` so direct navigation to client routes (`/dashboard`, `/transactions`, `/spaces`, `/categories`, `/budgets`, `/login`, `/register`) resolves in the React Router SPA.

Because `client/vercel.json` hardcodes the Railway backend origin statically, updating the Railway service domain requires updating `client/vercel.json` and redeploying the frontend.

---

## Better Auth Production Requirements

In `server/src/config/auth.js` and `server/src/app.js`:

- **Trusted Origins & Base URL:** `BETTER_AUTH_URL` and `CLIENT_URL` must both be set to the exact public HTTPS Vercel origin (`https://spendwise-web-2026.vercel.app`). `server/src/config/webConfig.js` rejects HTTP origins or URLs with paths in production.
- **CORS:** `server/src/app.js` enables CORS for `webConfig.clientUrl` with `credentials: true`.
- **Secure Session Cookies:** In production, Better Auth sets `useSecureCookies: true` and `defaultCookieAttributes: { secure: true, httpOnly: true, sameSite: 'lax' }`. Because the Vercel rewrite keeps browser requests on `spendwise-web-2026.vercel.app`, the browser stores host-only session cookies on the frontend origin.
- **Preview Deployments:** `trustedOrigins` and CORS only allow the single `CLIENT_URL` origin. Do not point Vercel preview deployments at the production Railway API; use a separate staging backend and database with matching origins if preview testing is needed.

---

## Production Verification Endpoints

After deploying, verify both endpoints through the Vercel rewrite and directly on Railway:

- **Liveness check (`GET /api/health`):**
  - `https://spendwise-web-2026.vercel.app/api/health`
  - `https://spendwise-backend-production-6d076317.up.railway.app/api/health`
  - Expected: `200 OK` with `{ "status": "ok", "service": "spendwise-api", "timestamp": "..." }`.
- **Database readiness check (`GET /api/health/db`):**
  - `https://spendwise-web-2026.vercel.app/api/health/db`
  - `https://spendwise-backend-production-6d076317.up.railway.app/api/health/db`
  - Expected: `200 OK` with `{ "status": "ok", "database": "connected", "timestamp": "..." }` (returns `503` if Neon is unreachable).
- **Auth & Session Flow:** Confirm in the browser on `https://spendwise-web-2026.vercel.app` that sign-up/sign-in preserves `Set-Cookie`, `GET /api/me` succeeds, session persistence survives a page reload, and sign-out clears the session.

---

## Controlled Database Initialization and Migrations

Do not run migrations on every application startup. Use a reviewed, authorized one-off administrative environment with securely injected credentials. Take a backup or confirm Neon restore availability first, and rehearse on an isolated branch. Use a **direct** Neon connection for schema operations and never print the connection URL. Confirm the selected project, branch, and database in the Neon console before applying anything. Run only one migration operator at a time.

1. Inspect the target schema and `schema_migrations` with a trusted read-only database console. For an existing deployment, reconcile the recorded migrations and Better Auth tables before proceeding.
2. For a new empty database, generate the Better Auth schema using the CLI matching the installed Better Auth version and `src/config/auth.js` from `server`. For the currently locked version, the command is:

   ```bash
   npx --yes auth@1.7.29 generate --config ./src/config/auth.js --output <review-file.sql>
   ```

   Inject the required environment settings securely. Review the generated SQL and apply it through the authorized database console before application migrations. Do not apply the test schema or test-only scripts to production. Migration 001 requires the Better Auth `"user"` table. Email/password auth also needs its session, account, and verification tables. For existing auth tables, review a schema diff rather than executing a fresh create script.
3. Review the pending SQL in `server/src/db/migrations` (`001_initial_app_schema.sql`, `002_financial_space_soft_deletion.sql`). With the verified target's direct URL securely supplied as `DATABASE_URL` in the one-off process, run `npm run db:migrate` from `server`. The runner (`server/src/db/migrate.js`) records each filename in `schema_migrations` and applies each pending migration in a transaction. Migration 002 replaces indexes and adds the soft-delete column and constraint—review its locking and deployment window before applying.
4. Verify the expected auth and application tables and recorded migration filenames using read-only queries. Confirm the deployed `/api/health` and `/api/health/db` responses, then test registration, login, session persistence, logout, and a financial workflow with an authorized test account.

The guarded `db:test:*` commands are for the disposable local test database only (`server/test/database/README.md`). Never use them against production.
