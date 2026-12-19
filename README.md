# SpendWise — Personal Expense Tracker

SpendWise is a full-stack personal expense tracker built with React 19, Vite, Express 5, Better Auth, and Neon PostgreSQL. It enables users to organize finances into independent spaces, track income, expenses, transfers, and opening balances, manage reusable categories, set monthly category budgets, and monitor spending through an interactive analytics dashboard.

[![SpendWise CI](https://github.com/Chamitha-Botheju/Expense-Tracker/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/Chamitha-Botheju/Expense-Tracker/actions/workflows/ci.yml)

---

## Live Demo & API Health

- **Live Application:** [https://spendwise-web-2026.vercel.app](https://spendwise-web-2026.vercel.app)
- **Backend Service (Railway):** [https://spendwise-backend-production-6d076317.up.railway.app](https://spendwise-backend-production-6d076317.up.railway.app)
- **API Liveness Check:** [https://spendwise-web-2026.vercel.app/api/health](https://spendwise-web-2026.vercel.app/api/health) (proxied via Vercel) · [Direct Railway Health](https://spendwise-backend-production-6d076317.up.railway.app/api/health)
- **Database Readiness Check:** [https://spendwise-web-2026.vercel.app/api/health/db](https://spendwise-web-2026.vercel.app/api/health/db)

---

## Screenshots

### Dashboard Overview

The main dashboard provides summary KPIs, financial space balances, income vs. expense trends, expense category breakdowns, and recent transactions with space and period filters.

![SpendWise Dashboard](docs/images/dashboard.webp)

### Desktop Views

| Transactions | Financial Spaces |
| :---: | :---: |
| ![SpendWise Transactions](docs/images/transactions.webp) | ![SpendWise Financial Spaces](docs/images/spaces.webp) |
| Unified ledger for income, expenses, transfers, and opening balances. | Independent financial ledgers with archive, restore, and soft-delete support. |

| Categories | Budgets |
| :---: | :---: |
| ![SpendWise Categories](docs/images/categories.webp) | ![SpendWise Budgets](docs/images/budgets.webp) |
| User-owned income and expense categories reusable across spaces. | Monthly spending limits per financial space and expense category. |

### Responsive Mobile Design

| Mobile Navigation | Mobile Dashboard | Mobile Transactions |
| :---: | :---: | :---: |
| ![SpendWise Mobile Navigation](docs/images/mobile-navigation.webp) | ![SpendWise Mobile Dashboard](docs/images/mobile-dashboard.webp) | ![SpendWise Mobile Transactions](docs/images/mobile-transactions.webp) |

---

## Key Features

- **Authentication & Onboarding:** Email and password registration and login powered by Better Auth (`HttpOnly`, `Secure`, `SameSite=Lax` cookies in production), protected client/API routes, and automatic creation of a default `General Finances` space on user sign-up.
- **Interactive Dashboard (`/dashboard`):** Displays financial summary metrics, space-by-space balances, income vs. expense trend charts, expense breakdown charts, and recent transactions, filterable by financial space and time period.
- **Financial Spaces (`/spaces`):** Create and manage multiple independent ledgers (`general`, `project`, `savings`, `business`, `other`) with ISO currency codes (default `LKR`), plus archive, restore, and soft-deletion that preserves historical records.
- **Unified Transaction Ledger (`/transactions`):** Record and manage `income`, `expense`, `transfer` (between spaces), and `opening_balance` entries with database-enforced space and category ownership rules.
- **Categories (`/categories`):** Create, edit, and delete user-owned `income` and `expense` categories reusable across all spaces.
- **Monthly Budgets (`/budgets`):** Set and track monthly spending limits attached to a specific financial space and expense category.
- **Health & Observability Endpoints:** Dedicated `/api/health` liveness and `/api/health/db` PostgreSQL connectivity endpoints.

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, Vite, JavaScript, Tailwind CSS v4, React Router 7, Radix UI, Recharts, React Hook Form, Zod, Lucide React |
| **Backend** | Node.js (v22), Express 5, Better Auth, node-postgres (`pg`), Zod, CORS |
| **Database** | Neon PostgreSQL (with SQL migrations and strict TLS certificate verification) |
| **Hosting & Proxy** | Vercel (Frontend + `/api/*` rewrite), Railway (Backend API) |
| **Testing & CI** | Vitest, Testing Library, Supertest, Oxlint, Docker (PostgreSQL 17), GitHub Actions |

---

## System Architecture

In production, the frontend is hosted on **Vercel** (`https://spendwise-web-2026.vercel.app`) and the Express 5 backend is hosted on **Railway** (`https://spendwise-backend-production-6d076317.up.railway.app`).

`client/vercel.json` configures a static rewrite from `/api/:path*` to the Railway backend with `no-store` cache-control headers. This keeps all browser API and authentication requests on the same Vercel origin, allowing Better Auth to issue host-only, `HttpOnly`, `Secure`, `SameSite=Lax` session cookies without cross-site cookie issues.

```mermaid
flowchart LR
    Browser["Browser (React 19 SPA)"] -->|HTTPS same-origin /api/*| Vercel["Vercel (Frontend & Rewrite Proxy)"]
    Vercel -->|Rewrite /api/:path* with no-store| Railway["Railway (Express 5 + Better Auth)"]
    Railway -->|Pooled TLS Connection| Neon["Neon PostgreSQL"]
```

In local development, `client/vite.config.js` proxies `/api` requests from `http://localhost:5173` to `http://localhost:5000`.

---

## Project Structure

```text
.
├── .github/
│   └── workflows/
│       └── ci.yml                 # GitHub Actions CI pipeline
├── client/                        # Frontend (React 19 + Vite + JavaScript)
│   ├── .env.example               # Frontend environment variable template
│   ├── package.json
│   ├── vercel.json                # Vercel /api/* rewrite to Railway, no-store headers, SPA fallback
│   ├── vite.config.js             # Vite config with /api dev proxy to localhost:5000
│   └── src/
│       ├── auth/                  # Auth flow tests
│       ├── components/            # UI, layout, dashboard, spaces, budgets, and transaction components
│       ├── context/               # AuthContext provider
│       ├── hooks/                 # Custom React hooks (useAuth)
│       ├── lib/                   # API client (api.js) and Better Auth client (auth-client.js)
│       └── pages/                 # Login, Register, Dashboard, Transactions, Spaces, Categories, Budgets
├── docs/
│   ├── api.md                     # REST API reference
│   ├── architecture.md            # System, frontend, backend, and auth architecture
│   ├── database.md                # PostgreSQL schema, constraints, indexes, and ER diagram
│   ├── deployment.md              # Production deployment & database migration guide
│   ├── images/                    # Desktop and mobile application screenshots
│   ├── security.md                # Security controls, isolation, and limitations
│   └── testing.md                 # Unit, integration, disposable DB, and CI testing guide
├── server/                        # Backend (Node.js + Express 5 + Better Auth)
│   ├── .env.example               # Backend environment variable template
│   ├── compose.test.yaml          # Disposable PostgreSQL 17 container for integration tests
│   ├── package.json
│   ├── src/
│   │   ├── app.js                 # Express app, CORS, cache headers, Better Auth mount, health & API routes
│   │   ├── server.js              # HTTP server entry point (binds to 0.0.0.0:PORT)
│   │   ├── config/                # auth.js, db.js, databaseUrl.js, webConfig.js, testDatabase.js
│   │   ├── db/
│   │   │   ├── migrate.js         # Transactional SQL migration runner
│   │   │   └── migrations/        # 001_initial_app_schema.sql, 002_financial_space_soft_deletion.sql
│   │   ├── middleware/            # requireAuth, validate, errorHandler
│   │   ├── routes/                # dashboard, transactions, spaces, categories, budgets
│   │   ├── services/              # Business logic and onboarding service
│   │   └── validations/           # Zod request schemas
│   └── test/                      # Unit tests, integration tests, and disposable test DB docs
├── neon.ts                        # Neon branch policy configuration
└── package.json                   # Root Neon tooling dependencies
```

---

## Prerequisites

- **Node.js** v20+ (tested on v22.20.0)
- **npm** v10+
- **PostgreSQL** (Neon PostgreSQL or local PostgreSQL instance)
- **Docker** (optional, required only for running backend integration tests against the disposable `spendwise_test` container)

---

## Local Development Setup

1. **Clone the repository and install dependencies:**

   ```bash
   # Install backend dependencies
   cd server
   npm install

   # Install frontend dependencies
   cd ../client
   npm install
   ```

2. **Copy backend environment template** (see [Environment Configuration](#environment-configuration)):

   ```bash
   # In server/
   cp .env.example .env
   ```

---

## Environment Configuration

### Backend (`server/.env`)

Reference `server/.env.example` and provide your own local values (never commit `.env` files):

| Variable | Purpose | Local Default / Format |
| :--- | :--- | :--- |
| `PORT` | HTTP server port | `5000` |
| `NODE_ENV` | Runtime mode (`development` or `production`) | `development` |
| `CLIENT_URL` | Frontend origin for CORS and Better Auth `trustedOrigins` | `http://localhost:5173` |
| `DATABASE_URL` | PostgreSQL / Neon pooled connection string | `postgresql://...` (`sslmode=require` for Neon) |
| `BETTER_AUTH_SECRET` | High-entropy secret (minimum 32 chars in production) | 32+ character random string |
| `BETTER_AUTH_URL` | Public Better Auth base URL (exact HTTPS frontend origin in production) | `http://localhost:5000` |

### Frontend (`client/.env`)

No frontend environment variables are required. `client/src/lib/api.js` and `client/src/lib/auth-client.js` send requests to same-origin `/api` paths, handled by Vite's `/api` proxy (`client/vite.config.js`) locally and by `client/vercel.json` in production.

---

## Database Setup and Migrations

SpendWise migrations are **not** run automatically on server startup.

1. **Generate and apply the Better Auth schema** (`user`, `session`, `account`, `verification` tables) before running application migrations—`001_initial_app_schema.sql` references Better Auth's `"user"` table:

   ```bash
   cd server
   npx --yes auth@1.7.29 generate --config ./src/config/auth.js --output ./better-auth-schema.sql
   ```

   Review the generated SQL and apply it to your target PostgreSQL database.

2. **Run application migrations** (`server/src/db/migrations/`):

   ```bash
   cd server
   npm run db:migrate
   ```

   This records applied filenames in `schema_migrations` and executes each pending migration inside a transaction.

For full production migration procedures and safety checks, see [docs/deployment.md](docs/deployment.md).

---

## Running the Application

Run the backend and frontend in separate terminals:

```bash
# Terminal 1 — Backend (http://localhost:5000)
cd server
npm run dev
```

```bash
# Terminal 2 — Frontend (http://localhost:5173)
cd client
npm run dev
```

Verify the API is running at `http://localhost:5000/api/health` and `http://localhost:5000/api/health/db`.

---

## Testing and Quality Checks

### Frontend (`client/`)

```bash
cd client
npm test          # Run Vitest unit & component tests
npm run lint      # Run Oxlint
npm run build     # Build production bundle into dist/
```

### Backend (`server/`)

Backend integration tests use a guarded, disposable PostgreSQL 17 Docker container (`spendwise_test` in `server/compose.test.yaml`) running in tmpfs on `localhost:55432`.

```bash
# Start disposable test database (requires SPENDWISE_TEST_DB_PASSWORD and TEST_DATABASE_URL)
docker compose -f server/compose.test.yaml up -d --wait

cd server
npm run db:test:check        # Validate TEST_DATABASE_URL target
npm run db:test:auth-schema  # Generate Better Auth test schema
npm run db:test:auth-apply   # Apply Better Auth test schema
npm run db:test:migrate      # Apply application migrations to spendwise_test
npm run db:test:verify       # Verify tables in spendwise_test
npm test                     # Run Vitest unit & integration suites
```

See [server/test/database/README.md](server/test/database/README.md) for the complete guarded test-database workflow and cleanup command.

---

## GitHub Actions CI

The workflow in [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on every `push` and `pull_request` targeting `master` using Node.js 22 and a `postgres:17-alpine` service container:

1. Installs `server` and `client` dependencies with `npm ci`.
2. Validates the disposable test database (`db:test:check`), generates/applies the Better Auth test schema (`db:test:auth-schema`, `db:test:auth-apply`), runs application migrations (`db:test:migrate`), and verifies the schema (`db:test:verify`).
3. Runs the backend Vitest suite (`npm test`) and checks all backend `.js` files with `node --check`.
4. Runs the frontend Vitest suite (`npm test`), Oxlint (`npm run lint`), and production Vite build (`npm run build`).

---

## Documentation

- [System Architecture](docs/architecture.md)
- [API Reference](docs/api.md)
- [Database Design](docs/database.md)
- [Testing Guide](docs/testing.md)
- [Security Documentation](docs/security.md)
- [Production Deployment & Migration Guide](docs/deployment.md)
- [Disposable Test Database Guide](server/test/database/README.md)

---

## License

SpendWise is licensed under the [MIT License](LICENSE).
