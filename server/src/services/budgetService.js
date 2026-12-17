import pool from '../config/db.js';
import AppError from '../utils/AppError.js';

const BUDGET_UNIQUE_CONSTRAINT = 'uq_budgets_user_space_cat_month';

const BUDGET_SELECT_WITH_SPENDING = `
  b.id,
  b.user_id,
  b.space_id,
  fs.name AS space_name,
  fs.status AS space_status,
  fs.deleted_at AS space_deleted_at,
  b.category_id,
  c.name AS category_name,
  TO_CHAR(b.month_start, 'YYYY-MM') AS month,
  TO_CHAR(b.month_start, 'YYYY-MM-DD') AS month_start,
  b.amount,
  COALESCE(SUM(t.amount), 0)::NUMERIC(14, 2) AS spent,
  (b.amount - COALESCE(SUM(t.amount), 0))::NUMERIC(14, 2) AS remaining,
  ROUND((COALESCE(SUM(t.amount), 0) / b.amount) * 100, 2)::NUMERIC(10, 2) AS percentage_used,
  b.created_at,
  b.updated_at
`;

const BUDGET_SPENDING_JOINS = `
  FROM budgets b
  JOIN financial_spaces fs
    ON fs.id = b.space_id
    AND fs.user_id = b.user_id
  JOIN categories c
    ON c.id = b.category_id
    AND c.user_id = b.user_id
  LEFT JOIN transactions t
    ON t.user_id = b.user_id
    AND t.type = 'expense'
    AND t.from_space_id = b.space_id
    AND t.category_id = b.category_id
    AND t.transaction_date >= b.month_start
    AND t.transaction_date < (b.month_start + INTERVAL '1 month')::date
`;

function handleBudgetDbError(error) {
  if (
    error.code === '23505' &&
    error.constraint === BUDGET_UNIQUE_CONSTRAINT
  ) {
    throw new AppError(
      409,
      'A budget already exists for this space, category, and month'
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

function toMonthStart(month) {
  return `${month}-01`;
}

/**
 * Locks involved financial spaces in deterministic ascending UUID order
 * using the checked-out client, ensuring ownership and active status.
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
      'Budgets cannot be created or updated for archived spaces. Restore the space first.'
    );
  }
}

async function verifyExpenseCategory(client, userId, categoryId) {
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

  if (result.rows[0].type !== 'expense') {
    throw new AppError(400, 'Budgets can only use expense categories');
  }
}

async function fetchBudgetByIdWithClient(client, userId, budgetId) {
  const result = await client.query(
    `
      SELECT ${BUDGET_SELECT_WITH_SPENDING}
      ${BUDGET_SPENDING_JOINS}
      WHERE b.id = $1 AND b.user_id = $2
      GROUP BY b.id, fs.name, fs.status, fs.deleted_at, c.name
      LIMIT 1;
    `,
    [budgetId, userId]
  );

  return result.rows[0] || null;
}

export async function createBudget(
  userId,
  { space_id, category_id, month, amount }
) {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    await lockAndVerifyActiveSpaces(client, userId, [space_id]);
    await verifyExpenseCategory(client, userId, category_id);

    const monthStart = toMonthStart(month);

    const insertResult = await client.query(
      `
        INSERT INTO budgets (
          user_id,
          space_id,
          category_id,
          category_type,
          amount,
          month_start
        )
        VALUES ($1, $2, $3, 'expense', $4, $5::date)
        RETURNING id;
      `,
      [userId, space_id, category_id, amount, monthStart]
    );

    const created = await fetchBudgetByIdWithClient(
      client,
      userId,
      insertResult.rows[0].id
    );

    await client.query('COMMIT');
    return created;
  } catch (error) {
    await safeRollback(client);
    handleBudgetDbError(error);
  } finally {
    client.release();
  }
}

export async function listBudgets(userId, filters) {
  const params = [userId];
  const conditions = ['b.user_id = $1'];

  if (filters.space_id !== undefined) {
    params.push(filters.space_id);
    conditions.push(`b.space_id = $${params.length}`);
  }

  if (filters.category_id !== undefined) {
    params.push(filters.category_id);
    conditions.push(`b.category_id = $${params.length}`);
  }

  if (filters.month !== undefined) {
    params.push(toMonthStart(filters.month));
    conditions.push(`b.month_start = $${params.length}::date`);
  }

  const whereClause = `WHERE ${conditions.join(' AND ')}`;
  const offset = (filters.page - 1) * filters.limit;

  const countResult = await pool.query(
    `
      SELECT COUNT(*)::INTEGER AS total
      FROM budgets b
      ${whereClause};
    `,
    params
  );

  const total = countResult.rows[0].total;
  const listParams = [...params, filters.limit, offset];

  const rowsResult = await pool.query(
    `
      SELECT ${BUDGET_SELECT_WITH_SPENDING}
      ${BUDGET_SPENDING_JOINS}
      ${whereClause}
      GROUP BY b.id, fs.name, fs.status, fs.deleted_at, c.name
      ORDER BY b.month_start DESC, LOWER(fs.name) ASC, LOWER(c.name) ASC
      LIMIT $${listParams.length - 1} OFFSET $${listParams.length};
    `,
    listParams
  );

  return {
    budgets: rowsResult.rows,
    pagination: {
      page: filters.page,
      limit: filters.limit,
      total,
      totalPages: Math.ceil(total / filters.limit),
    },
  };
}

export async function getBudgetById(userId, budgetId) {
  const budget = await fetchBudgetByIdWithClient(pool, userId, budgetId);

  if (!budget) {
    throw new AppError(404, 'Budget not found');
  }

  return budget;
}

export async function updateBudget(userId, budgetId, updates) {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const existingResult = await client.query(
      `
        SELECT *
        FROM budgets
        WHERE id = $1 AND user_id = $2
        FOR UPDATE;
      `,
      [budgetId, userId]
    );

    if (existingResult.rows.length === 0) {
      throw new AppError(404, 'Budget not found');
    }

    const existing = existingResult.rows[0];
    const nextSpaceId = updates.space_id ?? existing.space_id;
    const nextCategoryId = updates.category_id ?? existing.category_id;

    // Lock both existing and target spaces in deterministic ascending order
    await lockAndVerifyActiveSpaces(client, userId, [
      existing.space_id,
      nextSpaceId,
    ]);

    await verifyExpenseCategory(client, userId, nextCategoryId);

    const setClauses = [];
    const values = [];

    if (updates.space_id !== undefined) {
      values.push(updates.space_id);
      setClauses.push(`space_id = $${values.length}`);
    }

    if (updates.category_id !== undefined) {
      values.push(updates.category_id);
      setClauses.push(`category_id = $${values.length}`);
    }

    if (updates.month !== undefined) {
      values.push(toMonthStart(updates.month));
      setClauses.push(`month_start = $${values.length}::date`);
    }

    if (updates.amount !== undefined) {
      values.push(updates.amount);
      setClauses.push(`amount = $${values.length}`);
    }

    if (setClauses.length > 0) {
      values.push(budgetId, userId);
      const idParam = values.length - 1;
      const userIdParam = values.length;

      await client.query(
        `
          UPDATE budgets
          SET ${setClauses.join(', ')}
          WHERE id = $${idParam} AND user_id = $${userIdParam};
        `,
        values
      );
    }

    const updated = await fetchBudgetByIdWithClient(client, userId, budgetId);

    await client.query('COMMIT');
    return updated;
  } catch (error) {
    await safeRollback(client);
    handleBudgetDbError(error);
  } finally {
    client.release();
  }
}

export async function deleteBudget(userId, budgetId) {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const existingResult = await client.query(
      `
        SELECT id
        FROM budgets
        WHERE id = $1 AND user_id = $2
        FOR UPDATE;
      `,
      [budgetId, userId]
    );

    if (existingResult.rows.length === 0) {
      throw new AppError(404, 'Budget not found');
    }

    const enrichedBudget = await fetchBudgetByIdWithClient(
      client,
      userId,
      budgetId
    );

    await client.query(
      `
        DELETE FROM budgets
        WHERE id = $1 AND user_id = $2;
      `,
      [budgetId, userId]
    );

    await client.query('COMMIT');
    return enrichedBudget;
  } catch (error) {
    await safeRollback(client);
    throw error;
  } finally {
    client.release();
  }
}
