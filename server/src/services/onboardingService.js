import pool from '../config/db.js';

const SPACE_COLUMNS = `
  id,
  user_id,
  name,
  description,
  space_type,
  is_default,
  currency_code,
  status,
  created_at,
  updated_at
`;

/**
 * Ensures the given user has their default "General Finances" space.
 * Idempotent and safe under concurrent requests.
 */
export async function ensureDefaultFinancialSpace(userId) {
  if (!userId || typeof userId !== 'string') {
    throw new Error('A valid userId is required to ensure default financial space.');
  }

  const insertResult = await pool.query(
    `
      INSERT INTO financial_spaces (
        user_id,
        name,
        space_type,
        is_default,
        currency_code,
        status
      )
      VALUES ($1, 'General Finances', 'general', TRUE, 'LKR', 'active')
      ON CONFLICT DO NOTHING
      RETURNING ${SPACE_COLUMNS};
    `,
    [userId]
  );

  if (insertResult.rows.length > 0) {
    return insertResult.rows[0];
  }

  const existingResult = await pool.query(
    `
      SELECT ${SPACE_COLUMNS}
      FROM financial_spaces
      WHERE user_id = $1 AND is_default = TRUE
      LIMIT 1;
    `,
    [userId]
  );

  if (existingResult.rows.length === 0) {
    throw new Error(
      'Default financial space could not be created or retrieved for the user.'
    );
  }

  return existingResult.rows[0];
}
