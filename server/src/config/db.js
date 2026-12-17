import 'dotenv/config';
import { Pool } from 'pg';

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error('DATABASE_URL environment variable is not set');
}

const VALID_DATABASE_URL_ERROR =
  'DATABASE_URL must be a valid PostgreSQL connection URL';

export function isLocalDatabaseUrl(value) {
  let databaseUrl;

  try {
    databaseUrl = new URL(value);
  } catch {
    throw new Error(VALID_DATABASE_URL_ERROR);
  }

  if (
    !['postgres:', 'postgresql:'].includes(databaseUrl.protocol) ||
    !databaseUrl.hostname
  ) {
    throw new Error(VALID_DATABASE_URL_ERROR);
  }

  const hostname = databaseUrl.hostname
    .toLowerCase()
    .replace(/^\[/, '')
    .replace(/\]$/, '');

  return ['localhost', '127.0.0.1', '::1'].includes(hostname);
}

const isLocalhost = isLocalDatabaseUrl(connectionString);

const pool = new Pool({
  connectionString,
  ssl: isLocalhost ? false : { rejectUnauthorized: true },
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 15000,
});

// Prevent unhandled 'error' events from crashing the process when Neon suspends idle connections
pool.on('error', (err) => {
  console.error('Unexpected PostgreSQL pool error:', err.message);
});

export async function testDatabaseConnection() {
  const result = await pool.query(
    'SELECT NOW() AS now, current_database() AS database'
  );
  return result.rows[0];
}

export default pool;
