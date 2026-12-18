function requireHttpsOrigin(value, name) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} must be an HTTPS origin in production`);
  }

  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error(`${name} must be an HTTPS origin in production`);
  }
  return url.origin;
}

export function resolveWebConfig(env = process.env) {
  const production = env.NODE_ENV === 'production';
  return {
    production,
    clientUrl: production
      ? requireHttpsOrigin(env.CLIENT_URL, 'CLIENT_URL')
      : env.CLIENT_URL || 'http://localhost:5173',
    authBaseUrl: production
      ? requireHttpsOrigin(env.BETTER_AUTH_URL, 'BETTER_AUTH_URL')
      : env.BETTER_AUTH_URL || 'http://localhost:5000',
  };
}

export const webConfig = resolveWebConfig();
