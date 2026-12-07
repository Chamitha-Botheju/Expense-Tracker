import { Router } from 'express';
import requireAuth from '../middleware/requireAuth.js';
import validate from '../middleware/validate.js';
import {
  summaryQuerySchema,
  trendsQuerySchema,
} from '../validations/dashboardValidation.js';
import {
  getDashboardSummary,
  getDashboardTrends,
} from '../services/dashboardService.js';

const router = Router();

router.use(requireAuth);

router.get(
  '/summary',
  validate({ query: summaryQuerySchema }),
  async (req, res) => {
    const summary = await getDashboardSummary(
      req.user.id,
      req.validated.query
    );
    res.json({
      status: 'ok',
      ...summary,
    });
  }
);

router.get(
  '/trends',
  validate({ query: trendsQuerySchema }),
  async (req, res) => {
    const trends = await getDashboardTrends(req.user.id, req.validated.query);
    res.json({
      status: 'ok',
      ...trends,
    });
  }
);

export default router;
