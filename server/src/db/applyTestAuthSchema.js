import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTestDatabasePool } from '../config/testDatabase.js';

const serverDirectory = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
);
const schemaFile = path.join(
  serverDirectory,
  'test',
  'database',
  'better-auth-schema.sql'
);

let pool;

try {
  const sql = await fs.readFile(schemaFile, 'utf8');
  if (!sql.trim()) {
    throw new Error('Generated Better Auth test schema is empty');
  }
  if (/\b(?:DROP\s+(?:DATABASE|TABLE)|TRUNCATE)\b/i.test(sql)) {
    throw new Error('Generated test schema contains a prohibited destructive statement');
  }

  pool = createTestDatabasePool();
  const identity = await pool.query('SELECT current_database() AS database_name');
  if (identity.rows[0]?.database_name !== 'spendwise_test') {
    throw new Error('Connected database did not match the guarded test database');
  }

  await pool.query('BEGIN');
  try {
    await pool.query(sql);
    await pool.query('COMMIT');
  } catch (error) {
    await pool.query('ROLLBACK');
    throw error;
  }

  console.log('Better Auth schema applied to the guarded disposable test database.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await pool?.end();
}
