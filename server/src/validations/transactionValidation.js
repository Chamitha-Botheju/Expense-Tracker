import { z } from 'zod';

const TRANSACTION_TYPES = ['income', 'expense', 'transfer', 'opening_balance'];

const uuidSchema = (label) =>
  z.uuid({ error: `Invalid ${label} format` });

function isValidCalendarDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

const dateSchema = z
  .string({ error: 'Date must be a string in YYYY-MM-DD format' })
  .trim()
  .refine(isValidCalendarDate, {
    message: 'Date must be a valid YYYY-MM-DD calendar date',
  });

const amountSchema = z
  .union([z.number(), z.string()], {
    error: 'Amount is required',
  })
  .transform((val) => (typeof val === 'number' ? String(val) : val.trim()))
  .refine((val) => /^\d{1,10}(\.\d{1,2})?$/.test(val), {
    message:
      'Amount must be a positive number with up to 10 integer digits and 2 decimal places',
  })
  .refine((val) => Number(val) > 0, {
    message: 'Amount must be greater than zero',
  });

const descriptionSchema = z
  .string({ error: 'Description must be a string' })
  .trim()
  .max(255, 'Description must be 255 characters or fewer');

export const transactionIdParamSchema = z.object({
  id: uuidSchema('transaction ID'),
});

const incomeCreateSchema = z.object({
  type: z.literal('income'),
  from_space_id: z.null().optional(),
  to_space_id: uuidSchema('to_space_id'),
  category_id: uuidSchema('category_id'),
  amount: amountSchema,
  description: descriptionSchema.optional().default(''),
  transaction_date: dateSchema.optional(),
});

const expenseCreateSchema = z.object({
  type: z.literal('expense'),
  from_space_id: uuidSchema('from_space_id'),
  to_space_id: z.null().optional(),
  category_id: uuidSchema('category_id'),
  amount: amountSchema,
  description: descriptionSchema.optional().default(''),
  transaction_date: dateSchema.optional(),
});

const transferCreateSchema = z
  .object({
    type: z.literal('transfer'),
    from_space_id: uuidSchema('from_space_id'),
    to_space_id: uuidSchema('to_space_id'),
    category_id: z.null().optional(),
    amount: amountSchema,
    description: descriptionSchema.optional().default(''),
    transaction_date: dateSchema.optional(),
  })
  .refine((data) => data.from_space_id !== data.to_space_id, {
    message: 'Source and destination spaces must be different',
    path: ['to_space_id'],
  });

const openingBalanceCreateSchema = z.object({
  type: z.literal('opening_balance'),
  from_space_id: z.null().optional(),
  to_space_id: uuidSchema('to_space_id'),
  category_id: z.null().optional(),
  amount: amountSchema,
  description: descriptionSchema.optional().default(''),
  transaction_date: dateSchema.optional(),
});

export const createTransactionSchema = z.discriminatedUnion('type', [
  incomeCreateSchema,
  expenseCreateSchema,
  transferCreateSchema,
  openingBalanceCreateSchema,
]);

export const updateTransactionSchema = z
  .object({
    type: z
      .enum(TRANSACTION_TYPES, {
        error:
          'Transaction type must be income, expense, transfer, or opening_balance',
      })
      .optional(),
    from_space_id: uuidSchema('from_space_id').nullable().optional(),
    to_space_id: uuidSchema('to_space_id').nullable().optional(),
    category_id: uuidSchema('category_id').nullable().optional(),
    amount: amountSchema.optional(),
    description: descriptionSchema.optional(),
    transaction_date: dateSchema.optional(),
  })
  .refine(
    (data) =>
      data.from_space_id !== undefined ||
      data.to_space_id !== undefined ||
      data.category_id !== undefined ||
      data.amount !== undefined ||
      data.description !== undefined ||
      data.transaction_date !== undefined,
    {
      message:
        'At least one mutable field must be provided to update the transaction',
    }
  );

export const listTransactionsQuerySchema = z
  .object({
    type: z
      .enum(TRANSACTION_TYPES, {
        error:
          'Type filter must be income, expense, transfer, or opening_balance',
      })
      .optional(),
    space_id: uuidSchema('space_id').optional(),
    category_id: uuidSchema('category_id').optional(),
    start_date: dateSchema.optional(),
    end_date: dateSchema.optional(),
    page: z.coerce
      .number({ error: 'page must be a positive integer' })
      .int()
      .min(1, 'page must be at least 1')
      .default(1),
    limit: z.coerce
      .number({ error: 'limit must be an integer between 1 and 100' })
      .int()
      .min(1, 'limit must be at least 1')
      .max(100, 'limit must be 100 or fewer')
      .default(20),
    sort_by: z
      .enum(['transaction_date', 'created_at', 'amount'], {
        error: 'sort_by must be transaction_date, created_at, or amount',
      })
      .default('transaction_date'),
    sort_order: z
      .enum(['asc', 'desc'], {
        error: 'sort_order must be asc or desc',
      })
      .default('desc'),
  })
  .refine(
    (data) =>
      !data.start_date ||
      !data.end_date ||
      data.start_date <= data.end_date,
    {
      message: 'start_date must be less than or equal to end_date',
      path: ['start_date'],
    }
  );
