import pool from '../config/db.js';
import AppError from '../utils/AppError.js';

const CATEGORY_COLUMNS = `
  id,
  user_id,
  name,
  type,
  created_at,
  updated_at
`;

const CATEGORY_UNIQUE_INDEX = 'uq_categories_user_type_name_lower';
const CATEGORY_FK_CONSTRAINTS = new Set([
  'fk_transactions_category',
  'fk_budgets_category',
]);

function handleCategoryDbError(error, contextMessage) {
  if (
    error.code === '23505' &&
    error.constraint === CATEGORY_UNIQUE_INDEX
  ) {
    throw new AppError(409, 'Category already exists for this type');
  }

  if (
    (error.code === '23503' || error.code === '23001') &&
    CATEGORY_FK_CONSTRAINTS.has(error.constraint)
  ) {
    throw new AppError(409, contextMessage);
  }

  throw error;
}

export async function createCategory(userId, { name, type }) {
  try {
    const result = await pool.query(
      `
        INSERT INTO categories (user_id, name, type)
        VALUES ($1, $2, $3)
        RETURNING ${CATEGORY_COLUMNS};
      `,
      [userId, name, type]
    );
    return result.rows[0];
  } catch (error) {
    handleCategoryDbError(error, 'Category conflict');
  }
}

export async function listCategories(userId, { type } = {}) {
  const params = [userId];
  let whereClause = 'WHERE user_id = $1';

  if (type !== undefined) {
    params.push(type);
    whereClause += ` AND type = $${params.length}`;
  }

  const result = await pool.query(
    `
      SELECT ${CATEGORY_COLUMNS}
      FROM categories
      ${whereClause}
      ORDER BY type ASC, LOWER(name) ASC;
    `,
    params
  );

  return result.rows;
}

export async function getCategoryById(userId, categoryId) {
  const result = await pool.query(
    `
      SELECT ${CATEGORY_COLUMNS}
      FROM categories
      WHERE id = $1 AND user_id = $2
      LIMIT 1;
    `,
    [categoryId, userId]
  );

  if (result.rows.length === 0) {
    throw new AppError(404, 'Category not found');
  }

  return result.rows[0];
}

export async function updateCategory(userId, categoryId, updates) {
  const setClauses = [];
  const values = [];

  if (updates.name !== undefined) {
    values.push(updates.name);
    setClauses.push(`name = $${values.length}`);
  }

  if (updates.type !== undefined) {
    values.push(updates.type);
    setClauses.push(`type = $${values.length}`);
  }

  if (setClauses.length === 0) {
    throw new AppError(400, 'At least one field (name or type) must be provided');
  }

  values.push(categoryId, userId);
  const idParam = values.length - 1;
  const userIdParam = values.length;

  try {
    const result = await pool.query(
      `
        UPDATE categories
        SET ${setClauses.join(', ')}
        WHERE id = $${idParam} AND user_id = $${userIdParam}
        RETURNING ${CATEGORY_COLUMNS};
      `,
      values
    );

    if (result.rows.length === 0) {
      throw new AppError(404, 'Category not found');
    }

    return result.rows[0];
  } catch (error) {
    handleCategoryDbError(
      error,
      'Cannot change category type because it is referenced by existing transactions or budgets'
    );
  }
}

export async function deleteCategory(userId, categoryId) {
  try {
    const result = await pool.query(
      `
        DELETE FROM categories
        WHERE id = $1 AND user_id = $2
        RETURNING ${CATEGORY_COLUMNS};
      `,
      [categoryId, userId]
    );

    if (result.rows.length === 0) {
      throw new AppError(404, 'Category not found');
    }

    return result.rows[0];
  } catch (error) {
    handleCategoryDbError(
      error,
      'Cannot delete category because it is referenced by existing transactions or budgets'
    );
  }
}
