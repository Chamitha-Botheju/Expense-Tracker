# SpendWise — Database Design Documentation

This document describes the relational database design of **SpendWise**, verified directly against the SQL migrations (`server/src/db/migrations/`), migration runner (`server/src/db/migrate.js`), database configuration (`server/src/config/db.js`, `server/src/config/databaseUrl.js`), Better Auth configuration (`server/src/config/auth.js`, `server/test/database/better-auth-schema.sql`), and backend services (`server/src/services/`).

> [!NOTE]
> Live production database state on Neon PostgreSQL cannot be verified from repository files alone. All schema definitions below reflect the checked-in SQL migrations and configuration.

---

## 1. Database Overview

SpendWise uses a relational **PostgreSQL** schema designed for strict per-user data isolation and ledger integrity. Each user owns independent **Financial Spaces**, reusable **Categories**, a unified **Transactions** ledger (`income`, `expense`, `transfer`, `opening_balance`), and monthly **Budgets**.

---

## 2. Database Technology

- **Engine:** PostgreSQL (Neon PostgreSQL in production; `postgres:17-alpine` in CI and `server/compose.test.yaml` for integration tests).
- **Driver:** `node-postgres` (`pg` `^8.23.1`) using `pg.Pool` (`server/src/config/db.js`) with `max: 10`, `idleTimeoutMillis: 30000`, `connectionTimeoutMillis: 15000`, and a `pool.on('error', ...)` handler for Neon idle-connection suspension.
- **Extensions & Triggers (`001_initial_app_schema.sql`):**
  - `pgcrypto` (`gen_random_uuid()` for UUID primary keys).
  - `set_updated_at()` PL/pgSQL trigger function attached `BEFORE UPDATE` on `financial_spaces`, `categories`, `transactions`, and `budgets`.

---

## 3. Database Architecture

The database consists of three logical groups:

1. **Better Auth Tables (Auth Layer):** `"user"`, `"session"`, `"account"`, `"verification"` — managed by Better Auth and generated via the Better Auth CLI (`auth@1.7.29`).
2. **Application Tables (SpendWise Domain):** `financial_spaces`, `categories`, `transactions`, `budgets` — managed by versioned SQL migrations in `server/src/db/migrations/`.
3. **Migration Tracking Table:** `schema_migrations` — created and maintained by `server/src/db/migrate.js`.

---

## 4. Entity Relationship Diagram

```mermaid
erDiagram
    user {
        text id PK
        text name
        text email UK
        boolean emailVerified
        text image
        timestamptz createdAt
        timestamptz updatedAt
    }

    session {
        text id PK
        text userId FK
        text token UK
        timestamptz expiresAt
    }

    account {
        text id PK
        text userId FK
        text accountId
        text providerId
    }

    verification {
        text id PK
        text identifier
        text value
        timestamptz expiresAt
    }

    financial_spaces {
        uuid id PK
        text user_id FK
        varchar name
        text description
        varchar space_type
        boolean is_default
        char currency_code
        varchar status
        timestamptz deleted_at
        timestamptz created_at
        timestamptz updated_at
    }

    categories {
        uuid id PK
        text user_id FK
        varchar name
        varchar type
        timestamptz created_at
        timestamptz updated_at
    }

    transactions {
        uuid id PK
        text user_id FK
        varchar type
        uuid from_space_id FK
        uuid to_space_id FK
        uuid category_id FK
        numeric amount
        varchar description
        date transaction_date
        timestamptz created_at
        timestamptz updated_at
    }

    budgets {
        uuid id PK
        text user_id FK
        uuid space_id FK
        uuid category_id FK
        varchar category_type
        numeric amount
        date month_start
        timestamptz created_at
        timestamptz updated_at
    }

    user ||--o{ session : "has"
    user ||--o{ account : "has"
    user ||--o{ financial_spaces : "owns"
    user ||--o{ categories : "owns"
    user ||--o{ transactions : "owns"
    user ||--o{ budgets : "owns"
    financial_spaces ||--o{ transactions : "from_space_id / to_space_id"
    categories ||--o{ transactions : "category_id"
    financial_spaces ||--o{ budgets : "space_id"
    categories ||--o{ budgets : "category_id (expense)"
```

---

## 5. Table Descriptions

### Application Tables

#### `financial_spaces` (`001_initial_app_schema.sql`, `002_financial_space_soft_deletion.sql`)

| Column | Type | Nullable | Default | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `UUID` | `NOT NULL` | `gen_random_uuid()` | Primary key. |
| `user_id` | `TEXT` | `NOT NULL` | — | Owner user ID (`REFERENCES "user"(id) ON DELETE CASCADE`). |
| `name` | `VARCHAR(100)` | `NOT NULL` | — | Space display name (must contain non-whitespace). |
| `description` | `TEXT` | `NULL` | `NULL` | Optional space description. |
| `space_type` | `VARCHAR(20)` | `NOT NULL` | `'general'` | One of `general`, `project`, `savings`, `business`, `other`. |
| `is_default` | `BOOLEAN` | `NOT NULL` | `FALSE` | `TRUE` only for the user's `"General Finances"` space. |
| `currency_code` | `CHAR(3)` | `NOT NULL` | `'LKR'` | 3-letter uppercase ISO currency code (`^[A-Z]{3}$`). |
| `status` | `VARCHAR(20)` | `NOT NULL` | `'active'` | `active` or `archived`. |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` | `NULL` | Soft-deletion timestamp (added in migration `002`). |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Creation timestamp. |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Auto-updated via trigger. |

#### `categories` (`001_initial_app_schema.sql`)

| Column | Type | Nullable | Default | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `UUID` | `NOT NULL` | `gen_random_uuid()` | Primary key. |
| `user_id` | `TEXT` | `NOT NULL` | — | Owner user ID (`REFERENCES "user"(id) ON DELETE CASCADE`). |
| `name` | `VARCHAR(80)` | `NOT NULL` | — | Category name (must contain non-whitespace). |
| `type` | `VARCHAR(10)` | `NOT NULL` | — | `income` or `expense`. |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Creation timestamp. |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Auto-updated via trigger. |

#### `transactions` (`001_initial_app_schema.sql`)

| Column | Type | Nullable | Default | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `UUID` | `NOT NULL` | `gen_random_uuid()` | Primary key. |
| `user_id` | `TEXT` | `NOT NULL` | — | Owner user ID (`REFERENCES "user"(id) ON DELETE CASCADE`). |
| `type` | `VARCHAR(20)` | `NOT NULL` | — | `income`, `expense`, `transfer`, or `opening_balance`. |
| `from_space_id` | `UUID` | `NULL` | `NULL` | Source space for `expense` and `transfer`. |
| `to_space_id` | `UUID` | `NULL` | `NULL` | Destination space for `income`, `transfer`, and `opening_balance`. |
| `category_id` | `UUID` | `NULL` | `NULL` | Category ID for `income` and `expense`; `NULL` for `transfer` and `opening_balance`. |
| `amount` | `NUMERIC(12, 2)` | `NOT NULL` | — | Positive monetary amount (`amount > 0`). |
| `description` | `VARCHAR(255)` | `NOT NULL` | `''` | Transaction note/description. |
| `transaction_date` | `DATE` | `NOT NULL` | `CURRENT_DATE` | Calendar date of the transaction. |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Creation timestamp. |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Auto-updated via trigger. |

#### `budgets` (`001_initial_app_schema.sql`)

| Column | Type | Nullable | Default | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `UUID` | `NOT NULL` | `gen_random_uuid()` | Primary key. |
| `user_id` | `TEXT` | `NOT NULL` | — | Owner user ID (`REFERENCES "user"(id) ON DELETE CASCADE`). |
| `space_id` | `UUID` | `NOT NULL` | — | Target financial space ID. |
| `category_id` | `UUID` | `NOT NULL` | — | Target expense category ID. |
| `category_type` | `VARCHAR(10)` | `NOT NULL` | `'expense'` | Fixed to `'expense'` (`CHECK (category_type = 'expense')`) for composite FK enforcement. |
| `amount` | `NUMERIC(12, 2)` | `NOT NULL` | — | Monthly budget limit (`amount > 0`). |
| `month_start` | `DATE` | `NOT NULL` | — | First day of the budget month (`EXTRACT(DAY FROM month_start) = 1`). |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Creation timestamp. |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Auto-updated via trigger. |

#### `schema_migrations` (`server/src/db/migrate.js`)

| Column | Type | Nullable | Default | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `filename` | `TEXT` | `NOT NULL` | — | Primary key; migration filename (e.g., `001_initial_app_schema.sql`). |
| `applied_at` | `TIMESTAMPTZ` | `NOT NULL` | `NOW()` | Timestamp when the migration was applied. |

### Better Auth Tables (`server/test/database/better-auth-schema.sql`)

Better Auth manages authentication identity and session state in four tables:
- **`"user"`**: `id` (`TEXT` PK), `name`, `email` (`UNIQUE`), `emailVerified` (`BOOLEAN`), `image` (`NULL`), `createdAt`, `updatedAt`.
- **`"session"`**: `id` (`TEXT` PK), `userId` (FK → `"user"(id)` `ON DELETE CASCADE`), `token` (`UNIQUE`), `expiresAt`, `ipAddress` (`NULL`), `userAgent` (`NULL`), `createdAt`, `updatedAt`.
- **`"account"`**: `id` (`TEXT` PK), `userId` (FK → `"user"(id)` `ON DELETE CASCADE`), `accountId`, `providerId`, `password` (`NULL`), token fields, `createdAt`, `updatedAt`.
- **`"verification"`**: `id` (`TEXT` PK), `identifier`, `value`, `expiresAt`, `createdAt`, `updatedAt`.

---

## 6. Primary Keys and Foreign Keys

- **Primary Keys:** All four application tables use `UUID` primary keys generated by `gen_random_uuid()`. Better Auth tables use `TEXT` primary keys.
- **Composite Foreign Keys (Cross-User Isolation):**
  - `financial_spaces` defines `UNIQUE (id, user_id)` (`uq_financial_spaces_id_user`).
  - `categories` defines `UNIQUE (id, user_id)` (`uq_categories_id_user`) and `UNIQUE (id, user_id, type)` (`uq_categories_id_user_type`).
  - `transactions`:
    - `fk_transactions_from_space`: `(from_space_id, user_id) REFERENCES financial_spaces (id, user_id) ON DELETE RESTRICT`
    - `fk_transactions_to_space`: `(to_space_id, user_id) REFERENCES financial_spaces (id, user_id) ON DELETE RESTRICT`
    - `fk_transactions_category`: `(category_id, user_id, type) REFERENCES categories (id, user_id, type) ON DELETE RESTRICT`
  - `budgets`:
    - `fk_budgets_space`: `(space_id, user_id) REFERENCES financial_spaces (id, user_id) ON DELETE CASCADE`
    - `fk_budgets_category`: `(category_id, user_id, category_type) REFERENCES categories (id, user_id, type) ON DELETE RESTRICT`

---

## 7. Relationships Between Tables

- **`"user"` → Application Tables (`1:N`):** Every row in `financial_spaces`, `categories`, `transactions`, and `budgets` belongs to a single `"user"` with `ON DELETE CASCADE`.
- **`financial_spaces` → `transactions` (`1:N`):** Connected via `from_space_id` (outflows) and `to_space_id` (inflows). `ON DELETE RESTRICT` prevents hard-deleting a space with transactions.
- **`categories` → `transactions` (`1:N`):** Connected via `category_id` for `income` and `expense` transactions, enforcing matching `type`.
- **`financial_spaces` → `budgets` (`1:N`):** Each budget targets one space (`ON DELETE CASCADE`).
- **`categories` → `budgets` (`1:N`):** Each budget targets one `expense` category (`ON DELETE RESTRICT`).

---

## 8. Database Constraints

### Database-Enforced Rules (SQL)
- **Default Space Consistency (`chk_financial_spaces_default_consistency`):** `is_default = TRUE` requires `space_type = 'general'` and `name = 'General Finances'`; non-default spaces must use `project`, `savings`, `business`, or `other`.
- **Default Space Not Deleted (`chk_financial_spaces_default_not_deleted`):** `NOT is_default OR deleted_at IS NULL`.
- **Transaction Type Rules (`chk_transactions_rules`):** Strictly enforces which `from_space_id`, `to_space_id`, and `category_id` columns must be `NULL` vs. `NOT NULL` for `income`, `expense`, `transfer`, and `opening_balance`, and requires `from_space_id <> to_space_id` on transfers.
- **Category Type Matching:** Composite foreign keys `fk_transactions_category` and `fk_budgets_category` prevent assigning an `income` category to an `expense` transaction or budget.
- **Positive Amounts:** `CHECK (amount > 0)` on both `transactions` and `budgets`.
- **Budget Month Boundary:** `CHECK (EXTRACT(DAY FROM month_start) = 1)` and `UNIQUE (user_id, space_id, category_id, month_start)` (`uq_budgets_user_space_cat_month`).

### Application-Enforced Rules (Node.js / Express Services)
- **Archived Space Restrictions:** `spaceService.js`, `transactionService.js`, and `budgetService.js` reject updates to archived spaces and block creating/updating/deleting transactions or budgets involving archived spaces (`400 Bad Request`).
- **Soft-Delete Balance Transfer:** `spaceService.deleteSpace` rejects deleting spaces with negative balances (`409`) and automatically creates `transfer` transaction(s) to `"General Finances"` when a deleted space has a positive balance.
- **Immutable Transaction Type:** `transactionService.updateTransaction` rejects changing `type` (`400`).
- **Reporting Timezone:** `dashboardService.js` and `spaceService.js` compute current-month bounds and auto-transfer dates in `Asia/Colombo`.

---

## 9. Indexes and Their Purposes

| Table | Index Name | Definition / Scope | Purpose |
| :--- | :--- | :--- | :--- |
| `financial_spaces` | `uq_financial_spaces_user_name_lower` | `UNIQUE (user_id, LOWER(name)) WHERE deleted_at IS NULL` | Case-insensitive unique space names among active/archived spaces. |
| `financial_spaces` | `uq_financial_spaces_one_default_per_user` | `UNIQUE (user_id) WHERE is_default = TRUE` | Guarantees at most one default space per user. |
| `financial_spaces` | `idx_financial_spaces_user_status` | `(user_id, status) WHERE deleted_at IS NULL` | Speeds up active/archived space listing. |
| `categories` | `uq_categories_user_type_name_lower` | `UNIQUE (user_id, type, LOWER(name))` | Case-insensitive unique category names per type. |
| `categories` | `idx_categories_user_type` | `(user_id, type)` | Speeds up filtered category queries. |
| `transactions` | `uq_transactions_one_opening_balance_per_space` | `UNIQUE (user_id, to_space_id) WHERE type = 'opening_balance'` | Enforces at most one opening balance per space. |
| `transactions` | `idx_transactions_user_date` | `(user_id, transaction_date DESC, created_at DESC)` | Optimizes paginated ledger and dashboard queries. |
| `transactions` | `idx_transactions_from_space` | `(from_space_id) WHERE from_space_id IS NOT NULL` | Speeds up space outflow/balance aggregation. |
| `transactions` | `idx_transactions_to_space` | `(to_space_id) WHERE to_space_id IS NOT NULL` | Speeds up space inflow/balance aggregation. |
| `transactions` | `idx_transactions_category` | `(category_id) WHERE category_id IS NOT NULL` | Speeds up category breakdown and FK checks. |
| `budgets` | `idx_budgets_user_month` | `(user_id, month_start DESC, space_id)` | Optimizes monthly budget listing. |

---

## 10. Financial Space Data Organization

Every user receives one default `"General Finances"` space (`is_default = TRUE`, `space_type = 'general'`, `currency_code = 'LKR'`) via `ensureDefaultFinancialSpace` (`server/src/services/onboardingService.js`) during Better Auth user creation and on `requireAuth` checks. Additional spaces (`project`, `savings`, `business`, `other`) act as isolated sub-ledgers whose balances are dynamically aggregated from `transactions`:

$$\text{Space Balance} = \sum \text{amount (where } \texttt{to\_space\_id} = \text{space)} - \sum \text{amount (where } \texttt{from\_space\_id} = \text{space)}$$

---

## 11. Transaction Data Model

All financial movements live in `transactions` and are governed by `chk_transactions_rules`:

- **`income`**: Credits `to_space_id` (`from_space_id IS NULL`), requires an `income` `category_id`.
- **`expense`**: Debits `from_space_id` (`to_space_id IS NULL`), requires an `expense` `category_id`.
- **`transfer`**: Debits `from_space_id` and credits `to_space_id` (`from_space_id <> to_space_id`, `category_id IS NULL`). Moves funds between spaces without changing combined net balance.
- **`opening_balance`**: Credits `to_space_id` (`from_space_id IS NULL`, `category_id IS NULL`), limited to one per space by `uq_transactions_one_opening_balance_per_space`.

---

## 12. Budget and Category Relationships

Budgets link `(user_id, space_id, category_id, month_start)` and enforce `category_type = 'expense'` via `fk_budgets_category`. In `budgetService.js`, `spent` is calculated dynamically by joining `transactions` where `type = 'expense'`, `from_space_id = b.space_id`, `category_id = b.category_id`, and `transaction_date` falls within `[b.month_start, b.month_start + 1 month)`.

---

## 13. Soft Deletion and Archiving Behaviour

- **Archiving (`status = 'archived'`):** Preserves the space and all its transactions/budgets. Archived spaces remain visible in filtered lists and dashboard history, but application services block editing the space or mutating its transactions/budgets until restored (`status = 'active'`).
- **Soft Deletion (`deleted_at IS NOT NULL`):** `spaceService.deleteSpace` marks `deleted_at = NOW()` instead of issuing `DELETE FROM financial_spaces`, preserving historical transactions (`fk_transactions_from_space` / `fk_transactions_to_space` use `ON DELETE RESTRICT`). Partial unique indexes (`WHERE deleted_at IS NULL`) allow a user to reuse a deleted space's name.

---

## 14. Database Migration Strategy

- **Manual Execution:** Migrations do not run on server startup.
- **Order of Operations:**
  1. Generate and apply Better Auth tables (`"user"`, `"session"`, `"account"`, `"verification"`) using `npx --yes auth@1.7.29 generate --config ./src/config/auth.js --output <file.sql>`.
  2. Run `npm run db:migrate` from `server/` (`server/src/db/migrate.js`), which creates `schema_migrations` if missing and applies pending `.sql` files from `server/src/db/migrations/` in sorted order inside individual transactions.
- **Disposable Test Database:** Integration tests and CI use `server/compose.test.yaml` (`spendwise_test` on PostgreSQL 17 in tmpfs) and guarded `db:test:*` scripts (`server/test/database/README.md`).

---

## 15. Data Integrity and Security Considerations

- **Multi-Layer User Isolation:** Every query filters by `user_id = $...` from the authenticated Better Auth session, and composite foreign keys prevent cross-user references even at the SQL layer.
- **Concurrency & Deadlock Prevention:** `spaceService.js`, `transactionService.js`, and `budgetService.js` wrap mutations in `BEGIN`/`COMMIT` transactions and lock involved `financial_spaces` rows with `FOR UPDATE` in deterministic ascending UUID order.
- **Transport Security:** `server/src/config/databaseUrl.js` enforces `ssl: { rejectUnauthorized: true }` for all remote and production connections and rejects insecure `sslmode` or `host` query overrides.
