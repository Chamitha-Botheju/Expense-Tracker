import pool from '../config/db.js';
import AppError from '../utils/AppError.js';

const REPORTING_TIMEZONE = 'Asia/Colombo';

async function resolveDashboardScope(userId, spaceId) {
  if (!spaceId) {
    return null;
  }

  const result = await pool.query(
    `
      SELECT
        id,
        name,
        space_type,
        is_default,
        status,
        currency_code
      FROM financial_spaces
      WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL
      LIMIT 1;
    `,
    [spaceId, userId]
  );

  if (result.rows.length === 0) {
    throw new AppError(404, 'Financial space not found');
  }

  return result.rows[0];
}

export async function getDashboardSummary(userId, { space_id } = {}) {
  const spaceId = space_id ?? null;
  const selectedSpace = await resolveDashboardScope(userId, spaceId);

  const totalsPromise = pool.query(
    `
      WITH bounds AS (
        SELECT
          DATE_TRUNC('month', (NOW() AT TIME ZONE 'Asia/Colombo')::date)::date AS month_start,
          (DATE_TRUNC('month', (NOW() AT TIME ZONE 'Asia/Colombo')::date) + INTERVAL '1 month')::date AS next_month_start,
          ((DATE_TRUNC('month', (NOW() AT TIME ZONE 'Asia/Colombo')::date) + INTERVAL '1 month')::date - 1)::date AS month_end
      ),
      agg AS (
        SELECT
          CASE
            WHEN $2::uuid IS NULL THEN
              COALESCE(SUM(
                CASE
                  WHEN t.type IN ('income', 'opening_balance') THEN t.amount
                  WHEN t.type = 'expense' THEN -t.amount
                  ELSE 0
                END
              ), 0)
            ELSE
              COALESCE(SUM(CASE WHEN t.to_space_id = $2::uuid THEN t.amount ELSE 0 END), 0)
              - COALESCE(SUM(CASE WHEN t.from_space_id = $2::uuid THEN t.amount ELSE 0 END), 0)
          END AS total_balance,
          COALESCE(SUM(t.amount) FILTER (
            WHERE t.type = 'income'
              AND ($2::uuid IS NULL OR t.to_space_id = $2::uuid)
              AND t.transaction_date >= b.month_start
              AND t.transaction_date < b.next_month_start
          ), 0) AS monthly_income,
          COALESCE(SUM(t.amount) FILTER (
            WHERE t.type = 'expense'
              AND ($2::uuid IS NULL OR t.from_space_id = $2::uuid)
              AND t.transaction_date >= b.month_start
              AND t.transaction_date < b.next_month_start
          ), 0) AS monthly_expenses
        FROM bounds b
        LEFT JOIN transactions t ON t.user_id = $1
      )
      SELECT
        TO_CHAR(b.month_start, 'YYYY-MM-DD') AS month_start,
        TO_CHAR(b.month_end, 'YYYY-MM-DD') AS month_end,
        a.total_balance::NUMERIC(14, 2) AS total_balance,
        a.monthly_income::NUMERIC(14, 2) AS monthly_income,
        a.monthly_expenses::NUMERIC(14, 2) AS monthly_expenses,
        (a.monthly_income - a.monthly_expenses)::NUMERIC(14, 2) AS net_cash_flow
      FROM bounds b, agg a;
    `,
    [userId, spaceId]
  );

  const spacesPromise = pool.query(
    `
      SELECT
        fs.id,
        fs.name,
        fs.space_type,
        fs.is_default,
        fs.status,
        fs.currency_code,
        (
          COALESCE(SUM(CASE WHEN t.to_space_id = fs.id THEN t.amount ELSE 0 END), 0)
          - COALESCE(SUM(CASE WHEN t.from_space_id = fs.id THEN t.amount ELSE 0 END), 0)
        )::NUMERIC(14, 2) AS balance
      FROM financial_spaces fs
      LEFT JOIN transactions t
        ON (t.to_space_id = fs.id OR t.from_space_id = fs.id)
        AND t.user_id = fs.user_id
      WHERE fs.user_id = $1
        AND fs.deleted_at IS NULL
        AND ($2::uuid IS NULL OR fs.id = $2::uuid)
      GROUP BY fs.id
      ORDER BY fs.is_default DESC, fs.status ASC, LOWER(fs.name) ASC;
    `,
    [userId, spaceId]
  );

  const categoryBreakdownPromise = pool.query(
    `
      WITH bounds AS (
        SELECT
          DATE_TRUNC('month', (NOW() AT TIME ZONE 'Asia/Colombo')::date)::date AS month_start,
          (DATE_TRUNC('month', (NOW() AT TIME ZONE 'Asia/Colombo')::date) + INTERVAL '1 month')::date AS next_month_start
      )
      SELECT
        c.id AS category_id,
        c.name AS category_name,
        SUM(t.amount)::NUMERIC(14, 2) AS total_amount
      FROM transactions t
      JOIN bounds b
        ON t.transaction_date >= b.month_start
        AND t.transaction_date < b.next_month_start
      JOIN categories c
        ON c.id = t.category_id
        AND c.user_id = t.user_id
      WHERE t.user_id = $1
        AND t.type = 'expense'
        AND ($2::uuid IS NULL OR t.from_space_id = $2::uuid)
      GROUP BY c.id, c.name
      ORDER BY total_amount DESC, LOWER(c.name) ASC;
    `,
    [userId, spaceId]
  );

  const recentTransactionsPromise = pool.query(
    `
      SELECT
        t.id,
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
        t.created_at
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
      WHERE t.user_id = $1
        AND ($2::uuid IS NULL OR t.from_space_id = $2::uuid OR t.to_space_id = $2::uuid)
      ORDER BY t.transaction_date DESC, t.created_at DESC, t.id DESC
      LIMIT 10;
    `,
    [userId, spaceId]
  );

  const [totalsResult, spacesResult, categoryResult, recentResult] =
    await Promise.all([
      totalsPromise,
      spacesPromise,
      categoryBreakdownPromise,
      recentTransactionsPromise,
    ]);

  const totalsRow = totalsResult.rows[0];

  return {
    scope: {
      mode: selectedSpace ? 'space' : 'combined',
      space: selectedSpace,
      currency_code: selectedSpace?.currency_code ?? 'LKR',
      month_start: totalsRow.month_start,
      month_end: totalsRow.month_end,
      timezone: REPORTING_TIMEZONE,
    },
    totals: {
      total_balance: totalsRow.total_balance,
      monthly_income: totalsRow.monthly_income,
      monthly_expenses: totalsRow.monthly_expenses,
      net_cash_flow: totalsRow.net_cash_flow,
    },
    spaces: spacesResult.rows,
    expense_by_category: categoryResult.rows,
    recent_transactions: recentResult.rows,
  };
}

export async function getDashboardTrends(
  userId,
  { space_id, period = 6 } = {}
) {
  const spaceId = space_id ?? null;
  const selectedSpace = await resolveDashboardScope(userId, spaceId);

  const result = await pool.query(
    `
      WITH bounds AS (
        SELECT
          DATE_TRUNC('month', (NOW() AT TIME ZONE 'Asia/Colombo')::date)::date AS end_month,
          (DATE_TRUNC('month', (NOW() AT TIME ZONE 'Asia/Colombo')::date) - (($3::integer - 1) * INTERVAL '1 month'))::date AS start_month,
          (DATE_TRUNC('month', (NOW() AT TIME ZONE 'Asia/Colombo')::date) + INTERVAL '1 month')::date AS next_month_start
      ),
      months AS (
        SELECT gs::date AS month_start
        FROM bounds b,
        LATERAL generate_series(b.start_month, b.end_month, INTERVAL '1 month') AS gs
      ),
      monthly_agg AS (
        SELECT
          DATE_TRUNC('month', t.transaction_date)::date AS month_start,
          COALESCE(SUM(t.amount) FILTER (
            WHERE t.type = 'income'
              AND ($2::uuid IS NULL OR t.to_space_id = $2::uuid)
          ), 0) AS income,
          COALESCE(SUM(t.amount) FILTER (
            WHERE t.type = 'expense'
              AND ($2::uuid IS NULL OR t.from_space_id = $2::uuid)
          ), 0) AS expenses
        FROM transactions t
        CROSS JOIN bounds b
        WHERE t.user_id = $1
          AND t.type IN ('income', 'expense')
          AND t.transaction_date >= b.start_month
          AND t.transaction_date < b.next_month_start
        GROUP BY DATE_TRUNC('month', t.transaction_date)::date
      )
      SELECT
        TO_CHAR(m.month_start, 'YYYY-MM') AS month,
        TO_CHAR(m.month_start, 'YYYY-MM-DD') AS month_start,
        COALESCE(a.income, 0)::NUMERIC(14, 2) AS income,
        COALESCE(a.expenses, 0)::NUMERIC(14, 2) AS expenses,
        (COALESCE(a.income, 0) - COALESCE(a.expenses, 0))::NUMERIC(14, 2) AS net_cash_flow
      FROM months m
      LEFT JOIN monthly_agg a ON a.month_start = m.month_start
      ORDER BY m.month_start ASC;
    `,
    [userId, spaceId, period]
  );

  const trends = result.rows;

  return {
    scope: {
      mode: selectedSpace ? 'space' : 'combined',
      space: selectedSpace,
      currency_code: selectedSpace?.currency_code ?? 'LKR',
      period_months: period,
      start_month: trends[0]?.month_start ?? null,
      end_month: trends[trends.length - 1]?.month_start ?? null,
      timezone: REPORTING_TIMEZONE,
    },
    trends,
  };
}
