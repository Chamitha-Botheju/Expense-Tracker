const INVALID_URL = 'DATABASE_URL must be a valid PostgreSQL connection URL';
const INVALID_OPTIONS = 'DATABASE_URL contains unsupported connection options';
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

function parseDatabaseUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(INVALID_URL);
  }
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !url.hostname ||
    url.hostname.includes('%')
  ) {
    throw new Error(INVALID_URL);
  }
  return url;
}

export function isLocalDatabaseUrl(value) {
  const url = parseDatabaseUrl(value);
  const hostname = url.hostname.toLowerCase().replace(/^\[/, '').replace(/\]$/, '');
  return LOCAL_HOSTS.has(hostname);
}

export function databaseConnectionOptions(value, { production = false } = {}) {
  const url = parseDatabaseUrl(value);
  const local = isLocalDatabaseUrl(value);
  let localTls = false;

  // pg lets connection-string options override the pool's ssl and host settings.
  // Remove supported modes and set TLS explicitly after parsing instead.
  for (const [key, option] of [...url.searchParams]) {
    const name = key.toLowerCase();
    if (name === 'sslmode') {
      if (option === 'require' || option === 'verify-full') {
        localTls = true;
      } else if (!(option === 'disable' && local && !production)) {
        throw new Error(INVALID_OPTIONS);
      }
      url.searchParams.delete(key);
    } else if (name === 'host' || name.startsWith('ssl') || name === 'uselibpqcompat') {
      throw new Error(INVALID_OPTIONS);
    }
  }

  return {
    connectionString: url.toString(),
    ssl: local && !production && !localTls ? false : { rejectUnauthorized: true },
  };
}
