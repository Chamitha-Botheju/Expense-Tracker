# SpendWise — Technical Architecture

This document describes the technical architecture of **SpendWise**, a full-stack personal expense tracker. It is verified directly against the repository's source code, SQL migrations, and deployment/CI configuration.

For setup instructions, see [README.md](../README.md). For production hosting and database migration procedures, see [docs/deployment.md](./deployment.md). For the disposable test database workflow, see [server/test/database/README.md](../server/test/database/README.md).

---

## 1. System Overview

SpendWise is a multi-user personal finance application that lets authenticated users organize their money into independent **Financial Spaces** (ledgers), record **Transactions** (`income`, `expense`, `transfer`, `opening_balance`), manage **Categories**, set monthly **Budgets**, and view analytics on a **Dashboard**.

The system is split into four primary components:

1. **Frontend (`client/`):** A React 19 Single-Page Application (SPA) built with Vite and Tailwind CSS v4, hosted on **Vercel** (`https://spendwise-web-2026.vercel.app`).
2. **Backend (`server/`):** A Node.js / Express 5 REST API hosted on **Railway** (`https://spendwise-backend-production-6d076317.up.railway.app`).
3. **Authentication (`Better Auth`):** Embedded inside the Express backend at `/api/auth/*`, managing email/password accounts, sessions, and secure HTTP-only cookies.
4. **Database (`Neon PostgreSQL`):** Serverless PostgreSQL accessed via `node-postgres` (`pg.Pool`) with raw SQL queries, database-level constraints, and transactional SQL migrations.

---

## 2. Technology Architecture

| Layer | Technology | Role in SpendWise |
| :--- | :--- | :--- |
| **Frontend UI & Routing** | React 19, Vite, JavaScript, React Router 7, Tailwind CSS v4, Radix UI, Recharts, React Hook Form + Zod | Renders the SPA, client-side routes, forms, and charts (`client/src/`). |
| **Backend API** | Node.js 22, Express 5, Zod, `cors`, `dotenv` | Exposes REST endpoints, validates inputs, enforces auth, and queries PostgreSQL (`server/src/`). |
| **Authentication** | Better Auth (`better-auth`) | Handles sign-up, sign-in, sign-out, session verification, and user-creation hooks (`server/src/config/auth.js`). |
| **Database** | Neon PostgreSQL + `pg` (`pg.Pool`) | Stores Better Auth tables and SpendWise relational financial data with strict foreign-key and check constraints. |
| **Frontend Hosting & Proxy** | Vercel (`client/vercel.json`) | Serves static SPA assets from `dist/` and rewrites `/api/*` requests to Railway. |
| **Backend Hosting** | Railway | Runs `npm start` (`node src/server.js`) listening on `0.0.0.0:PORT`. |
| **CI** | GitHub Actions (`.github/workflows/ci.yml`) | Runs automated tests, schema checks, linting, and production builds on `push`/`pull_request` to `master`. |

---

## 3. High-Level System Architecture

In production, the browser communicates exclusively with the Vercel origin (`https://spendwise-web-2026.vercel.app`). Vercel serves the React SPA and proxies all `/api/*` requests to the Railway Express 5 backend.

```mermaid
flowchart LR
    Browser["Browser (React 19 SPA)"] -->|HTTPS same-origin /api/*| Vercel["Vercel (Static Assets + /api/* Rewrite)"]
    Vercel -->|Rewrite with no-store headers| Railway["Railway (Express 5 + Better Auth)"]
    Railway -->|Pooled TLS Connection| Neon["Neon PostgreSQL"]

    subgraph CI ["GitHub Actions CI (on push/PR to master)"]
        Runner["GitHub Runner (Node 22)"] -->|Tests & Migrations| TestPG["postgres:17-alpine (spendwise_test)"]
    end
```

---

## 4. Frontend Architecture

The frontend lives in `client/src/` and is bootstrapped by `client/src/main.jsx` into `client/src/App.jsx`.

### Directory Organization

- `client/src/App.jsx` — Defines `<BrowserRouter>`, `<AuthProvider>`, public-only routes, protected routes, and fallback redirects to `/dashboard`.
- `client/src/pages/` — Page-level components:
  - Public-only: `Login.jsx` (`/login`), `Register.jsx` (`/register`)
  - Protected: `Dashboard.jsx` (`/dashboard`), `Transactions.jsx` (`/transactions`), `Spaces.jsx` (`/spaces`), `Categories.jsx` (`/categories`), `Budgets.jsx` (`/budgets`)
- `client/src/context/` & `client/src/hooks/` — `AuthContext.jsx`, `auth-context.js`, and `useAuth.js` manage session state across the app.
- `client/src/components/` — Organized by domain (`dashboard/`, `spaces/`, `budgets/`, `transactions/`, `layout/`, `ui/`), plus route guards `ProtectedRoute.jsx` and `PublicOnlyRoute.jsx`.
- `client/src/lib/` — Shared utilities:
  - `api.js`: Fetch wrapper (`apiRequest`, `api.get/post/put/patch/delete`) that normalizes paths to `/api/...`, sends `credentials: 'include'`, parses JSON, and throws `ApiError` on non-2xx responses.
  - `auth-client.js`: Configures Better Auth's React client (`createAuthClient`) with `baseURL: window.location.origin`, `basePath: '/api/auth'`, and `credentials: 'include'`.

### Routing & Auth State

- `PublicOnlyRoute.jsx` redirects already-authenticated users away from `/login` and `/register` to `/dashboard` (or their previous location).
- `ProtectedRoute.jsx` checks `isLoading` and `isAuthenticated` from `useAuth()`, redirecting unauthenticated users to `/login`.
- `AuthContext.jsx` combines `authClient.useSession()` with a `GET /api/me` fetch so the client has both the Better Auth session and the user's `defaultSpace`. If `/api/me` returns `401`, it resets auth state and triggers a session refetch.

---

## 5. Backend Architecture

The backend lives in `server/src/` and follows a **Routes → Validation Middleware → Services → PostgreSQL (`pg.Pool`)** architecture (there is no separate controller layer or ORM).

### Initialization & Middleware (`server/src/app.js` & `server/src/server.js`)

1. `server/src/server.js` loads `dotenv/config` and starts the HTTP server on `0.0.0.0` using `process.env.PORT || 5000`.
2. `server/src/app.js` configures Express 5 middleware in a specific order:
   - **CORS:** `cors({ origin: webConfig.clientUrl, credentials: true })`
   - **Cache Control:** Sets `Cache-Control: private, no-store, max-age=0`, `CDN-Cache-Control: no-store`, and `Vercel-CDN-Cache-Control: no-store` on all `/api` responses.
   - **Better Auth Handler:** Mounts `app.all('/api/auth/{*any}', toNodeHandler(auth))` **before** `express.json()` so Better Auth can read raw request bodies.
   - **JSON Body Parser:** `app.use(express.json())`
   - **Health & Session Routes:** `GET /api/health`, `GET /api/health/db`, and `GET /api/me` (protected by `requireAuth`).
   - **Domain Routers:** `/api/categories`, `/api/spaces`, `/api/transactions`, `/api/dashboard`, `/api/budgets`.
   - **Global Error Handler:** `app.use(errorHandler)` catches `AppError` instances, malformed JSON `SyntaxError`s, and unexpected errors.

### Backend Layers

- **Routes (`server/src/routes/`):** `dashboardRoutes.js`, `transactionRoutes.js`, `spaceRoutes.js`, `categoryRoutes.js`, `budgetRoutes.js`. Each applies `requireAuth`, validates inputs with `validate(...)`, calls a service function, and returns JSON.
- **Middleware (`server/src/middleware/`):**
  - `requireAuth.js`: Calls `auth.api.getSession({ headers: fromNodeHeaders(req.headers) })`, returns `401` if invalid, ensures the user's default financial space exists via `ensureDefaultFinancialSpace(user.id)`, and attaches `req.user`, `req.session`, and `req.defaultSpace`.
  - `validate.js`: Runs Zod `safeParse` on `req.params`, `req.query`, and `req.body`, returning `400` with structured `errors` on failure or attaching `req.validated` on success.
  - `errorHandler.js`: Formats `AppError` (`statusCode`, `message`, optional `errors`), `400` for invalid JSON, and generic `500` without leaking internal details.
- **Services (`server/src/services/`):** Contain business logic and parameterized SQL queries against `pool` (`budgetService.js`, `categoryService.js`, `dashboardService.js`, `onboardingService.js`, `spaceService.js`, `transactionService.js`).
- **Validations (`server/src/validations/`) & Config (`server/src/config/`):** Zod schemas for each resource, plus `auth.js`, `db.js`, `databaseUrl.js`, `webConfig.js`, and `testDatabase.js`.

---

## 6. Authentication Flow

SpendWise uses **Better Auth** for email/password authentication and session management.

- **Registration & Onboarding:** When a new user registers via `/api/auth/sign-up/email`, Better Auth creates the user record and triggers `databaseHooks.user.create.after` in `server/src/config/auth.js`, which calls `ensureDefaultFinancialSpace(user.id)` (`server/src/services/onboardingService.js`) to idempotently create their `"General Finances"` space.
- **Login & Session Cookies:** Better Auth sets an HTTP-only session cookie. In production (`NODE_ENV=production`), `useSecureCookies: true` and `defaultCookieAttributes: { secure: true, httpOnly: true, sameSite: 'lax' }` are enabled.
- **Protected Requests:** `requireAuth` reads the incoming request headers/cookies, verifies the session via `auth.api.getSession()`, and rejects unauthenticated requests with `401`.
- **Logout:** Calling sign-out via `authClient` sends a request to `/api/auth/sign-out`, clearing the session and cookie.

```mermaid
sequenceDiagram
    actor User
    participant Browser as React SPA (Vercel Origin)
    participant Vercel as Vercel Rewrite (/api/*)
    participant Express as Express 5 + Better Auth (Railway)
    participant DB as Neon PostgreSQL

    User->>Browser: Submit Register / Login form
    Browser->>Vercel: POST /api/auth/sign-in/email (credentials: include)
    Vercel->>Express: Forward POST /api/auth/sign-in/email
    Express->>DB: Verify user / create session (on sign-up: create General Finances space)
    DB-->>Express: User & session rows
    Express-->>Vercel: 200 OK + Set-Cookie (HttpOnly, Secure, SameSite=Lax)
    Vercel-->>Browser: 200 OK + Set-Cookie (stored on Vercel origin)

    Browser->>Vercel: GET /api/me (with session cookie)
    Vercel->>Express: Forward GET /api/me
    Express->>DB: Validate session & ensure default space
    DB-->>Express: Session + user + defaultSpace
    Express-->>Browser: 200 OK { user, defaultSpace }

    User->>Browser: Click Sign Out
    Browser->>Vercel: POST /api/auth/sign-out
    Vercel->>Express: Forward POST /api/auth/sign-out
    Express->>DB: Delete session
    Express-->>Browser: 200 OK (clears session cookie)
```

---

## 7. API Request Lifecycle

A typical authenticated API request (for example, creating a transaction) follows this path:

1. **Client Call:** `client/src/lib/api.js` sends `fetch('/api/transactions', { credentials: 'include', method: 'POST', ... })`.
2. **Proxy & Headers:** In production, Vercel rewrites `/api/transactions` to Railway and attaches `no-store` headers. Express applies `cors`, sets `no-store` headers, and parses the JSON body via `express.json()`.
3. **Authentication:** `requireAuth` validates the Better Auth session cookie and populates `req.user` and `req.defaultSpace` (or returns `401`).
4. **Validation:** `validate({ body: createTransactionSchema })` parses the payload with Zod. Invalid input returns `400` with `{ status: 'error', message, errors }`; valid data is stored on `req.validated`.
5. **Service & Database:** `transactionService.createTransaction(req.user.id, req.validated.body)` executes parameterized SQL queries against `pg.Pool` (`server/src/config/db.js`).
6. **Response / Error Handling:** On success, the route responds with `201` (or `200`) JSON. Any thrown `AppError` or unexpected error is handled by `errorHandler.js`.

---

## 8. Database Architecture

SpendWise uses **Neon PostgreSQL** with `pg.Pool` (`max: 10`, `idleTimeoutMillis: 30000`, `connectionTimeoutMillis: 15000`) and a `pool.on('error', ...)` handler in `server/src/config/db.js` to handle idle connection suspension by Neon. `server/src/config/databaseUrl.js` enforces `ssl: { rejectUnauthorized: true }` in production and for all remote hosts.

### Schema & Migrations

Migrations live in `server/src/db/migrations/` and are applied manually via `npm run db:migrate` (`server/src/db/migrate.js`), which tracks applied files in `schema_migrations` inside transactions:

1. **`001_initial_app_schema.sql`** (requires Better Auth's `"user"` table to already exist):
   - `financial_spaces`: Independent ledgers per user (`space_type`: `general`, `project`, `savings`, `business`, `other`; `status`: `active`, `archived`; `is_default` partial unique index enforcing one default `"General Finances"` space per user).
   - `categories`: User-owned `income` and `expense` categories, case-insensitively unique per `(user_id, type, LOWER(name))`.
   - `transactions`: Unified ledger (`type`: `income`, `expense`, `transfer`, `opening_balance`) with composite foreign keys to `financial_spaces (id, user_id)` and `categories (id, user_id, type)` plus `CHECK` constraint `chk_transactions_rules` enforcing valid space/category combinations per type.
   - `budgets`: Monthly spending limits (`month_start` constrained to day 1) per `(user_id, space_id, category_id, month_start)`, constrained to `expense` categories.
2. **`002_financial_space_soft_deletion.sql`**:
   - Adds `deleted_at TIMESTAMPTZ` to `financial_spaces`, prevents deleting the default space (`chk_financial_spaces_default_not_deleted`), and scopes uniqueness/status indexes to `WHERE deleted_at IS NULL` so deleted spaces preserve transaction history.

```mermaid
erDiagram
    user ||--o{ financial_spaces : owns
    user ||--o{ categories : owns
    user ||--o{ transactions : owns
    user ||--o{ budgets : owns
    financial_spaces ||--o{ transactions : "from_space_id / to_space_id"
    categories ||--o{ transactions : "category_id (income/expense)"
    financial_spaces ||--o{ budgets : space_id
    categories ||--o{ budgets : "category_id (expense only)"
```

---

## 9. Production Architecture

- **Vercel (`client/vercel.json`):** Serves the Vite production build (`dist/`), rewrites `/(.*)` to `/index.html`, and rewrites `/api/:path*` to `https://spendwise-backend-production-6d076317.up.railway.app/api/:path*` with `no-store` cache headers.
- **Railway:** Runs `npm start` (`node src/server.js`) from `server/` on `0.0.0.0:PORT` with `NODE_ENV=production`.
- **Same-Origin Cookies:** Because `/api/*` is proxied through Vercel, the browser sends and receives session cookies on `spendwise-web-2026.vercel.app`. `BETTER_AUTH_URL` and `CLIENT_URL` on Railway must both match `https://spendwise-web-2026.vercel.app`.
- **TLS:** `server/src/config/databaseUrl.js` ensures all production connections to Neon use verified TLS (`rejectUnauthorized: true`).

For environment variable names and operational runbooks, see [docs/deployment.md](./deployment.md).

---

## 10. CI Architecture

Continuous Integration is defined in [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) and runs on `push` and `pull_request` to `master`:

1. Spins up a `postgres:17-alpine` service container (`spendwise_test`).
2. Installs `server` and `client` dependencies (`npm ci`).
3. Runs the guarded test-database setup (`db:test:check`, `db:test:auth-schema`, `db:test:auth-apply`, `db:test:migrate`, `db:test:verify`).
4. Runs `npm test` (Vitest + Supertest) and `node --check` on all `.js` files in `server/src` and `server/test`.
5. Runs `npm test` (Vitest + Testing Library), `npm run lint` (Oxlint), and `npm run build` (Vite) in `client/`.

**CI vs. CD:** `.github/workflows/ci.yml` performs **Continuous Integration (verification only)**. It does **not** deploy to Vercel or Railway and does **not** run migrations against Neon production. Deployments are handled by Vercel/Railway Git integrations, and production migrations are run manually per [docs/deployment.md](./deployment.md).

---

## 11. Important Design Decisions

- **PostgreSQL with SQL Migrations & DB Constraints:** Using raw SQL with `pg` and explicit `CHECK` / composite foreign-key constraints guarantees data integrity (such as matching category types and user ownership) at the database layer without ORM overhead.
- **Better Auth Inside Express:** Embedding Better Auth directly in Express (`toNodeHandler(auth)`) allows sharing the same `pg.Pool`, attaching onboarding hooks (`ensureDefaultFinancialSpace`), and validating sessions cleanly in `requireAuth`.
- **Vercel `/api/*` Rewrite:** Proxying `/api/*` through Vercel avoids third-party cookie blocking and cross-origin cookie issues, enabling strict `SameSite=Lax`, `HttpOnly`, `Secure` host-only cookies.
- **Guarded Disposable Test Database (`spendwise_test`):** Separating integration tests into a local tmpfs PostgreSQL 17 container (`server/compose.test.yaml` + `testDatabase.js` URL guards) prevents test runs from ever touching Neon production data.
