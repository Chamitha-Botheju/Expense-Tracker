# SpendWise — Testing Documentation

This document describes the testing strategy, test suites, disposable test database architecture, safety guards, and GitHub Actions CI pipeline for **SpendWise**, verified directly against `server/`, `client/`, and `.github/workflows/ci.yml`.

> [!NOTE]
> We do not claim live test execution results here unless run in the current environment; this document describes the implemented test suites, commands, and CI checks as configured in the repository.

---

## 1. Testing Overview

SpendWise uses **Vitest** across both the backend (`server/`) and frontend (`client/`):

- **Backend (`server/`):** 12 test files (7 unit test files + 5 PostgreSQL integration test files) using Vitest (`environment: 'node'`) and Supertest (`supertest` `^7.3.2`).
- **Frontend (`client/`):** 9 test files using Vitest (`environment: 'jsdom'`), `@testing-library/react`, `@testing-library/jest-dom`, and `@testing-library/user-event`, plus Oxlint (`oxlint`) for linting.
- **Root `package.json`:** Contains only `@neon/config` and `@neon/env` dependencies and defines no test scripts; all test commands are run from `server/` or `client/`.

---

## 2. Testing Strategy

- **Unit Tests (No Database Required):** Validate Zod request schemas, database URL TLS parsing, web origin validation, and test-database URL guards in isolation.
- **Backend Integration Tests (Guarded Disposable PostgreSQL):** Exercise real Express routes, Better Auth session cookies, middleware, services, and PostgreSQL constraints/triggers against an isolated `spendwise_test` database.
- **Frontend Component & Page Tests (jsdom):** Verify React components, auth flows, API client behavior, and page rendering in `jsdom` (`client/src/test/setup.js`).
- **Static Checks:** GitHub Actions also runs `node --check` on all backend `.js` files, `npm run lint` (`oxlint`), and `npm run build` (`vite build`) on the frontend.

---

## 3. Backend Testing

Configured in `server/vitest.config.js`:

- `environment: 'node'`
- `include: ['test/**/*.test.js']`
- `clearMocks: true`

Backend tests are split into `server/test/unit/` and `server/test/integration/`, supported by shared helpers in `server/test/helpers/` (`auth.js`, `database.js`, `requests.js`).

---

## 4. Unit Tests

Located in `server/test/unit/`:

| File | What It Verifies |
| :--- | :--- |
| `budgetValidation.test.js` | `createBudgetSchema`, `updateBudgetSchema`, `listBudgetsQuerySchema`, and `budgetIdParamSchema` (`YYYY-MM` month format, positive decimal amount rules, pagination bounds). |
| `categoryValidation.test.js` | `createCategorySchema`, `updateCategorySchema`, `listCategoriesQuerySchema`, and `categoryIdParamSchema` (`income`/`expense` enum, name trimming/length). |
| `transactionValidation.test.js` | `createTransactionSchema` discriminated union (`income`, `expense`, `transfer`, `opening_balance`), `updateTransactionSchema`, `listTransactionsQuerySchema` (`sort_by`, `sort_order`, date ranges, pagination). |
| `spaceValidation.test.js` | `createSpaceSchema`, `updateSpaceSchema`, `listSpacesQuerySchema`, and `spaceIdParamSchema` (custom space types, description normalization). |
| `databaseUrl.test.js` | `databaseConnectionOptions` and `isLocalDatabaseUrl`: permits local HTTP/no-TLS only in non-production, enforces `ssl: { rejectUnauthorized: true }` for remote/production hosts, rejects `sslmode=disable`/`no-verify`/`prefer` and `host`/`ssl*`/`uselibpqcompat` overrides, and ensures errors do not leak URL input. |
| `webConfig.test.js` | `resolveWebConfig`: local HTTP defaults vs. strict HTTPS origin enforcement for `CLIENT_URL` and `BETTER_AUTH_URL` in production. |
| `testDatabaseConfig.test.js` | `validateTestDatabaseUrl`: ensures `TEST_DATABASE_URL` only accepts `localhost`/`127.0.0.1`/`[::1]` targeting `spendwise_test` and rejects remote/Neon URLs or `host=` overrides. |

---

## 5. Integration Tests

Located in `server/test/integration/`. Each suite initializes `configureTestDatabaseEnvironment()` and `connectToGuardedTestDatabase()` in `beforeAll`, dynamically imports `server/src/app.js` and `server/src/config/db.js`, cleans up created test users in `afterEach` (`cleanupCreatedTestUsers`), and closes pools in `afterAll`:

| File | What It Verifies |
| :--- | :--- |
| `authProtectedRoutes.test.js` | `/api/health`, `/api/health/db`, `401` on all 7 protected `GET` routes when unauthenticated, user registration, login, `/api/me` session retrieval, and sign-out. |
| `spaceRoutes.test.js` | Financial space CRUD, duplicate name `409`, default space protections, archive/restore lifecycle, and soft deletion with balance transfer. |
| `categoryRoutes.test.js` | Category CRUD, type filtering, duplicate `(user_id, type, LOWER(name))` `409`, and `409` reference protection when used by transactions/budgets. |
| `transactionRoutes.test.js` | Transaction CRUD across `income`, `expense`, `transfer`, and `opening_balance`, pagination/sorting/filtering, archived-space `400` rejections, and unique `opening_balance` `409`. |
| `budgetRoutes.test.js` | Budget CRUD, dynamic `spent`/`remaining`/`percentage_used` calculations, expense-category enforcement, archived-space `400` rejections, and duplicate `(space, category, month)` `409`. |

### Frontend Tests (`client/src/`)

Also implemented in `client/` (`client/vitest.config.js`):
- `client/src/lib/api.test.js`
- `client/src/auth/authFlow.test.jsx`
- `client/src/pages/Dashboard.test.jsx`, `Spaces.test.jsx`, `Categories.test.jsx`, `Budgets.test.jsx`
- `client/src/components/spaces/SpaceBudgetsDialog.test.jsx`, `client/src/components/transactions/Transactions.test.jsx`
- `client/src/test/smoke.test.jsx`

---

## 6. Database Testing

Integration tests run against real PostgreSQL 17 tables, triggers, foreign keys, partial unique indexes, and `CHECK` constraints rather than mocking `pg.Pool`. Test user isolation is handled by creating unique per-test users (`createUniqueTestUser()` in `server/test/helpers/auth.js`) and deleting those test users by email in `afterEach` (`DELETE FROM "user" WHERE email = ANY($1::text[])`, cascading to all user-owned rows).

---

## 7. Disposable Test Database

Defined in `server/compose.test.yaml` and documented in [server/test/database/README.md](../server/test/database/README.md):

- **Image:** `postgres:17-alpine` (`POSTGRES_DB: spendwise_test`, `POSTGRES_USER: spendwise_test`).
- **Port Binding:** Bound exclusively to loopback `127.0.0.1:55432:5432`.
- **Ephemeral Storage:** Uses container `tmpfs` (`/var/lib/postgresql/data`) with no bind mounts or named volumes—stopping and removing the container (`docker compose -f server/compose.test.yaml down`) discards all data.
- **Healthcheck:** `pg_isready -U spendwise_test -d spendwise_test`.

---

## 8. Test Database Safety

Multiple layers in `server/src/config/testDatabase.js`, `server/src/db/*.js`, and `server/test/helpers/database.js` prevent tests from ever touching a development or production Neon database:

1. **No Fallback to `DATABASE_URL`:** `getTestDatabaseUrl()` reads **only** `TEST_DATABASE_URL` and never falls back to `DATABASE_URL`.
2. **Host & Database Guard (`validateTestDatabaseUrl`):** Accepts only `localhost`, `127.0.0.1`, or `::1` and exact database name `spendwise_test`. Rejects `host=` query overrides (which `node-postgres` treats as authoritative).
3. **Dotenv Suppression (`configureTestDatabaseEnvironment`):** Sets `DOTENV_CONFIG_PATH` to a unique nonexistent temp file so `import 'dotenv/config'` in `server/src/config/db.js` never loads `server/.env`.
4. **Destructive Statement Guard (`applyTestAuthSchema.js`):** Rejects `DROP DATABASE`, `DROP TABLE`, and `TRUNCATE` in generated Better Auth test SQL.
5. **Runtime Identity Check:** `applyTestAuthSchema.js`, `verifyTestDatabaseSchema.js`, and `connectToGuardedTestDatabase()` query `SELECT current_database()` and abort unless it equals `spendwise_test`.

---

## 9. Authentication Testing

`server/test/integration/authProtectedRoutes.test.js` and `server/test/helpers/auth.js` test real Better Auth flows via Supertest `request.agent(app)` (which persists session cookies across requests):

- Unauthenticated `GET` requests to `/api/me`, `/api/categories`, `/api/spaces`, `/api/transactions`, `/api/budgets`, `/api/dashboard/summary`, and `/api/dashboard/trends` return `401`.
- Registration (`POST /api/auth/sign-up/email`), login (`POST /api/auth/sign-in/email`), session check (`GET /api/auth/get-session`), `/api/me` access, and sign-out (`POST /api/auth/sign-out`).

---

## 10. API Validation and Error Testing

- **Unit level:** Validation test suites verify Zod error messages and constraints for invalid UUIDs, empty strings, out-of-range numbers/dates, and invalid enum values.
- **Integration level:** Route integration suites verify HTTP `400` validation responses, `401` auth failures, `404` missing/cross-user resource isolation, and `409` conflict handling (duplicate names, duplicate opening balances, duplicate budgets, FK restrictions).

---

## 11. Running Tests Locally

### Backend (`server/`)

Exact scripts from `server/package.json`:

```bash
# 1. Start disposable PostgreSQL 17 container (set SPENDWISE_TEST_DB_PASSWORD in your shell first)
docker compose -f server/compose.test.yaml up -d --wait

# 2. Set TEST_DATABASE_URL in your shell (pointing to localhost:55432/spendwise_test) and prepare schema:
cd server
npm run db:test:check        # Validate TEST_DATABASE_URL without connecting
npm run db:test:auth-schema  # Generate Better Auth test schema
npm run db:test:auth-apply   # Apply Better Auth test schema to spendwise_test
npm run db:test:migrate      # Apply SQL migrations to spendwise_test
npm run db:test:verify       # Verify all 9 expected tables exist

# 3. Run unit + integration tests
npm test                     # vitest run
npm run test:watch           # vitest (watch mode)

# 4. Tear down disposable container when finished
docker compose -f server/compose.test.yaml down
```

### Frontend (`client/`)

Exact scripts from `client/package.json`:

```bash
cd client
npm test                     # vitest run
npm run test:watch           # vitest (watch mode)
npm run lint                 # oxlint
npm run build                # vite build
```

---

## 12. Continuous Integration (GitHub Actions)

Defined in [`.github/workflows/ci.yml`](../.github/workflows/ci.yml), triggered on `push` and `pull_request` to `master` (`ubuntu-latest`, Node.js `22`, `postgres:17-alpine` service container):

1. Checks out the repository and caches npm dependencies (`server/package-lock.json`, `client/package-lock.json`).
2. Installs dependencies via `npm ci` in `server/` and `client/`.
3. Runs `db:test:check`, `db:test:auth-schema`, `db:test:auth-apply`, `db:test:migrate`, and `db:test:verify` in `server/`.
4. Runs `npm test` (Vitest) and `find src test -type f -name '*.js' -print0 | xargs -0 -r -n 1 node --check` in `server/`.
5. Runs `npm test` (Vitest), `npm run lint` (Oxlint), and `npm run build` (Vite) in `client/`.

CI is verification-only and does **not** deploy to Vercel/Railway or connect to Neon.

---

## 13. Test Limitations and Future Improvements

### Current Limitations (Observed in Repository)
- **No End-to-End (E2E) Browser Suite:** There is no Playwright or Cypress suite testing the live Vercel → Railway → Neon flow or real browser cookie behavior.
- **No Automated Coverage Thresholds:** Neither `server/vitest.config.js` nor `client/vitest.config.js` configures coverage reporting or minimum thresholds.
- **Frontend API Mocking:** Frontend tests run in `jsdom` rather than against a live Express server.

### Suggested Future Improvements (Not Yet Implemented)
- Add Playwright E2E smoke tests covering sign-up, login, space/transaction/budget creation, and session persistence across reloads.
- Enable Vitest coverage reporting (`@vitest/coverage-v8`) in CI.
- Add dedicated unit tests for `dashboardService` and `onboardingService` edge cases (e.g., `Asia/Colombo` month-boundary rollovers).
