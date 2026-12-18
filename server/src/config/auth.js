import 'dotenv/config';
import { betterAuth } from 'better-auth';
import pool from './db.js';
import { webConfig } from './webConfig.js';
import { ensureDefaultFinancialSpace } from '../services/onboardingService.js';

if (webConfig.production && (!process.env.BETTER_AUTH_SECRET || process.env.BETTER_AUTH_SECRET.length < 32)) {
  throw new Error('BETTER_AUTH_SECRET must be set to a strong secret in production');
}

export const auth = betterAuth({
  database: pool,
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: webConfig.authBaseUrl,
  trustedOrigins: [webConfig.clientUrl],
  ...(webConfig.production && {
    advanced: {
      useSecureCookies: true,
      defaultCookieAttributes: {
        secure: true,
        httpOnly: true,
        sameSite: 'lax',
      },
    },
  }),
  emailAndPassword: {
    enabled: true,
  },
  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          await ensureDefaultFinancialSpace(user.id);
        },
      },
    },
  },
});

export default auth;
