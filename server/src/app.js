import express from 'express';
import cors from 'cors';

const app = express();

const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173';

app.use(
  cors({
    origin: clientUrl,
    credentials: true,
  })
);
app.use(express.json());

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'spendwise-api',
    timestamp: new Date().toISOString(),
  });
});

export default app;
