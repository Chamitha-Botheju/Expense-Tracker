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
  fs.deleted_at,
  fs.created_at,
  fs.updated_at
`;

const BALANCE_EXPRESSION = `
  (
    COALESCE(SUM(CASE WHEN t.to_space_id = fs.id THEN t.amount ELSE 0 END), 0)
    - COALESCE(SUM(CASE WHEN t.from_space_id = fs.id THEN t.amount ELSE 0 END), 0)
  )::NUMERIC(14, 2) AS balance
`;

const SPACE_NAME_UNIQUE_INDEX = 'uq_financial_spaces_user_name_lower';
const MAX_TRANSACTION_AMOUNT = '9999999999.99';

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
          status,
          deleted_at
        )
        VALUES ($1, $2, $3, $4, FALSE, 'LKR', 'active', NULL)
        RETURNING
          id,
          user_id,
          name,
          description,
          space_type,
          is_default,
          currency_code,
          status,
          deleted_at,
          created_at,
          updated_at,
          '0.00'::NUMERIC(14, 2) AS balance;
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
  let whereClause = 'WHERE fs.user_id = $1 AND fs.deleted_at IS NULL';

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

async function getSpaceByIdWithClient(client, userId, spaceId) {
  const result = await client.query(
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

export async function getSpaceById(userId, spaceId) {
  return getSpaceByIdWithClient(pool, userId, spaceId);
}

async function safeRollback(client) {
  try {
    await client.query('ROLLBACK');
  } catch {
    // Ignore rollback failures if the connection was already lost
  }
}

export async function updateSpace(userId, spaceId, updates) {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const lockedSpaceResult = await client.query(
      `
        SELECT
          id,
          user_id,
          name,
          description,
          space_type,
          is_default,
          currency_code,
          status,
          deleted_at,
          created_at,
          updated_at
        FROM financial_spaces
        WHERE id = $1 AND user_id = $2
        FOR UPDATE;
      `,
      [spaceId, userId]
    );

    if (lockedSpaceResult.rows.length === 0) {
      throw new AppError(404, 'Financial space not found');
    }

    const existing = lockedSpaceResult.rows[0];

    if (existing.deleted_at) {
      throw new AppError(409, 'Financial space has already been deleted');
    }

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

    if (setClauses.length > 0) {
      values.push(spaceId, userId);
      const idParam = values.length - 1;
      const userIdParam = values.length;

      const result = await client.query(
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
    }

    const updated = await getSpaceByIdWithClient(client, userId, spaceId);
    await client.query('COMMIT');
    return updated;
  } catch (error) {
    await safeRollback(client);
    handleSpaceDbError(error);
  } finally {
    client.release();
  }

}

export async function archiveSpace(userId, spaceId) {
  const existing = await getSpaceById(userId, spaceId);

  if (existing.deleted_at) {
    throw new AppError(409, 'Financial space has already been deleted');
  }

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
      WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL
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

  if (existing.deleted_at) {
    throw new AppError(409, 'Financial space has already been deleted');
  }

  if (existing.status === 'active') {
    throw new AppError(409, 'Financial space is already active');
  }

  const result = await pool.query(
    `
      UPDATE financial_spaces
      SET status = 'active'
      WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL
      RETURNING id;
    `,
    [spaceId, userId]
  );

  if (result.rows.length === 0) {
    throw new AppError(404, 'Financial space not found');
  }

  return getSpaceById(userId, spaceId);
}

export async function deleteSpace(userId, spaceId) {
  const client = await pool.connect();
  const targetSpaceId = spaceId.toLowerCase();

  try {
    await client.query('BEGIN');

    const ownedSpaceResult = await client.query(
      `
        SELECT id
        FROM financial_spaces
        WHERE id = $1 AND user_id = $2
        LIMIT 1;
      `,
      [targetSpaceId, userId]
    );

    if (ownedSpaceResult.rows.length === 0) {
      throw new AppError(404, 'Financial space not found');
    }

    const defaultResult = await client.query(
      `
        SELECT id
        FROM financial_spaces
        WHERE user_id = $1 AND is_default = TRUE
        LIMIT 1;
      `,
      [userId]
    );

    if (defaultResult.rows.length === 0) {
      throw new AppError(500, 'Default General Finances space is unavailable');
    }

    const defaultSpaceId = defaultResult.rows[0].id;
    const spaceIds = [...new Set([targetSpaceId, defaultSpaceId])].sort();
    const lockedResult = await client.query(
      `
        SELECT
          id,
          user_id,
          name,
          description,
          space_type,
          is_default,
          currency_code,
          status,
          deleted_at,
          created_at,
          updated_at
        FROM financial_spaces
        WHERE id = ANY($1::uuid[]) AND user_id = $2
        ORDER BY id ASC
        FOR UPDATE;
      `,
      [spaceIds, userId]
    );

    const space = lockedResult.rows.find((row) => row.id === targetSpaceId);
    if (!space) {
      throw new AppError(404, 'Financial space not found');
    }

    if (space.is_default) {
      throw new AppError(
        400,
        'The default General Finances space cannot be deleted'
      );
    }

    if (space.deleted_at) {
      throw new AppError(409, 'Financial space has already been deleted');
    }

    const defaultSpace = lockedResult.rows.find(
      (row) => row.id === defaultSpaceId
    );
    if (!defaultSpace || defaultSpace.deleted_at || defaultSpace.status !== 'active') {
      throw new AppError(500, 'Default General Finances space is unavailable');
    }

    const balanceResult = await client.query(
      `
        SELECT
          balance,
          balance < 0 AS is_negative,
          balance > 0 AS is_positive
        FROM (
          SELECT
            COALESCE(SUM(CASE WHEN to_space_id = $1 THEN amount ELSE 0 END), 0)
            - COALESCE(SUM(CASE WHEN from_space_id = $1 THEN amount ELSE 0 END), 0)
              AS balance
          FROM transactions
          WHERE user_id = $2
            AND (from_space_id = $1 OR to_space_id = $1)
        ) AS space_balance;
      `,
      [targetSpaceId, userId]
    );

    const { balance, is_negative: isNegative, is_positive: isPositive } =
      balanceResult.rows[0];

    if (isNegative) {
      throw new AppError(
        409,
        'This financial space has a negative balance and cannot be deleted. Resolve the deficit first.'
      );
    }

    const transfers = [];
    if (isPositive) {
      if (space.currency_code !== defaultSpace.currency_code) {
        throw new AppError(
          409,
          'Financial spaces with different currencies cannot be automatically transferred'
        );
      }

      const description = `Automatic balance transfer generated by deleting financial space: ${space.name}`;
      const transferResult = await client.query(
        `
          WITH transfer_amount AS (
            SELECT
              $4::NUMERIC AS amount,
              CEIL($4::NUMERIC / ${MAX_TRANSACTION_AMOUNT}::NUMERIC)::INTEGER
                AS part_count
          ),
          transfer_parts AS (
            SELECT
              parts.part_number,
              transfer_amount.part_count,
              LEAST(
                ${MAX_TRANSACTION_AMOUNT}::NUMERIC,
                transfer_amount.amount
                  - ((parts.part_number - 1)::NUMERIC * ${MAX_TRANSACTION_AMOUNT}::NUMERIC)
              ) AS amount
            FROM transfer_amount
            CROSS JOIN LATERAL generate_series(
              1,
              transfer_amount.part_count
            ) AS parts(part_number)
          )
          INSERT INTO transactions (
            user_id,
            type,
            from_space_id,
            to_space_id,
            category_id,
            amount,
            description,
            transaction_date
          )
          SELECT
            $1,
            'transfer',
            $2,
            $3,
            NULL,
            transfer_parts.amount,
            CASE
              WHEN transfer_parts.part_count = 1 THEN $5::TEXT
              ELSE FORMAT(
                '%s (part %s of %s)',
                $5::TEXT,
                transfer_parts.part_number,
                transfer_parts.part_count
              )
            END,
            (NOW() AT TIME ZONE 'Asia/Colombo')::DATE
          FROM transfer_parts
          ORDER BY transfer_parts.part_number
          RETURNING
            id,
            user_id,
            type,
            from_space_id,
            to_space_id,
            category_id,
            amount,
            description,
            transaction_date,
            created_at,
            updated_at;
        `,
        [userId, targetSpaceId, defaultSpaceId, balance, description]
      );
      transfers.push(...transferResult.rows);
    }

    const deletedResult = await client.query(
      `
        UPDATE financial_spaces
        SET deleted_at = NOW()
        WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL
        RETURNING
          id,
          user_id,
          name,
          description,
          space_type,
          is_default,
          currency_code,
          status,
          deleted_at,
          created_at,
          updated_at;
      `,
      [targetSpaceId, userId]
    );

    if (deletedResult.rows.length === 0) {
      throw new AppError(409, 'Financial space has already been deleted');
    }

    await client.query('COMMIT');
    return {
      space: { ...deletedResult.rows[0], balance: '0.00' },
      transfers,
    };
  } catch (error) {
    await safeRollback(client);
    handleSpaceDbError(error);
  } finally {
    client.release();
  }
}
