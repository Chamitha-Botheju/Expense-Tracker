import { Router } from 'express';
import requireAuth from '../middleware/requireAuth.js';
import validate from '../middleware/validate.js';
import {
  createTransactionSchema,
  listTransactionsQuerySchema,
  transactionIdParamSchema,
  updateTransactionSchema,
} from '../validations/transactionValidation.js';
import {
  createTransaction,
  deleteTransaction,
  getTransactionById,
  listTransactions,
  updateTransaction,
} from '../services/transactionService.js';

const router = Router();

router.use(requireAuth);

router.post(
  '/',
  validate({ body: createTransactionSchema }),
  async (req, res) => {
    const transaction = await createTransaction(
      req.user.id,
      req.validated.body
    );
    res.status(201).json({
      status: 'ok',
      transaction,
    });
  }
);

router.get(
  '/',
  validate({ query: listTransactionsQuerySchema }),
  async (req, res) => {
    const result = await listTransactions(req.user.id, req.validated.query);
    res.json({
      status: 'ok',
      ...result,
    });
  }
);

router.get(
  '/:id',
  validate({ params: transactionIdParamSchema }),
  async (req, res) => {
    const transaction = await getTransactionById(
      req.user.id,
      req.validated.params.id
    );
    res.json({
      status: 'ok',
      transaction,
    });
  }
);

router.put(
  '/:id',
  validate({ params: transactionIdParamSchema, body: updateTransactionSchema }),
  async (req, res) => {
    const transaction = await updateTransaction(
      req.user.id,
      req.validated.params.id,
      req.validated.body
    );
    res.json({
      status: 'ok',
      transaction,
    });
  }
);

router.delete(
  '/:id',
  validate({ params: transactionIdParamSchema }),
  async (req, res) => {
    const transaction = await deleteTransaction(
      req.user.id,
      req.validated.params.id
    );
    res.json({
      status: 'ok',
      message: 'Transaction deleted',
      transaction,
    });
  }
);

export default router;
