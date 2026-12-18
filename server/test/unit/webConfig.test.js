import { describe, expect, it } from 'vitest';
import { resolveWebConfig } from '../../src/config/webConfig.js';

describe('web configuration', () => {
  it('keeps local development defaults', () => {
    expect(resolveWebConfig({})).toEqual({
      production: false,
      clientUrl: 'http://localhost:5173',
      authBaseUrl: 'http://localhost:5000',
    });
  });

  it('normalizes production HTTPS origins', () => {
    expect(resolveWebConfig({
      NODE_ENV: 'production',
      CLIENT_URL: 'https://frontend.example/',
      BETTER_AUTH_URL: 'https://frontend.example/',
    })).toEqual({
      production: true,
      clientUrl: 'https://frontend.example',
      authBaseUrl: 'https://frontend.example',
    });
  });

  it.each([undefined, 'http://frontend.example', 'https://frontend.example/path'])(
    'rejects missing or invalid production origins',
    (origin) => {
      expect(() => resolveWebConfig({
        NODE_ENV: 'production',
        CLIENT_URL: origin,
        BETTER_AUTH_URL: 'https://frontend.example',
      })).toThrow('CLIENT_URL must be an HTTPS origin in production');
      expect(() => resolveWebConfig({
        NODE_ENV: 'production',
        CLIENT_URL: 'https://frontend.example',
        BETTER_AUTH_URL: origin,
      })).toThrow('BETTER_AUTH_URL must be an HTTPS origin in production');
    }
  );
});
