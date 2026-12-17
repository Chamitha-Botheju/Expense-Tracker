import pool from '../config/db.js';
import AppError from '../utils/AppError.js';

const OPENING_BALANCE_UNIQUE_INDEX =
  'uq_transactions_one_opening_balance_per_space';

const SORT_COLUMN_MAP = {
  transaction_date: 't.transaction_date',
  created_at: 't.created_at',
  amount: 't.amount',
};

const SORT_ORDER_MAP = {
  asc: 'ASC',
  desc: 'DESC',
};

const TRANSACTION_SELECT_COLUMNS = `
  t.id,
  t.user_id,
  t.type,
  t.from_space_id,
  fs_from.name AS from_space_name,
  fs_from.deleted_at AS from_space_deleted_at,
  t.to_space_id,
  fs_to.name AS to_space_name,
  fs_to.deleted_at AS to_space_deleted_at,
  t.category_id,
  c.name AS category_name,
  t.amount,
  t.description,
  t.transaction_date,
  t.created_at,
  t.updated_at
`;

function handleTransactionDbError(error) {
  if (
    error.code === '23505' &&
    error.constraint === OPENING_BALANCE_UNIQUE_INDEX
  ) {
    throw new AppError(
      409,
      'This financial space already has an opening balance'
    );
  }
  throw error;
}

async function safeRollback(client) {
  try {
    await client.query('ROLLBACK');
  } catch {
    // Ignore rollback failures if the connection was already lost
  }
}

/**
 * Locks all involved financial spaces in deterministic ascending UUID order
 * using the provided checked-out client, ensuring ownership and active status.
 */
async function lockAndVerifyActiveSpaces(client, userId, spaceIds) {
  const uniqueSortedIds = [...new Set(spaceIds.filter(Boolean))].sort();
  if (uniqueSortedIds.length === 0) {
    return;
  }

  const result = await client.query(
    `
      SELECT id, status
      FROM financial_spaces
      WHERE id = ANY($1::uuid[]) AND user_id = $2 AND deleted_at IS NULL
      ORDER BY id ASC
      FOR UPDATE;
    `,
    [uniqueSortedIds, userId]
  );

  if (result.rows.length !== uniqueSortedIds.length) {
    throw new AppError(404, 'Financial space not found');
  }

  const archived = result.rows.find((row) => row.status === 'archived');
  if (archived) {
    throw new AppError(
      400,
      'Archived spaces cannot participate in transaction changes. Restore the space first.'
    );
  }
}

async function verifyCategory(client, userId, categoryId, expectedType) {
  const result = await client.query(
    `
      SELECT id, type
      FROM categories
      WHERE id = $1 AND user_id = $2
      LIMIT 1;
    `,
    [categoryId, userId]
  );

  if (result.rows.length === 0) {
    throw new AppError(404, 'Category not found');
  }

  if (result.rows[0].type !== expectedType) {
    throw new AppError(400, `Category type must be ${expectedType}`);
  }
}

function assertMergedTransactionRules(type, merged) {
  if (type === 'income') {
    if (merged.from_space_id !== null) {
      throw new AppError(400, 'Income transactions cannot have from_space_id');
    }
    if (!merged.to_space_id) {
      throw new AppError(400, 'Income transactions require to_space_id');
    }
    if (!merged.category_id) {
      throw new AppError(400, 'Income transactions require category_id');
    }
    return;
  }

  if (type === 'expense') {
    if (!merged.from_space_id) {
      throw new AppError(400, 'Expense transactions require from_space_id');
    }
    if (merged.to_space_id !== null) {
      throw new AppError(400, 'Expense transactions cannot have to_space_id');
    }
    if (!merged.category_id) {
      throw new AppError(400, 'Expense transactions require category_id');
    }
    return;
  }

  if (type === 'transfer') {
    if (!merged.from_space_id || !merged.to_space_id) {
      throw new AppError(
        400,
        'Transfer transactions require both from_space_id and to_space_id'
      );
    }
    if (merged.from_space_id === merged.to_space_id) {
      throw new AppError(
        400,
        'Source and destination spaces must be different'
      );
    }
    if (merged.category_id !== null) {
      throw new AppError(
        400,
        'Transfer transactions must not have a category'
      );
    }
    return;
  }

  if (type === 'opening_balance') {
    if (merged.from_space_id !== null) {
      throw new AppError(
        400,
        'Opening balance transactions cannot have from_space_id'
      );
    }
    if (!merged.to_space_id) {
      throw new AppError(
        400,
        'Opening balance transactions require to_space_id'
      );
    }
    if (merged.category_id !== null) {
      throw new AppError(
        400,
        'Opening balance transactions must not have a category'
      );
    }
  }
}

async function fetchTransactionByIdWithClient(client, userId, transactionId) {
  const result = await client.query(
    `
      SELECT ${TRANSACTION_SELECT_COLUMNS}
      FROM transactions t
      LEFT JOIN financial_spaces fs_from
        ON fs_from.id = t.from_space_id
        AND fs_from.user_id = t.user_id
      LEFT JOIN financial_spaces fs_to
        ON fs_to.id = t.to_space_id
        AND fs_to.user_id = t.user_id
      LEFT JOIN categories c
        ON c.id = t.category_id
        AND c.user_id = t.user_id
      WHERE t.id = $1 AND t.user_id = $2
      LIMIT 1;
    `,
    [transactionId, userId]
  );

  return result.rows[0] || null;
}

export async function createTransaction(userId, input) {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const spaceIds = [input.from_space_id, input.to_space_id];
    await lockAndVerifyActiveSpaces(client, userId, spaceIds);

    if (input.type === 'income' || input.type === 'expense') {
      await verifyCategory(client, userId, input.category_id, input.type);
    }

    const insertResult = await client.query(
      `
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
        VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8::date, CURRENT_DATE))
        RETURNING id;
      `,
      [
        userId,
        input.type,
        input.from_space_id ?? null,
        input.to_space_id ?? null,
        input.category_id ?? null,
        input.amount,
        input.description ?? '',
        input.transaction_date ?? null,
      ]
    );

    const created = await fetchTransactionByIdWithClient(
      client,
      userId,
      insertResult.rows[0].id
    );

    await client.query('COMMIT');
    return created;
  } catch (error) {
    await safeRollback(client);
    handleTransactionDbError(error);
  } finally {
    client.release();
  }
}

export async function listTransactions(userId, filters) {
  const params = [userId];
  const conditions = ['t.user_id = $1'];

  if (filters.type !== undefined) {
    params.push(filters.type);
    conditions.push(`t.type = $${params.length}`);
  }

  if (filters.space_id !== undefined) {
    params.push(filters.space_id);
    conditions.push(
      `(t.from_space_id = $${params.length} OR t.to_space_id = $${params.length})`
    );
  }

  if (filters.category_id !== undefined) {
    params.push(filters.category_id);
    conditions.push(`t.category_id = $${params.length}`);
  }

  if (filters.start_date !== undefined) {
    params.push(filters.start_date);
    conditions.push(`t.transaction_date >= $${params.length}::date`);
  }

  if (filters.end_date !== undefined) {
    params.push(filters.end_date);
    conditions.push(`t.transaction_date <= $${params.length}::date`);
  }

  const whereClause = `WHERE ${conditions.join(' AND ')}`;
  const sortColumn =
    SORT_COLUMN_MAP[filters.sort_by] || 't.transaction_date';
  const sortOrder = SORT_ORDER_MAP[filters.sort_order] || 'DESC';
  const offset = (filters.page - 1) * filters.limit;

  const countResult = await pool.query(
    `
      SELECT COUNT(*)::INTEGER AS total
      FROM transactions t
      ${whereClause};
    `,
    params
  );

  const total = countResult.rows[0].total;
  const listParams = [...params, filters.limit, offset];

  const rowsResult = await pool.query(
    `
      SELECT ${TRANSACTION_SELECT_COLUMNS}
      FROM transactions t
      LEFT JOIN financial_spaces fs_from
        ON fs_from.id = t.from_space_id
        AND fs_from.user_id = t.user_id
      LEFT JOIN financial_spaces fs_to
        ON fs_to.id = t.to_space_id
        AND fs_to.user_id = t.user_id
      LEFT JOIN categories c
        ON c.id = t.category_id
        AND c.user_id = t.user_id
      ${whereClause}
      ORDER BY ${sortColumn} ${sortOrder}, t.created_at DESC, t.id DESC
      LIMIT $${listParams.length - 1} OFFSET $${listParams.length};
    `,
    listParams
  );

  return {
    transactions: rowsResult.rows,
    pagination: {
      page: filters.page,
      limit: filters.limit,
      total,
      totalPages: Math.ceil(total / filters.limit),
    },
  };
}

export async function getTransactionById(userId, transactionId) {
  const transaction = await fetchTransactionByIdWithClient(
    pool,
    userId,
    transactionId
  );

  if (!transaction) {
    throw new AppError(404, 'Transaction not found');
  }

  return transaction;
}

export async function updateTransaction(userId, transactionId, updates) {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Lock the transaction row first before locking spaces
    const existingResult = await client.query(
      `
        SELECT *
        FROM transactions
        WHERE id = $1 AND user_id = $2
        FOR UPDATE;
      `,
      [transactionId, userId]
    );

    if (existingResult.rows.length === 0) {
      throw new AppError(404, 'Transaction not found');
    }

    const existing = existingResult.rows[0];

    if (updates.type !== undefined && updates.type !== existing.type) {
      throw new AppError(
        400,
        'Transaction type cannot be changed. Delete and recreate the transaction instead.'
      );
    }

    const merged = {
      from_space_id:
        updates.from_space_id !== undefined
          ? updates.from_space_id
          : existing.from_space_id,
      to_space_id:
        updates.to_space_id !== undefined
          ? updates.to_space_id
          : existing.to_space_id,
      category_id:
        updates.category_id !== undefined
          ? updates.category_id
          : existing.category_id,
    };

    assertMergedTransactionRules(existing.type, merged);

    // Lock all involved spaces (both existing and updated) in deterministic order
    await lockAndVerifyActiveSpaces(client, userId, [
      existing.from_space_id,
      existing.to_space_id,
      merged.from_space_id,
      merged.to_space_id,
    ]);

    if (existing.type === 'income' || existing.type === 'expense') {
      await verifyCategory(client, userId, merged.category_id, existing.type);
    }

    const setClauses = [];
    const values = [];

    if (updates.from_space_id !== undefined) {
      values.push(updates.from_space_id);
      setClauses.push(`from_space_id = $${values.length}`);
    }

    if (updates.to_space_id !== undefined) {
      values.push(updates.to_space_id);
      setClauses.push(`to_space_id = $${values.length}`);
    }

    if (updates.category_id !== undefined) {
      values.push(updates.category_id);
      setClauses.push(`category_id = $${values.length}`);
    }

    if (updates.amount !== undefined) {
      values.push(updates.amount);
      setClauses.push(`amount = $${values.length}`);
    }

    if (updates.description !== undefined) {
      values.push(updates.description);
      setClauses.push(`description = $${values.length}`);
    }

    if (updates.transaction_date !== undefined) {
      values.push(updates.transaction_date);
      setClauses.push(`transaction_date = $${values.length}::date`);
    }

    if (setClauses.length > 0) {
      values.push(transactionId, userId);
      const idParam = values.length - 1;
      const userIdParam = values.length;

      await client.query(
        `
          UPDATE transactions
          SET ${setClauses.join(', ')}
          WHERE id = $${idParam} AND user_id = $${userIdParam};
        `,
        values
      );
    }

    const updated = await fetchTransactionByIdWithClient(
      client,
      userId,
      transactionId
    );

    await client.query('COMMIT');
    return updated;
  } catch (error) {
    await safeRollback(client);
    handleTransactionDbError(error);
  } finally {
    client.release();
  }
}

export async function deleteTransaction(userId, transactionId) {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Lock the transaction row first before locking spaces
    const existingResult = await client.query(
      `
        SELECT *
        FROM transactions
        WHERE id = $1 AND user_id = $2
        FOR UPDATE;
      `,
      [transactionId, userId]
    );

    if (existingResult.rows.length === 0) {
      throw new AppError(404, 'Transaction not found');
    }

    const existing = existingResult.rows[0];

    // Lock involved spaces in deterministic order and ensure none are archived
    await lockAndVerifyActiveSpaces(client, userId, [
      existing.from_space_id,
      existing.to_space_id,
    ]);

    const enrichedRecord = await fetchTransactionByIdWithClient(
      client,
      userId,
      transactionId
    );

    const deleteResult = await client.query(
      `
        DELETE FROM transactions
        WHERE id = $1 AND user_id = $2
        RETURNING id;
      `,
      [transactionId, userId]
    );

    if (deleteResult.rows.length === 0) {
      throw new AppError(404, 'Transaction not found');
    }

    await client.query('COMMIT');
    return enrichedRecord;
  } catch (error) {
    await safeRollback(client);
    throw error;
  } finally {
    client.release();
  }
}
