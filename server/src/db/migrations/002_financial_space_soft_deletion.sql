-- Preserve financial space records while keeping deleted spaces out of live lists.
ALTER TABLE financial_spaces
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_financial_spaces_default_not_deleted'
      AND conrelid = 'financial_spaces'::regclass
  ) THEN
    ALTER TABLE financial_spaces
      ADD CONSTRAINT chk_financial_spaces_default_not_deleted
      CHECK (NOT is_default OR deleted_at IS NULL);
  END IF;
END;
$$;

DROP INDEX IF EXISTS uq_financial_spaces_user_name_lower;
CREATE UNIQUE INDEX uq_financial_spaces_user_name_lower
  ON financial_spaces (user_id, LOWER(name))
  WHERE deleted_at IS NULL;

DROP INDEX IF EXISTS idx_financial_spaces_user_status;
CREATE INDEX idx_financial_spaces_user_status
  ON financial_spaces (user_id, status)
  WHERE deleted_at IS NULL;
