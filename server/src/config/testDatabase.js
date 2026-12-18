import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Pool } from 'pg';

const EXPECTED_TEST_DATABASE = 'spendwise_test';
const LOCAL_DATABASE_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

function invalidTestDatabaseUrl() {
  return new Error(
    'TEST_DATABASE_URL must target the local spendwise_test PostgreSQL database'
  );
}

export function validateTestDatabaseUrl(value) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error('TEST_DATABASE_URL is required; no database connection was made');
  }

  let databaseUrl;
  try {
    databaseUrl = new URL(value.trim());
  } catch {
    throw invalidTestDatabaseUrl();
  }

  if (!['postgres:', 'postgresql:'].includes(databaseUrl.protocol)) {
    throw invalidTestDatabaseUrl();
  }

  const hostname = databaseUrl.hostname
    .toLowerCase()
    .replace(/^\[/, '')
    .replace(/\]$/, '');

  // node-postgres allows a `host` query parameter to override the URL hostname.
  if (
    !LOCAL_DATABASE_HOSTS.has(hostname) ||
    databaseUrl.searchParams.has('host')
  ) {
    throw invalidTestDatabaseUrl();
  }

  let databaseName;
  try {
    databaseName = decodeURIComponent(databaseUrl.pathname.slice(1));
  } catch {
    throw invalidTestDatabaseUrl();
  }

  if (
    databaseName !== EXPECTED_TEST_DATABASE ||
    databaseUrl.pathname !== `/${EXPECTED_TEST_DATABASE}`
  ) {
    throw invalidTestDatabaseUrl();
  }

  return value.trim();
}

export function getTestDatabaseUrl(env = process.env) {
  // Deliberately never read DATABASE_URL as a fallback.
  return validateTestDatabaseUrl(env.TEST_DATABASE_URL);
}

export function configureTestDatabaseEnvironment(env = process.env) {
  const testDatabaseUrl = getTestDatabaseUrl(env);
  env.DATABASE_URL = testDatabaseUrl;
  // db.js imports dotenv/config. Point it at a unique nonexistent file so the
  // test migration process never reads the server's normal .env file.
  env.DOTENV_CONFIG_PATH = join(
    tmpdir(),
    `spendwise-test-no-dotenv-${randomUUID()}.env`
  );
}

export function createTestDatabasePool(env = process.env) {
  return new Pool({
    connectionString: getTestDatabaseUrl(env),
    ssl: false,
    max: 2,
    idleTimeoutMillis: 1000,
    connectionTimeoutMillis: 3000,
  });
}
