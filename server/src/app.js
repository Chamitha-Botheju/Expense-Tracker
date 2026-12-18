import express from 'express';
import cors from 'cors';
import { toNodeHandler } from 'better-auth/node';
import auth from './config/auth.js';
import { webConfig } from './config/webConfig.js';
import { testDatabaseConnection } from './config/db.js';
import requireAuth from './middleware/requireAuth.js';
import errorHandler from './middleware/errorHandler.js';
import categoryRoutes from './routes/categoryRoutes.js';
import spaceRoutes from './routes/spaceRoutes.js';
import transactionRoutes from './routes/transactionRoutes.js';
import dashboardRoutes from './routes/dashboardRoutes.js';
import budgetRoutes from './routes/budgetRoutes.js';

const app = express();

app.use(
  cors({
    origin: webConfig.clientUrl,
    credentials: true,
  })
);

// Session-bearing and financial API responses must not be stored by shared caches.
app.use('/api', (req, res, next) => {
  res.set({
    'Cache-Control': 'private, no-store, max-age=0',
    'CDN-Cache-Control': 'no-store',
    'Vercel-CDN-Cache-Control': 'no-store',
  });
  next();
});

// Mount Better Auth handler BEFORE express.json() so it can read raw request bodies
app.all('/api/auth/{*any}', toNodeHandler(auth));

app.use(express.json());

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'spendwise-api',
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/health/db', async (req, res) => {
  try {
    const dbInfo = await testDatabaseConnection();
    res.json({
      status: 'ok',
      database: 'connected',
      timestamp: dbInfo.now,
    });
  } catch {
    console.error('Database health check failed');
    res.status(503).json({
      status: 'error',
      database: 'disconnected',
    });
  }
});

app.get('/api/me', requireAuth, (req, res) => {
  res.json({
    user: {
      id: req.user.id,
      name: req.user.name,
      email: req.user.email,
      emailVerified: req.user.emailVerified,
      image: req.user.image ?? null,
      createdAt: req.user.createdAt,
    },
    defaultSpace: req.defaultSpace,
  });
});

app.use('/api/categories', categoryRoutes);
app.use('/api/spaces', spaceRoutes);
app.use('/api/transactions', transactionRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/budgets', budgetRoutes);

app.use(errorHandler);

export default app;
