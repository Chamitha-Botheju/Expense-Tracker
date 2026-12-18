import { createTestDatabasePool } from '../../src/config/testDatabase.js';

export async function connectToGuardedTestDatabase() {
  const pool = createTestDatabasePool();
  try {
    const result = await pool.query('SELECT current_database() AS database_name');
    if (result.rows[0]?.database_name !== 'spendwise_test') {
      throw new Error('Connected database did not match the guarded test database');
    }
    return pool;
  } catch (error) {
    await pool.end();
    throw error;
  }
}

export async function cleanupCreatedTestUsers(pool, users) {
  const emails = [...new Set(users.map((user) => user.email).filter(Boolean))];
  if (emails.length === 0) return;

  await pool.query('DELETE FROM "user" WHERE email = ANY($1::text[])', [emails]);
}
