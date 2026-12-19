# SpendWise — Security Documentation

This document describes the security architecture, implemented protections, configuration safeguards, and known limitations of **SpendWise**, verified directly against the repository's source code, SQL migrations, and deployment configuration.

> [!NOTE]
> No security system is absolute, and live Railway, Vercel, and Neon dashboard settings cannot be verified from repository files alone. Implemented protections are explicitly distinguished from recommended future improvements below.

---

## 1. Security Overview

SpendWise applies layered security controls across the request lifecycle:

- **Authentication & Sessions:** Better Auth (`server/src/config/auth.js`) with `HttpOnly`, `Secure`, `SameSite=Lax` cookies in production.
- **Authorization & Isolation:** `requireAuth` middleware (`server/src/middleware/requireAuth.js`) paired with `user_id`-scoped SQL queries and PostgreSQL composite foreign keys.
- **Input Validation & SQL Safety:** Zod schema validation (`server/src/middleware/validate.js`) and parameterized `pg` queries.
- **Transport & Proxy Security:** Strict TLS verification for Neon PostgreSQL (`server/src/config/databaseUrl.js`), strict HTTPS origin checks (`server/src/config/webConfig.js`), `no-store` cache headers, and Vercel same-origin `/api/*` rewriting (`client/vercel.json`).

---

## 2. Authentication — Better Auth

Authentication is handled by **Better Auth** (`better-auth`) mounted in `server/src/app.js` via `app.all('/api/auth/{*any}', toNodeHandler(auth))` **before** `express.json()` so Better Auth can process raw request bodies.

- **Method Enabled:** Email and password (`emailAndPassword: { enabled: true }` in `server/src/config/auth.js`).
- **Secret Enforcement:** In production (`NODE_ENV === 'production'`), `server/src/config/auth.js` throws at startup if `BETTER_AUTH_SECRET` is missing or shorter than 32 characters.
- **Onboarding Hook:** `databaseHooks.user.create.after` calls `ensureDefaultFinancialSpace(user.id)` (`server/src/services/onboardingService.js`) to idempotently create the user's `"General Finances"` space.

---

## 3. Session Management and Secure Cookies

- **Production Cookie Flags (`server/src/config/auth.js`):** When `webConfig.production` is `true`, Better Auth sets:
  - `advanced.useSecureCookies: true`
  - `advanced.defaultCookieAttributes: { secure: true, httpOnly: true, sameSite: 'lax' }`
- **Client Transport:** `client/src/lib/auth-client.js` and `client/src/lib/api.js` send `credentials: 'include'` on all requests.
- **Cache Prevention:** Both `server/src/app.js` (on `/api`) and `client/vercel.json` (on `/api/:path*`) set:
  - `Cache-Control: private, no-store, max-age=0`
  - `CDN-Cache-Control: no-store`
  - `Vercel-CDN-Cache-Control: no-store`
  - `x-vercel-enable-rewrite-caching: 0` (in `client/vercel.json`)

  This prevents shared CDNs or browser caches from storing session-bearing or financial responses.

---

## 4. Authorization and Protected Routes

- **Backend Enforcement (`server/src/middleware/requireAuth.js`):**
  - Applied to `/api/me` and all `/api/categories`, `/api/spaces`, `/api/transactions`, `/api/dashboard`, and `/api/budgets` routes.
  - Calls `auth.api.getSession({ headers: fromNodeHeaders(req.headers) })`.
  - Rejects missing or invalid sessions with `401 Unauthorized` (`{ status: 'error', message: 'Authentication required' }`).
- **Frontend Route Guards:** `client/src/components/ProtectedRoute.jsx` and `PublicOnlyRoute.jsx` control UI navigation, while backend `requireAuth` enforces actual API authorization.

---

## 5. User Data Isolation

User data isolation is enforced at **both** the application and database layers:

- **Application Layer:** Services (`spaceService.js`, `transactionService.js`, `categoryService.js`, `budgetService.js`, `dashboardService.js`) always derive `userId` from `req.user.id` (populated by `requireAuth` from the verified session) and include `user_id = $...` in `WHERE` clauses. Client payloads cannot supply or override `user_id`.
- **Database Layer (`001_initial_app_schema.sql`):** Composite unique constraints (`uq_financial_spaces_id_user`, `uq_categories_id_user`, `uq_categories_id_user_type`) and composite foreign keys (`fk_transactions_from_space`, `fk_transactions_to_space`, `fk_transactions_category`, `fk_budgets_space`, `fk_budgets_category`) guarantee at the SQL level that a user's transactions and budgets can only reference spaces and categories owned by that same `user_id`.

---

## 6. API Input Validation — Zod

`server/src/middleware/validate.js` validates `req.params`, `req.query`, and `req.body` using Zod `safeParse` before route handlers execute:

- Parsed, sanitized values are placed on `req.validated` without mutating `req.query` or `req.params`.
- Invalid requests fail fast with `400 Bad Request` and structured field errors.
- Validation schemas (`server/src/validations/*.js`) enforce UUID formats, enum allowlists, trimmed string lengths, `YYYY-MM-DD` calendar dates, `YYYY-MM` budget months, positive monetary formats (`^\d{1,10}(\.\d{1,2})?$`), and discriminated-union rules per transaction type.

---

## 7. SQL Injection Prevention

- All database queries in `server/src/services/*.js` and `server/src/db/*.js` use `node-postgres` (`pg`) parameterized queries (`$1`, `$2`, ...).
- Dynamic sorting in `transactionService.js` (`listTransactions`) maps Zod-validated `sort_by` and `sort_order` values through strict lookup objects (`SORT_COLUMN_MAP`, `SORT_ORDER_MAP`) before interpolating column/direction identifiers.

---

## 8. Database Security and Constraints

- **TLS Enforcement (`server/src/config/databaseUrl.js`):**
  - Parses and validates `DATABASE_URL` (`postgres:` or `postgresql:` only, no `%` in hostname).
  - Strips `sslmode` after checking: accepts only `require` or `verify-full` in production/remote environments, and rejects `disable`, `no-verify`, `prefer`, `host=...`, `ssl*`, and `uselibpqcompat` query overrides.
  - Sets `ssl: { rejectUnauthorized: true }` for all production and non-local connections.
- **Schema Integrity (`001_initial_app_schema.sql`, `002_financial_space_soft_deletion.sql`):**
  - `CHECK` constraints enforce positive amounts, valid space/category/transaction types, valid `from_space_id`/`to_space_id`/`category_id` combinations (`chk_transactions_rules`), and default space rules.
  - `ON DELETE RESTRICT` prevents deleting spaces or categories referenced by transactions or budgets.
- **Test Database Guards (`server/src/config/testDatabase.js`):** `TEST_DATABASE_URL` is strictly restricted to loopback hosts targeting `spendwise_test`, never falls back to `DATABASE_URL`, and suppresses loading `server/.env`.

---

## 9. Financial Space Ownership and Access Restrictions

Enforced in `spaceService.js`, `transactionService.js`, and `budgetService.js`:

- **Default Space Protection:** The `"General Finances"` space (`is_default = TRUE`) cannot be renamed, retyped, archived, or deleted.
- **Archived Space Restrictions:** Archived spaces (`status = 'archived'`) cannot be updated (`PUT /api/spaces/:id`) and cannot be used to create, update, or delete transactions or budgets (`400 Bad Request`).
- **Soft-Deleted Space Protection:** Spaces with `deleted_at IS NOT NULL` cannot be updated, archived, restored, or deleted again (`409 Conflict`) and are excluded from active listings.
- **Row-Level Locking:** Mutation transactions lock involved `financial_spaces` rows with `FOR UPDATE` in deterministic ascending UUID order to prevent race conditions and deadlocks.

---

## 10. CORS and Trusted Origins

- **CORS (`server/src/app.js`):** Configured with `cors({ origin: webConfig.clientUrl, credentials: true })`.
- **Better Auth (`server/src/config/auth.js`):** Configured with `trustedOrigins: [webConfig.clientUrl]` and `baseURL: webConfig.authBaseUrl`.
- **Production Origin Validation (`server/src/config/webConfig.js`):** In `NODE_ENV=production`, `requireHttpsOrigin` requires both `CLIENT_URL` and `BETTER_AUTH_URL` to be valid `https:` origins with no embedded username/password, path, query string, or hash.

---

## 11. Environment Variables and Secret Management

- **Source Control Exclusion (`.gitignore`):** Ignores `.env`, `.env.*` (allowing only `!.env.example` and `!.env.*.example`), `*.pem`, `*.key`, `*.p12`, `*.pfx`, `secrets/`, `.secrets/`, and `.neon`.
- **Error Sanitization:** `databaseUrl.js` and `testDatabase.js` throw fixed error messages that never echo back the raw `DATABASE_URL` or `TEST_DATABASE_URL` string.
- **CI Isolation (`.github/workflows/ci.yml`):** CI uses ephemeral local-only test credentials (`spendwise_ci_only_password`, CI-only `BETTER_AUTH_SECRET`) against a local `postgres:17-alpine` container.

---

## 12. Error Handling and Information Disclosure

- **Global Error Handler (`server/src/middleware/errorHandler.js`):**
  - Returns controlled status codes and messages for `AppError` and malformed JSON (`400`).
  - Logs `"Unhandled server error"` without returning stack traces or internal error details (`500` `{ status: 'error', message: 'Internal server error' }`).
- **Auth Middleware (`requireAuth.js`):** Logs `error.message` server-side and returns a generic `500` message to clients on session-check failures.
- **Database Health Check (`/api/health/db`):** Returns `{ status: 'error', database: 'disconnected' }` (`503`) on failure without exposing connection details or database names.

---

## 13. Production Security Configuration

- **Same-Origin Proxy (`client/vercel.json`):** Rewrites `/api/:path*` from `https://spendwise-web-2026.vercel.app` to `https://spendwise-backend-production-6d076317.up.railway.app/api/:path*`. Because browser requests stay on the Vercel origin, Better Auth cookies remain host-only, `HttpOnly`, `Secure`, and `SameSite=Lax`.
- **Preview Deployment Isolation:** Because `CLIENT_URL` only trusts one origin, Vercel preview deployments are blocked by CORS and Better Auth `trustedOrigins` from accessing the production API.

---

## 14. Security Audit Summary (Code-Observed)

Based on direct inspection of the repository (no external penetration test or live production dashboard audit was performed):

- **Verified Strengths:** Strong PostgreSQL user-isolation via composite FKs, strict `DATABASE_URL` TLS verification, strict production `https:` origin checks, `>= 32`-char `BETTER_AUTH_SECRET` check, `HttpOnly`/`Secure`/`SameSite=Lax` cookies, `no-store` API cache headers, Zod input validation, parameterized SQL, and isolated `spendwise_test` guards.
- **Unverified Outside Repository:** Live Railway and Vercel environment variable values, Railway/Vercel dashboard TLS/domain settings, and live Neon production branch roles/permissions.

---

## 15. Known Limitations and Future Improvements

The following controls are **not currently implemented** in the codebase and represent recommended future improvements:

1. **No Rate Limiting:** There is no rate-limiting middleware (e.g., `express-rate-limit`) on `/api/auth/*` (login/registration brute-force protection) or general API endpoints.
2. **No `helmet` Security Headers:** `server/src/app.js` does not use `helmet` to set standard HTTP security headers (`X-Content-Type-Options`, `Referrer-Policy`, `Strict-Transport-Security`, etc.) on backend responses.
3. **Missing `app.set('trust proxy', 1)`:** `server/src/app.js` does not configure Express `trust proxy` despite running behind Vercel's rewrite proxy and Railway's reverse proxy.
4. **No Graceful Shutdown:** `server/src/server.js` does not handle `SIGTERM`/`SIGINT` to drain HTTP connections and close `pg.Pool` cleanly on redeploys.
5. **Email Verification Not Enforced:** `"user"` includes `emailVerified`, but `server/src/config/auth.js` does not configure email verification or password-reset mail delivery.
6. **Single Trusted Origin:** `CLIENT_URL` supports only one origin, so staging/preview environments require a separate backend deployment.
