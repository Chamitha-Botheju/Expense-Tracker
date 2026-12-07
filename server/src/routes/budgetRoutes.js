import { Router } from 'express';
import requireAuth from '../middleware/requireAuth.js';
import validate from '../middleware/validate.js';
import {
  budgetIdParamSchema,
  createBudgetSchema,
  listBudgetsQuerySchema,
  updateBudgetSchema,
} from '../validations/budgetValidation.js';
import {
  createBudget,
  deleteBudget,
  getBudgetById,
  listBudgets,
  updateBudget,
} from '../services/budgetService.js';

const router = Router();

router.use(requireAuth);

router.post(
  '/',
  validate({ body: createBudgetSchema }),
  async (req, res) => {
    const budget = await createBudget(req.user.id, req.validated.body);
    res.status(201).json({
      status: 'ok',
      budget,
    });
  }
);

router.get(
  '/',
  validate({ query: listBudgetsQuerySchema }),
  async (req, res) => {
    const result = await listBudgets(req.user.id, req.validated.query);
    res.json({
      status: 'ok',
      ...result,
    });
  }
);

router.get(
  '/:id',
  validate({ params: budgetIdParamSchema }),
  async (req, res) => {
    const budget = await getBudgetById(req.user.id, req.validated.params.id);
    res.json({
      status: 'ok',
      budget,
    });
  }
);

router.put(
  '/:id',
  validate({ params: budgetIdParamSchema, body: updateBudgetSchema }),
  async (req, res) => {
    const budget = await updateBudget(
      req.user.id,
      req.validated.params.id,
      req.validated.body
    );
    res.json({
      status: 'ok',
      budget,
    });
  }
);

router.delete(
  '/:id',
  validate({ params: budgetIdParamSchema }),
  async (req, res) => {
    const budget = await deleteBudget(req.user.id, req.validated.params.id);
    res.json({
      status: 'ok',
      message: 'Budget deleted',
      budget,
    });
  }
);

export default router;
