import { createTestDatabasePool } from '../config/testDatabase.js';

const expectedTables = [
  'user',
  'session',
  'account',
  'verification',
  'financial_spaces',
  'categories',
  'transactions',
  'budgets',
  'schema_migrations',
];

let pool;

try {
  pool = createTestDatabasePool();
  const identity = await pool.query('SELECT current_database() AS database_name');
  if (identity.rows[0]?.database_name !== 'spendwise_test') {
    throw new Error('Connected database did not match the guarded test database');
  }

  const result = await pool.query(
    `
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_type = 'BASE TABLE'
        AND table_name = ANY($1::text[])
    `,
    [expectedTables]
  );
  const foundTables = new Set(result.rows.map((row) => row.table_name));
  const missingTables = expectedTables.filter((table) => !foundTables.has(table));

  if (missingTables.length > 0) {
    throw new Error(`Test database is missing expected tables: ${missingTables.join(', ')}`);
  }

  console.log(
    'Connected to the guarded disposable test database; Better Auth and SpendWise tables are present.'
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await pool?.end();
}
