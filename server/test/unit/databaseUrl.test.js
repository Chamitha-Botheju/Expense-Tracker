import { Client } from 'pg';
import { describe, expect, it } from 'vitest';
import {
  databaseConnectionOptions,
  isLocalDatabaseUrl,
} from '../../src/config/databaseUrl.js';

function effectiveSsl(url, production = false) {
  const options = databaseConnectionOptions(url, { production });
  // Constructing a client parses the settings without opening a connection.
  return new Client(options).connectionParameters.ssl;
}

describe('database TLS configuration', () => {
  it.each(['localhost', '127.0.0.1', '[::1]'])(
    'permits local development without TLS for %s',
    (host) => {
      const url = `postgresql://${host}/spendwise_test`;
      expect(isLocalDatabaseUrl(url)).toBe(true);
      expect(effectiveSsl(url)).toBe(false);
      expect(effectiveSsl(url, true)).toEqual({ rejectUnauthorized: true });
    }
  );

  it.each([
    'my-localhost.example.com',
    '127.0.0.1.example.com',
    'ep-example.neon.tech',
  ])('verifies certificates for remote host %s', (host) => {
    const url = `postgresql://${host}/spendwise?sslmode=require`;
    expect(isLocalDatabaseUrl(url)).toBe(false);
    expect(effectiveSsl(url)).toEqual({ rejectUnauthorized: true });
    expect(effectiveSsl(url, true)).toEqual({ rejectUnauthorized: true });
  });

  it.each([
    'sslmode=disable',
    'sslmode=no-verify',
    'sslmode=prefer',
    'ssl=no-verify',
    'uselibpqcompat=true',
    'host=localhost',
  ])('rejects unsafe remote options (%s)', (option) => {
    expect(() =>
      databaseConnectionOptions(`postgresql://example.com/spendwise?${option}`, {
        production: true,
      })
    ).toThrow('DATABASE_URL contains unsupported connection options');
  });

  it('rejects disabling TLS in production even for loopback', () => {
    expect(() =>
      databaseConnectionOptions('postgresql://localhost/test?sslmode=disable', {
        production: true,
      })
    ).toThrow();
  });

  it('does not include input in invalid URL errors', () => {
    expect(() => databaseConnectionOptions('invalid-secret-input')).toThrow(
      'DATABASE_URL must be a valid PostgreSQL connection URL'
    );
  });
});
