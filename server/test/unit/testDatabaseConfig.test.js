import { describe, expect, it } from 'vitest';
import {
  configureTestDatabaseEnvironment,
  getTestDatabaseUrl,
  validateTestDatabaseUrl,
} from '../../src/config/testDatabase.js';

const validUrl = 'postgresql://test_user:test_password@localhost:55432/spendwise_test';

describe('test database URL safeguards', () => {
  it('requires TEST_DATABASE_URL and never falls back to DATABASE_URL', () => {
    expect(() =>
      getTestDatabaseUrl({ DATABASE_URL: validUrl })
    ).toThrow(/TEST_DATABASE_URL is required/);
  });

  it('rejects a Neon host without including URL credentials in its error', () => {
    const productionLikeUrl =
      'postgresql://private_user:private_password@ep-example.neon.tech/spendwise_test';

    expect(() => validateTestDatabaseUrl(productionLikeUrl)).toThrow(
      'TEST_DATABASE_URL must target the local spendwise_test PostgreSQL database'
    );
    try {
      validateTestDatabaseUrl(productionLikeUrl);
    } catch (error) {
      expect(error.message).not.toContain('private_user');
      expect(error.message).not.toContain('private_password');
      expect(error.message).not.toContain('neon.tech');
    }
  });

  it('rejects remote hosts and local databases with an unexpected name', () => {
    expect(() =>
      validateTestDatabaseUrl('postgresql://localhost/spendwise')
    ).toThrow();
    expect(() =>
      validateTestDatabaseUrl('postgresql://example.test/spendwise_test')
    ).toThrow();
  });

  it.each([
    'postgresql://test_user:test_password@localhost:55432/spendwise_test',
    'postgres://test_user:test_password@127.0.0.1:55432/spendwise_test',
    'postgresql://test_user:test_password@[::1]:55432/spendwise_test',
  ])('accepts an approved loopback target without connecting (%#)', (url) => {
    expect(validateTestDatabaseUrl(url)).toBeTruthy();
  });

  it('rejects a connection-string host override', () => {
    expect(() =>
      validateTestDatabaseUrl(
        'postgresql://localhost/spendwise_test?host=remote.example'
      )
    ).toThrow();
  });

  it('configures application imports from TEST_DATABASE_URL only', () => {
    const env = {
      TEST_DATABASE_URL: validUrl,
      DATABASE_URL: 'postgresql://old-host/old-database',
    };

    configureTestDatabaseEnvironment(env);

    expect(() => validateTestDatabaseUrl(env.DATABASE_URL)).not.toThrow();
  });
});
