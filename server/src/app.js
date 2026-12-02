import express from 'express';
import cors from 'cors';
import { toNodeHandler } from 'better-auth/node';
import auth from './config/auth.js';
import { testDatabaseConnection } from './config/db.js';

const app = express();

const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173';

app.use(
  cors({
    origin: clientUrl,
    credentials: true,
  })
);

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
      databaseName: dbInfo.database,
      timestamp: dbInfo.now,
    });
  } catch (error) {
    console.error('Database health check failed:', error.message);
    res.status(503).json({
      status: 'error',
      database: 'disconnected',
    });
  }
});

export default app;
