# SpendWise API Documentation

This document describes the SpendWise REST API implemented in `server/src/`. All route paths reflect the exact mount points in `server/src/app.js`.

- **Local Base URL:** `http://localhost:5000` (or `http://localhost:5173/api/...` via Vite dev proxy)
- **Production Base URL (via Vercel Rewrite):** `https://spendwise-web-2026.vercel.app`
- **Direct Railway Backend URL:** `https://spendwise-backend-production-6d076317.up.railway.app`

---

## Table of Contents

- [Authentication, Cookies & Session Handling](#authentication-cookies--session-handling)
- [Common Response & Error Formats](#common-response--error-formats)
- [Endpoint Summary Table](#endpoint-summary-table)
- [1. Health Checks](#1-health-checks)
- [2. Authentication (Better Auth)](#2-authentication-better-auth)
- [3. Current User (`/api/me`)](#3-current-user-apime)
- [4. Dashboard (`/api/dashboard`)](#4-dashboard-apidashboard)
- [5. Financial Spaces (`/api/spaces`)](#5-financial-spaces-apispaces)
- [6. Categories (`/api/categories`)](#6-categories-apicategories)
- [7. Transactions (`/api/transactions`)](#7-transactions-apitransactions)
- [8. Budgets (`/api/budgets`)](#8-budgets-apibudgets)
- [Local API Testing Examples](#local-api-testing-examples)

---

## Authentication, Cookies & Session Handling

SpendWise uses **Better Auth** (`server/src/config/auth.js`) mounted at `/api/auth/{*any}` before `express.json()`.

- **Session Transport:** Cookie-based sessions. Clients must send requests with `credentials: 'include'` (browser) or a cookie jar (`curl -b` / `-c`).
- **Production Cookie Attributes (`NODE_ENV=production`):** `HttpOnly`, `Secure`, `SameSite=Lax`. In production, Vercel rewrites `/api/:path*` to Railway (`client/vercel.json`) so cookies remain host-only on `spendwise-web-2026.vercel.app`.
- **Cache Headers:** Every `/api` response sets `Cache-Control: private, no-store, max-age=0`, `CDN-Cache-Control: no-store`, and `Vercel-CDN-Cache-Control: no-store`.
- **Protected Routes (`server/src/middleware/requireAuth.js`):** All routes under `/api/me`, `/api/dashboard`, `/api/spaces`, `/api/categories`, `/api/transactions`, and `/api/budgets` require a valid Better Auth session. On each authenticated request, `requireAuth` also ensures the user's default `"General Finances"` space exists.

---

## Common Response & Error Formats

### Validation Errors (`400 Bad Request`)

Handled by `server/src/middleware/validate.js` using Zod `safeParse` on `req.params`, `req.query`, and `req.body`:

```json
{
  "status": "error",
  "message": "Space name cannot be empty",
  "errors": [
    {
      "location": "body",
      "field": "name",
      "message": "Space name cannot be empty"
    }
  ]
}
```

### Application & Auth Errors

Handled by `server/src/middleware/errorHandler.js` and `requireAuth.js`:

- `400 Bad Request` — Invalid JSON payload (`"Invalid JSON payload"`), Zod validation error, or domain rule violation (e.g., modifying an archived space).
- `401 Unauthorized` — Missing or invalid session cookie (`{ "status": "error", "message": "Authentication required" }`).
- `404 Not Found` — Resource does not exist or is not owned by the authenticated user.
- `409 Conflict` — Duplicate unique resource (space name, category name+type, opening balance per space, budget per space+category+month), foreign-key reference conflict, or space state conflict (already archived/active/deleted, negative balance on delete).
- `500 Internal Server Error` — Unhandled error (`{ "status": "error", "message": "Internal server error" }`) or session verification failure.
- `503 Service Unavailable` — Database health check failure (`/api/health/db`).

---

## Endpoint Summary Table

| Group | Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| Health | `GET` | `/api/health` | No | API liveness check |
| Health | `GET` | `/api/health/db` | No | PostgreSQL connectivity check |
| Auth | `ALL` | `/api/auth/{*any}` | Public / Session | Better Auth handler (sign-up, sign-in, session, sign-out) |
| Current User | `GET` | `/api/me` | Yes | Current user profile and default space |
| Dashboard | `GET` | `/api/dashboard/summary` | Yes | Totals, spaces, expense breakdown, recent transactions |
| Dashboard | `GET` | `/api/dashboard/trends` | Yes | Monthly income/expense cash flow trends |
| Spaces | `POST` | `/api/spaces` | Yes | Create a financial space |
| Spaces | `GET` | `/api/spaces` | Yes | List non-deleted financial spaces with balances |
| Spaces | `GET` | `/api/spaces/:id` | Yes | Get a single financial space with balance |
| Spaces | `PUT` | `/api/spaces/:id` | Yes | Update an active financial space |
| Spaces | `PATCH` | `/api/spaces/:id/archive` | Yes | Archive a non-default financial space |
| Spaces | `PATCH` | `/api/spaces/:id/restore` | Yes | Restore an archived financial space |
| Spaces | `DELETE` | `/api/spaces/:id` | Yes | Soft-delete a space (auto-transfers positive balance) |
| Categories | `POST` | `/api/categories` | Yes | Create an income or expense category |
| Categories | `GET` | `/api/categories` | Yes | List categories |
| Categories | `GET` | `/api/categories/:id` | Yes | Get a single category |
| Categories | `PUT` | `/api/categories/:id` | Yes | Update a category |
| Categories | `DELETE` | `/api/categories/:id` | Yes | Delete an unreferenced category |
| Transactions | `POST` | `/api/transactions` | Yes | Create a transaction |
| Transactions | `GET` | `/api/transactions` | Yes | List transactions (filtered, sorted, paginated) |
| Transactions | `GET` | `/api/transactions/:id` | Yes | Get a single transaction |
| Transactions | `PUT` | `/api/transactions/:id` | Yes | Update a transaction |
| Transactions | `DELETE` | `/api/transactions/:id` | Yes | Delete a transaction |
| Budgets | `POST` | `/api/budgets` | Yes | Create a monthly expense budget |
| Budgets | `GET` | `/api/budgets` | Yes | List budgets with spending calculations (paginated) |
| Budgets | `GET` | `/api/budgets/:id` | Yes | Get a single budget with spending calculations |
| Budgets | `PUT` | `/api/budgets/:id` | Yes | Update a budget |
| Budgets | `DELETE` | `/api/budgets/:id` | Yes | Delete a budget |

---

## 1. Health Checks

### `GET /api/health`
- **Purpose:** Liveness check confirming the Express API process is running.
- **Auth:** None.
- **Success Response (`200 OK`):**

```json
{
  "status": "ok",
  "service": "spendwise-api",
  "timestamp": "2026-12-19T15:00:00.000Z"
}
```

### `GET /api/health/db`
- **Purpose:** Readiness check running `SELECT NOW() AS now, current_database() AS database` against Neon/PostgreSQL.
- **Auth:** None.
- **Success Response (`200 OK`):**

```json
{
  "status": "ok",
  "database": "connected",
  "timestamp": "2026-12-19T15:00:00.000Z"
}
```

- **Error Response (`503 Service Unavailable`):**

```json
{
  "status": "error",
  "database": "disconnected"
}
```

---

## 2. Authentication (Better Auth)

Mounted at `app.all('/api/auth/{*any}', toNodeHandler(auth))` in `server/src/app.js`. These endpoints are provided by **Better Auth** (not custom Express route handlers) with `emailAndPassword: { enabled: true }`.

Common Better Auth endpoints used by the frontend (`client/src/lib/auth-client.js`):

- `POST /api/auth/sign-up/email` — Registers a user with `{ name, email, password }`, sets a session cookie, and triggers `ensureDefaultFinancialSpace(user.id)` to create the `"General Finances"` space.
- `POST /api/auth/sign-in/email` — Authenticates with `{ email, password }` and sets a session cookie.
- `GET /api/auth/get-session` — Returns the active session and user or `null` when unauthenticated.
- `POST /api/auth/sign-out` — Revokes the current session and clears the session cookie.

*(Exact Better Auth response payloads and error codes are governed by `better-auth` v1.7.29.)*

---

## 3. Current User (`/api/me`)

### `GET /api/me`
- **Purpose:** Returns the authenticated user's profile and their default `"General Finances"` space.
- **Auth:** Required (`requireAuth`).
- **Success Response (`200 OK`):**

```json
{
  "user": {
    "id": "usr_12345",
    "name": "Alex Perera",
    "email": "alex@example.com",
    "emailVerified": false,
    "image": null,
    "createdAt": "2026-12-01T10:00:00.000Z"
  },
  "defaultSpace": {
    "id": "11111111-1111-4111-8111-111111111111",
    "user_id": "usr_12345",
    "name": "General Finances",
    "description": null,
    "space_type": "general",
    "is_default": true,
    "currency_code": "LKR",
    "status": "active",
    "created_at": "2026-12-01T10:00:00.000Z",
    "updated_at": "2026-12-01T10:00:00.000Z"
  }
}
```

- **Error Responses:** `401` (unauthenticated), `500` (session check failure).

---

## 4. Dashboard (`/api/dashboard`)

All dashboard calculations use reporting timezone `Asia/Colombo`.

### `GET /api/dashboard/summary`
- **Purpose:** Returns current-month totals, active/archived space balances, current-month expense breakdown by category, and the 10 most recent transactions.
- **Auth:** Required.
- **Query Parameters:**
  - `space_id` (optional, UUID): Scopes metrics and lists to a single non-deleted space. Omit for combined view across all spaces.
- **Success Response (`200 OK`):**

```json
{
  "status": "ok",
  "scope": {
    "mode": "combined",
    "space": null,
    "currency_code": "LKR",
    "month_start": "2026-12-01",
    "month_end": "2026-12-31",
    "timezone": "Asia/Colombo"
  },
  "totals": {
    "total_balance": "125000.00",
    "monthly_income": "150000.00",
    "monthly_expenses": "25000.00",
    "net_cash_flow": "125000.00"
  },
  "spaces": [
    {
      "id": "11111111-1111-4111-8111-111111111111",
      "name": "General Finances",
      "space_type": "general",
      "is_default": true,
      "status": "active",
      "currency_code": "LKR",
      "balance": "125000.00"
    }
  ],
  "expense_by_category": [
    {
      "category_id": "22222222-2222-4222-8222-222222222222",
      "category_name": "Groceries",
      "total_amount": "25000.00"
    }
  ],
  "recent_transactions": []
}
```

- **Error Responses:** `400` (invalid `space_id`), `401`, `404` (space not found or deleted).

### `GET /api/dashboard/trends`
- **Purpose:** Returns monthly `income`, `expenses`, and `net_cash_flow` series for the requested number of months ending in the current month.
- **Auth:** Required.
- **Query Parameters:**
  - `space_id` (optional, UUID)
  - `period` (optional, integer `1`–`24`, default `6`)
- **Success Response (`200 OK`):**

```json
{
  "status": "ok",
  "scope": {
    "mode": "combined",
    "space": null,
    "currency_code": "LKR",
    "period_months": 6,
    "start_month": "2026-07-01",
    "end_month": "2026-12-01",
    "timezone": "Asia/Colombo"
  },
  "trends": [
    {
      "month": "2026-12",
      "month_start": "2026-12-01",
      "income": "150000.00",
      "expenses": "25000.00",
      "net_cash_flow": "125000.00"
    }
  ]
}
```

- **Error Responses:** `400` (invalid `space_id` or `period`), `401`, `404` (space not found).

---

## 5. Financial Spaces (`/api/spaces`)

**Ownership & Lifecycle Rules:**
- Every user has one default space (`is_default: true`, `name: "General Finances"`, `space_type: "general"`, `currency_code: "LKR"`).
- The default space **cannot** be renamed, have its `space_type` changed, be archived, or be deleted.
- Space names are case-insensitively unique per user among non-deleted spaces (`uq_financial_spaces_user_name_lower`).
- **Archived spaces** cannot be updated (`PUT`) and cannot participate in creating/updating/deleting transactions or budgets (`400`).

### `POST /api/spaces`
- **Purpose:** Creates a new non-default financial space (`currency_code: "LKR"`, `status: "active"`).
- **Auth:** Required.
- **Request Body:**
  - `name` (required, string, trimmed, 1–80 chars)
  - `space_type` (required, enum: `project` | `savings` | `business` | `other`)
  - `description` (optional/nullable, string, trimmed, max 500 chars; empty string transforms to `null`)
- **Success Response (`201 Created`):** `{ "status": "ok", "space": { ... } }`
- **Error Responses:** `400` (validation), `401`, `409` (duplicate space name).

### `GET /api/spaces`
- **Purpose:** Lists all non-deleted spaces owned by the user with computed `balance`.
- **Auth:** Required.
- **Query Parameters:** `status` (optional, `active` | `archived`)
- **Success Response (`200 OK`):** `{ "status": "ok", "spaces": [ ... ] }`
- **Error Responses:** `400`, `401`.

### `GET /api/spaces/:id`
- **Purpose:** Fetches a single space owned by the user with its computed `balance`.
- **Auth:** Required.
- **Path Parameters:** `id` (UUID)
- **Success Response (`200 OK`):** `{ "status": "ok", "space": { ... } }`
- **Error Responses:** `400`, `401`, `404`.

### `PUT /api/spaces/:id`
- **Purpose:** Updates `name`, `space_type`, and/or `description` of an active, non-deleted space. At least one field must be provided.
- **Auth:** Required.
- **Success Response (`200 OK`):** `{ "status": "ok", "space": { ... } }`
- **Error Responses:** `400` (validation, archived space, or renaming/retyping default space), `401`, `404`, `409` (already deleted or duplicate name).

### `PATCH /api/spaces/:id/archive`
- **Purpose:** Archives an active, non-default space (`status = 'archived'`).
- **Auth:** Required.
- **Success Response (`200 OK`):** `{ "status": "ok", "message": "Financial space archived", "space": { ... } }`
- **Error Responses:** `400` (default space), `401`, `404`, `409` (already archived or deleted).

### `PATCH /api/spaces/:id/restore`
- **Purpose:** Restores an archived space to `status = 'active'`.
- **Auth:** Required.
- **Success Response (`200 OK`):** `{ "status": "ok", "message": "Financial space restored", "space": { ... } }`
- **Error Responses:** `400`, `401`, `404`, `409` (already active or deleted).

### `DELETE /api/spaces/:id`
- **Purpose:** Soft-deletes a non-default space (`deleted_at = NOW()`), preserving historical transactions. If the space has a positive balance (same currency as default space), automatically creates `transfer` transaction(s) moving the balance to `"General Finances"`.
- **Auth:** Required.
- **Success Response (`200 OK`):**

```json
{
  "status": "ok",
  "message": "Financial space deleted. Its history has been preserved.",
  "space": { "id": "...", "balance": "0.00", "deleted_at": "..." },
  "transfers": []
}
```

- **Error Responses:** `400` (default space or invalid UUID), `401`, `404`, `409` (already deleted, negative balance, or currency mismatch).

---

## 6. Categories (`/api/categories`)

Category names are case-insensitively unique per `(user_id, type)` (`uq_categories_user_type_name_lower`).

### `POST /api/categories`
- **Purpose:** Creates an `income` or `expense` category.
- **Auth:** Required.
- **Request Body:** `name` (required, string, trimmed, 1–80 chars), `type` (required, `income` | `expense`).
- **Success Response (`201 Created`):** `{ "status": "ok", "category": { ... } }`
- **Error Responses:** `400`, `401`, `409` (duplicate category for this type).

### `GET /api/categories`
- **Purpose:** Lists user-owned categories ordered by `type ASC, LOWER(name) ASC`.
- **Auth:** Required.
- **Query Parameters:** `type` (optional, `income` | `expense`).
- **Success Response (`200 OK`):** `{ "status": "ok", "categories": [ ... ] }`
- **Error Responses:** `400`, `401`.

### `GET /api/categories/:id`
- **Purpose:** Fetches a single category by `id` (UUID).
- **Auth:** Required.
- **Success Response (`200 OK`):** `{ "status": "ok", "category": { ... } }`
- **Error Responses:** `400`, `401`, `404`.

### `PUT /api/categories/:id`
- **Purpose:** Updates `name` and/or `type` (at least one required).
- **Auth:** Required.
- **Success Response (`200 OK`):** `{ "status": "ok", "category": { ... } }`
- **Error Responses:** `400`, `401`, `404`, `409` (duplicate name+type, or changing `type` while referenced by transactions/budgets via `fk_transactions_category` / `fk_budgets_category`).

### `DELETE /api/categories/:id`
- **Purpose:** Deletes an unreferenced category.
- **Auth:** Required.
- **Success Response (`200 OK`):** `{ "status": "ok", "message": "Category deleted", "category": { ... } }`
- **Error Responses:** `400`, `401`, `404`, `409` (referenced by existing transactions or budgets).

---

## 7. Transactions (`/api/transactions`)

**Database & Type Rules (`chk_transactions_rules`):**
- `income`: `from_space_id` must be `null`/omitted, `to_space_id` required, `category_id` required (must be `type = 'income'`).
- `expense`: `from_space_id` required, `to_space_id` must be `null`/omitted, `category_id` required (must be `type = 'expense'`).
- `transfer`: `from_space_id` and `to_space_id` both required and different; `category_id` must be `null`/omitted. Moves funds between two active spaces without affecting combined net worth.
- `opening_balance`: `from_space_id` and `category_id` must be `null`/omitted; `to_space_id` required. Enforced by `uq_transactions_one_opening_balance_per_space` (at most one opening balance per space).
- `amount`: Positive number or numeric string (`^\d{1,10}(\.\d{1,2})?$`, `> 0`).
- `transaction_date`: Optional `YYYY-MM-DD` calendar date (defaults to PostgreSQL `CURRENT_DATE`).
- **Archived-space restriction:** All involved spaces must be `active` and non-deleted for `POST`, `PUT`, and `DELETE`.

### `POST /api/transactions`
- **Purpose:** Creates a transaction.
- **Auth:** Required.
- **Request Body Example (`expense`):**

```json
{
  "type": "expense",
  "from_space_id": "11111111-1111-4111-8111-111111111111",
  "category_id": "22222222-2222-4222-8222-222222222222",
  "amount": "2500.50",
  "description": "Weekly groceries",
  "transaction_date": "2026-12-19"
}
```

- **Success Response (`201 Created`):** `{ "status": "ok", "transaction": { ... } }`
- **Error Responses:** `400` (validation, mismatched category type, or archived space), `401`, `404` (space or category not found), `409` (duplicate `opening_balance` for space).

### `GET /api/transactions`
- **Purpose:** Lists transactions with filtering, sorting, and pagination.
- **Auth:** Required.
- **Query Parameters:**
  - `type` (optional): `income` | `expense` | `transfer` | `opening_balance`
  - `space_id` (optional, UUID): Matches either `from_space_id` or `to_space_id`
  - `category_id` (optional, UUID)
  - `start_date`, `end_date` (optional, `YYYY-MM-DD`; `start_date <= end_date`)
  - `page` (optional, integer `>= 1`, default `1`)
  - `limit` (optional, integer `1`–`100`, default `20`)
  - `sort_by` (optional: `transaction_date` | `created_at` | `amount`, default `transaction_date`)
  - `sort_order` (optional: `asc` | `desc`, default `desc`)
- **Success Response (`200 OK`):**

```json
{
  "status": "ok",
  "transactions": [],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 0,
    "totalPages": 0
  }
}
```

- **Error Responses:** `400`, `401`.

### `GET /api/transactions/:id`
- **Purpose:** Fetches a single transaction by UUID.
- **Auth:** Required.
- **Success Response (`200 OK`):** `{ "status": "ok", "transaction": { ... } }`
- **Error Responses:** `400`, `401`, `404`.

### `PUT /api/transactions/:id`
- **Purpose:** Updates mutable fields (`from_space_id`, `to_space_id`, `category_id`, `amount`, `description`, `transaction_date`). Transaction `type` cannot be changed.
- **Auth:** Required.
- **Success Response (`200 OK`):** `{ "status": "ok", "transaction": { ... } }`
- **Error Responses:** `400` (attempting to change `type`, rule violation, or archived space), `401`, `404`, `409` (duplicate `opening_balance`).

### `DELETE /api/transactions/:id`
- **Purpose:** Deletes a transaction (requires involved spaces to be active).
- **Auth:** Required.
- **Success Response (`200 OK`):** `{ "status": "ok", "message": "Transaction deleted", "transaction": { ... } }`
- **Error Responses:** `400` (archived space), `401`, `404`.

---

## 8. Budgets (`/api/budgets`)

**Database & Domain Rules:**
- Budgets apply only to `expense` categories (`fk_budgets_category`, verified in `budgetService.js`).
- Unique per `(user_id, space_id, category_id, month_start)` (`uq_budgets_user_space_cat_month`).
- Responses compute `spent`, `remaining`, and `percentage_used` from `expense` transactions in the budget's `space_id`, `category_id`, and calendar month.
- Creating or updating a budget for an archived space is rejected (`400`).

### `POST /api/budgets`
- **Purpose:** Creates a monthly expense budget.
- **Auth:** Required.
- **Request Body:** `space_id` (UUID), `category_id` (UUID, must be `expense`), `month` (`YYYY-MM`), `amount` (positive numeric string/number, up to 10 integer digits and 2 decimals).
- **Success Response (`201 Created`):**

```json
{
  "status": "ok",
  "budget": {
    "id": "33333333-3333-4333-8333-333333333333",
    "user_id": "usr_12345",
    "space_id": "11111111-1111-4111-8111-111111111111",
    "space_name": "General Finances",
    "space_status": "active",
    "space_deleted_at": null,
    "category_id": "22222222-2222-4222-8222-222222222222",
    "category_name": "Groceries",
    "month": "2026-12",
    "month_start": "2026-12-01",
    "amount": "30000.00",
    "spent": "2500.50",
    "remaining": "27499.50",
    "percentage_used": "8.34",
    "created_at": "2026-12-01T10:00:00.000Z",
    "updated_at": "2026-12-01T10:00:00.000Z"
  }
}
```

- **Error Responses:** `400` (validation, non-expense category, or archived space), `401`, `404` (space or category not found), `409` (duplicate budget for space, category, and month).

### `GET /api/budgets`
- **Purpose:** Lists budgets with computed spending metrics and pagination.
- **Auth:** Required.
- **Query Parameters:** `space_id` (UUID), `category_id` (UUID), `month` (`YYYY-MM`), `page` (default `1`), `limit` (`1`–`100`, default `20`).
- **Success Response (`200 OK`):** `{ "status": "ok", "budgets": [ ... ], "pagination": { "page": 1, "limit": 20, "total": 0, "totalPages": 0 } }`
- **Error Responses:** `400`, `401`.

### `GET /api/budgets/:id`
- **Purpose:** Fetches a single budget by UUID with spending metrics.
- **Auth:** Required.
- **Success Response (`200 OK`):** `{ "status": "ok", "budget": { ... } }`
- **Error Responses:** `400`, `401`, `404`.

### `PUT /api/budgets/:id`
- **Purpose:** Updates `space_id`, `category_id`, `month`, and/or `amount` (at least one required).
- **Auth:** Required.
- **Success Response (`200 OK`):** `{ "status": "ok", "budget": { ... } }`
- **Error Responses:** `400` (validation, non-expense category, or archived space), `401`, `404`, `409` (duplicate budget).

### `DELETE /api/budgets/:id`
- **Purpose:** Deletes a budget.
- **Auth:** Required.
- **Success Response (`200 OK`):** `{ "status": "ok", "message": "Budget deleted", "budget": { ... } }`
- **Error Responses:** `400`, `401`, `404`.

---

## Local API Testing Examples

Start the backend (`cd server && npm run dev`) on `http://localhost:5000`, then test with `curl`:

```bash
# 1. Health checks
curl http://localhost:5000/api/health
curl http://localhost:5000/api/health/db

# 2. Sign in and store session cookie in cookies.txt
curl -c cookies.txt -X POST http://localhost:5000/api/auth/sign-in/email \
  -H "Content-Type: application/json" \
  -d '{"email":"user@example.com","password":"your_password"}'

# 3. Fetch current user and default space
curl -b cookies.txt http://localhost:5000/api/me

# 4. List spaces and dashboard summary
curl -b cookies.txt http://localhost:5000/api/spaces
curl -b cookies.txt "http://localhost:5000/api/dashboard/summary"
```
