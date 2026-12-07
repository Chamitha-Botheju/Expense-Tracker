import pool from '../config/db.js';
import AppError from '../utils/AppError.js';

const SPACE_COLUMNS = `
  fs.id,
  fs.user_id,
  fs.name,
  fs.description,
  fs.space_type,
  fs.is_default,
  fs.currency_code,
  fs.status,
  fs.created_at,
  fs.updated_at
`;

const BALANCE_EXPRESSION = `
  (
    COALESCE(SUM(CASE WHEN t.to_space_id = fs.id THEN t.amount ELSE 0 END), 0)
    - COALESCE(SUM(CASE WHEN t.from_space_id = fs.id THEN t.amount ELSE 0 END), 0)
  )::NUMERIC(12, 2) AS balance
`;

const SPACE_NAME_UNIQUE_INDEX = 'uq_financial_spaces_user_name_lower';

function handleSpaceDbError(error) {
  if (
    error.code === '23505' &&
    error.constraint === SPACE_NAME_UNIQUE_INDEX
  ) {
    throw new AppError(
      409,
      'A financial space with this name already exists'
    );
  }
  throw error;
}

export async function createSpace(
  userId,
  { name, space_type, description = null }
) {
  try {
    const result = await pool.query(
      `
        INSERT INTO financial_spaces (
          user_id,
          name,
          description,
          space_type,
          is_default,
          currency_code,
          status
        )
        VALUES ($1, $2, $3, $4, FALSE, 'LKR', 'active')
        RETURNING
          id,
          user_id,
          name,
          description,
          space_type,
          is_default,
          currency_code,
          status,
          created_at,
          updated_at,
          '0.00'::NUMERIC(12, 2) AS balance;
      `,
      [userId, name, description ?? null, space_type]
    );

    return result.rows[0];
  } catch (error) {
    handleSpaceDbError(error);
  }
}

export async function listSpaces(userId, { status } = {}) {
  const params = [userId];
  let whereClause = 'WHERE fs.user_id = $1';

  if (status !== undefined) {
    params.push(status);
    whereClause += ` AND fs.status = $${params.length}`;
  }

  const result = await pool.query(
    `
      SELECT
        ${SPACE_COLUMNS},
        ${BALANCE_EXPRESSION}
      FROM financial_spaces fs
      LEFT JOIN transactions t
        ON (t.to_space_id = fs.id OR t.from_space_id = fs.id)
        AND t.user_id = fs.user_id
      ${whereClause}
      GROUP BY fs.id
      ORDER BY fs.is_default DESC, fs.status ASC, LOWER(fs.name) ASC;
    `,
    params
  );

  return result.rows;
}

export async function getSpaceById(userId, spaceId) {
  const result = await pool.query(
    `
      SELECT
        ${SPACE_COLUMNS},
        ${BALANCE_EXPRESSION}
      FROM financial_spaces fs
      LEFT JOIN transactions t
        ON (t.to_space_id = fs.id OR t.from_space_id = fs.id)
        AND t.user_id = fs.user_id
      WHERE fs.id = $1 AND fs.user_id = $2
      GROUP BY fs.id
      LIMIT 1;
    `,
    [spaceId, userId]
  );

  if (result.rows.length === 0) {
    throw new AppError(404, 'Financial space not found');
  }

  return result.rows[0];
}

export async function updateSpace(userId, spaceId, updates) {
  const existing = await getSpaceById(userId, spaceId);

  if (existing.status === 'archived') {
    throw new AppError(
      400,
      'Archived spaces cannot be updated. Restore the space first.'
    );
  }

  if (existing.is_default) {
    if (updates.name !== undefined && updates.name !== existing.name) {
      throw new AppError(
        400,
        'The default General Finances space cannot be renamed'
      );
    }
    if (
      updates.space_type !== undefined &&
      updates.space_type !== existing.space_type
    ) {
      throw new AppError(
        400,
        'The default General Finances space type cannot be changed'
      );
    }
  }

  const setClauses = [];
  const values = [];

  if (updates.name !== undefined && !existing.is_default) {
    values.push(updates.name);
    setClauses.push(`name = $${values.length}`);
  }

  if (updates.space_type !== undefined && !existing.is_default) {
    values.push(updates.space_type);
    setClauses.push(`space_type = $${values.length}`);
  }

  if (updates.description !== undefined) {
    values.push(updates.description);
    setClauses.push(`description = $${values.length}`);
  }

  if (setClauses.length === 0) {
    return existing;
  }

  values.push(spaceId, userId);
  const idParam = values.length - 1;
  const userIdParam = values.length;

  try {
    const result = await pool.query(
      `
        UPDATE financial_spaces
        SET ${setClauses.join(', ')}
        WHERE id = $${idParam} AND user_id = $${userIdParam}
        RETURNING id;
      `,
      values
    );

    if (result.rows.length === 0) {
      throw new AppError(404, 'Financial space not found');
    }

    return getSpaceById(userId, spaceId);
  } catch (error) {
    handleSpaceDbError(error);
  }
}

export async function archiveSpace(userId, spaceId) {
  const existing = await getSpaceById(userId, spaceId);

  if (existing.is_default) {
    throw new AppError(
      400,
      'The default General Finances space cannot be archived'
    );
  }

  if (existing.status === 'archived') {
    throw new AppError(409, 'Financial space is already archived');
  }

  const result = await pool.query(
    `
      UPDATE financial_spaces
      SET status = 'archived'
      WHERE id = $1 AND user_id = $2
      RETURNING id;
    `,
    [spaceId, userId]
  );

  if (result.rows.length === 0) {
    throw new AppError(404, 'Financial space not found');
  }

  return getSpaceById(userId, spaceId);
}

export async function restoreSpace(userId, spaceId) {
  const existing = await getSpaceById(userId, spaceId);

  if (existing.status === 'active') {
    throw new AppError(409, 'Financial space is already active');
  }

  const result = await pool.query(
    `
      UPDATE financial_spaces
      SET status = 'active'
      WHERE id = $1 AND user_id = $2
      RETURNING id;
    `,
    [spaceId, userId]
  );

  if (result.rows.length === 0) {
    throw new AppError(404, 'Financial space not found');
  }

  return getSpaceById(userId, spaceId);
}
