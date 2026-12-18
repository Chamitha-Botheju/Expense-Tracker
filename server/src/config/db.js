import 'dotenv/config';
import { Pool } from 'pg';
import { databaseConnectionOptions } from './databaseUrl.js';

export { isLocalDatabaseUrl } from './databaseUrl.js';

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error('DATABASE_URL environment variable is not set');
}

const pool = new Pool({
  ...databaseConnectionOptions(connectionString, {
    production: process.env.NODE_ENV === 'production',
  }),
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 15000,
});

// Prevent unhandled 'error' events from crashing the process when Neon suspends idle connections
pool.on('error', () => {
  console.error('Unexpected PostgreSQL pool error');
});

export async function testDatabaseConnection() {
  const result = await pool.query(
    'SELECT NOW() AS now, current_database() AS database'
  );
  return result.rows[0];
}

export default pool;
