-- SpendWise Initial Application Schema
-- Requires Better Auth's "user" table (id TEXT PRIMARY KEY) to already exist.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Shared trigger function to automatically maintain updated_at timestamps
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- 1. Financial Spaces
-- Each space is an independent financial ledger owned by a Better Auth user.
-- ============================================================================
CREATE TABLE IF NOT EXISTS financial_spaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  name VARCHAR(100) NOT NULL CHECK (name ~ '[^[:space:]]'),
  description TEXT,
  space_type VARCHAR(20) NOT NULL DEFAULT 'general'
    CHECK (space_type IN ('general', 'project', 'savings', 'business', 'other')),
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  currency_code CHAR(3) NOT NULL DEFAULT 'LKR'
    CHECK (currency_code ~ '^[A-Z]{3}$'),
  status VARCHAR(20) NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_financial_spaces_id_user UNIQUE (id, user_id),
  CONSTRAINT chk_financial_spaces_default_consistency CHECK (
    (is_default = TRUE AND space_type = 'general' AND name = 'General Finances')
    OR
    (is_default = FALSE AND space_type IN ('project', 'savings', 'business', 'other'))
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_financial_spaces_user_name_lower
  ON financial_spaces (user_id, LOWER(name));

CREATE UNIQUE INDEX IF NOT EXISTS uq_financial_spaces_one_default_per_user
  ON financial_spaces (user_id)
  WHERE is_default = TRUE;

CREATE INDEX IF NOT EXISTS idx_financial_spaces_user_status
  ON financial_spaces (user_id, status);

DROP TRIGGER IF EXISTS trg_financial_spaces_updated_at ON financial_spaces;
CREATE TRIGGER trg_financial_spaces_updated_at
  BEFORE UPDATE ON financial_spaces
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- ============================================================================
-- 2. Categories
-- User-owned income and expense categories, reusable across spaces.
-- ============================================================================
CREATE TABLE IF NOT EXISTS categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  name VARCHAR(80) NOT NULL CHECK (name ~ '[^[:space:]]'),
  type VARCHAR(10) NOT NULL CHECK (type IN ('income', 'expense')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_categories_id_user UNIQUE (id, user_id),
  CONSTRAINT uq_categories_id_user_type UNIQUE (id, user_id, type)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_categories_user_type_name_lower
  ON categories (user_id, type, LOWER(name));

CREATE INDEX IF NOT EXISTS idx_categories_user_type
  ON categories (user_id, type);

DROP TRIGGER IF EXISTS trg_categories_updated_at ON categories;
CREATE TRIGGER trg_categories_updated_at
  BEFORE UPDATE ON categories
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- ============================================================================
-- 3. Transactions
-- Unified ledger supporting income, expense, transfer, and opening_balance.
-- ============================================================================
CREATE TABLE IF NOT EXISTS transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  type VARCHAR(20) NOT NULL
    CHECK (type IN ('income', 'expense', 'transfer', 'opening_balance')),
  from_space_id UUID,
  to_space_id UUID,
  category_id UUID,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  description VARCHAR(255) NOT NULL DEFAULT '',
  transaction_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- Composite foreign keys guarantee spaces and categories belong to the same user
  CONSTRAINT fk_transactions_from_space
    FOREIGN KEY (from_space_id, user_id)
    REFERENCES financial_spaces (id, user_id)
    ON DELETE RESTRICT,

  CONSTRAINT fk_transactions_to_space
    FOREIGN KEY (to_space_id, user_id)
    REFERENCES financial_spaces (id, user_id)
    ON DELETE RESTRICT,

  -- When category_id IS NOT NULL, guarantees matching user_id AND matching type (income/expense)
  CONSTRAINT fk_transactions_category
    FOREIGN KEY (category_id, user_id, type)
    REFERENCES categories (id, user_id, type)
    ON DELETE RESTRICT,

  -- Enforce strict structural rules per transaction type
  CONSTRAINT chk_transactions_rules CHECK (
    (
      type = 'income'
      AND from_space_id IS NULL
      AND to_space_id IS NOT NULL
      AND category_id IS NOT NULL
    )
    OR (
      type = 'expense'
      AND from_space_id IS NOT NULL
      AND to_space_id IS NULL
      AND category_id IS NOT NULL
    )
    OR (
      type = 'transfer'
      AND from_space_id IS NOT NULL
      AND to_space_id IS NOT NULL
      AND from_space_id <> to_space_id
      AND category_id IS NULL
    )
    OR (
      type = 'opening_balance'
      AND from_space_id IS NULL
      AND to_space_id IS NOT NULL
      AND category_id IS NULL
    )
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_transactions_one_opening_balance_per_space
  ON transactions (user_id, to_space_id)
  WHERE type = 'opening_balance';

CREATE INDEX IF NOT EXISTS idx_transactions_user_date
  ON transactions (user_id, transaction_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_transactions_from_space
  ON transactions (from_space_id)
  WHERE from_space_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_transactions_to_space
  ON transactions (to_space_id)
  WHERE to_space_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_transactions_category
  ON transactions (category_id)
  WHERE category_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_transactions_updated_at ON transactions;
CREATE TRIGGER trg_transactions_updated_at
  BEFORE UPDATE ON transactions
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- ============================================================================
-- 4. Budgets
-- Planned monthly spending limits attached to a space and an expense category.
-- ============================================================================
CREATE TABLE IF NOT EXISTS budgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  space_id UUID NOT NULL,
  category_id UUID NOT NULL,
  category_type VARCHAR(10) NOT NULL DEFAULT 'expense'
    CHECK (category_type = 'expense'),
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  month_start DATE NOT NULL CHECK (EXTRACT(DAY FROM month_start) = 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT fk_budgets_space
    FOREIGN KEY (space_id, user_id)
    REFERENCES financial_spaces (id, user_id)
    ON DELETE CASCADE,

  -- Enforces that only expense categories belonging to the same user can be budgeted
  CONSTRAINT fk_budgets_category
    FOREIGN KEY (category_id, user_id, category_type)
    REFERENCES categories (id, user_id, type)
    ON DELETE RESTRICT,

  CONSTRAINT uq_budgets_user_space_cat_month
    UNIQUE (user_id, space_id, category_id, month_start)
);

CREATE INDEX IF NOT EXISTS idx_budgets_user_month
  ON budgets (user_id, month_start DESC, space_id);

DROP TRIGGER IF EXISTS trg_budgets_updated_at ON budgets;
CREATE TRIGGER trg_budgets_updated_at
  BEFORE UPDATE ON budgets
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();
