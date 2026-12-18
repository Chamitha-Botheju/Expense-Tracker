# Production deployment

## Render backend

Create a Node web service with root directory `server`, Node 22, build command
`npm ci --omit=dev`, start command `npm start`, and health check path
`/api/health`. Render supplies `PORT`. The server binds to `0.0.0.0` and
uses port 5000 locally when `PORT` is absent.

Set these environment variables in Render's secret/configuration settings.
Keep credentials out of source control, logs, tickets, and shell history.

- `NODE_ENV=production` enables production authentication settings and requires TLS.
- `NODE_VERSION` can be set to the tested version `22.20.0` in Render settings.
- `DATABASE_URL` is the Neon PostgreSQL connection URL. Use a pooled endpoint
  for the running service. Certificate and hostname verification are enabled.
  The driver accepts `sslmode=require` or `verify-full` and applies full
  verification itself. Insecure SSL modes and host overrides are rejected.
- `BETTER_AUTH_SECRET` is a unique, high-entropy secret of at least 32 characters.
- `BETTER_AUTH_URL` is the exact public HTTPS frontend origin when using the
  Vercel rewrite, with no path.
- `CLIENT_URL` is the same frontend origin, used for trusted origins and CORS.

Production cookies are secure, HTTP-only, and SameSite=Lax. With the rewrite,
the browser communicates with the frontend origin and stores host-only session
cookies there. Local development retains its HTTP defaults and Vite proxy.
Do not point preview deployments at the production API with untrusted origins.
Use a separate staging backend/database and matching origins for previews.

## Vercel frontend

Import the repository with root directory `client`, framework Vite, install
command `npm ci`, build command `npm run build`, and output directory `dist`.
Set `RENDER_BACKEND_ORIGIN` to the public HTTPS origin of the Render service,
without a path or credentials. This is a build-time setting read by
`client/vercel.js`. Redeploy after changing it. No frontend database or auth
secret is needed.

The rewrite forwards `/api/*` to Render while keeping browser requests on the
Vercel origin. API responses carry no-store headers at the backend and the
rewrite. The SPA fallback supports direct navigation to client routes.
Use the final frontend origin for both Render auth settings and redeploy after
the domain is known. Verify that the deployed proxy preserves Set-Cookie and
that sign-in, session retrieval, and sign-out work in the browser.

## Controlled database initialization and migrations

Do not run migrations on every application startup. Use a reviewed, authorized
one-off administrative environment with securely injected credentials. Take a
backup or confirm Neon restore availability first, and rehearse on an isolated
branch. Use a direct Neon connection for schema operations and never print
the connection URL. Confirm the selected project, branch, and database in the
Neon console before applying anything. Run only one migration operator at a time.

1. Inspect the target schema and `schema_migrations` with a trusted read-only
   database console. For an existing deployment, reconcile the recorded
   migrations and Better Auth tables before proceeding.
2. For a new empty database, generate the Better Auth schema using the
   CLI matching the installed Better Auth version and `src/config/auth.js`
   from `server`. For the currently locked version, the command is
   `npx --yes auth@1.7.29 generate --config ./src/config/auth.js --output <review-file.sql>`.
   Inject the required environment settings securely. Review the generated SQL
   and apply it through the authorized database console before application
   migrations. Do not apply the test schema or test-only scripts to production.
   Migration 001 requires the Better Auth `"user"` table. Email/password auth
   also needs its session, account, and verification tables. For existing auth
   tables, review a schema diff rather than executing a fresh create script.
3. Review the pending SQL in `server/src/db/migrations`. With the verified
   target's direct URL securely supplied as `DATABASE_URL` in the one-off
   process, run `npm run db:migrate` from `server`. The runner records each
   filename in `schema_migrations` and applies each pending migration in a
   transaction. Migration 002 replaces indexes and adds the soft-delete column
   and constraint. Review its locking and deployment window before applying.
4. Verify the expected auth and application tables and recorded migration
   filenames using read-only queries. Confirm the deployed `/api/health` and
   `/api/health/db` responses, then test registration, login, session persistence,
   logout, and a financial workflow with an authorized test account.

The guarded `db:test:*` commands are for the disposable local test database
only. Never use them against production.
