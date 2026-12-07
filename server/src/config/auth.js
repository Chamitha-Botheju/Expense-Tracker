import 'dotenv/config';
import { betterAuth } from 'better-auth';
import pool from './db.js';
import { ensureDefaultFinancialSpace } from '../services/onboardingService.js';

const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173';

export const auth = betterAuth({
  database: pool,
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL || 'http://localhost:5000',
  trustedOrigins: [clientUrl],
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
