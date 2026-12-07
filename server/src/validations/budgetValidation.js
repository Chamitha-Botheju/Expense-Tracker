import { z } from 'zod';

const uuidSchema = (label) =>
  z.uuid({ error: `Invalid ${label} format` });

const monthSchema = z
  .string({ error: 'Month is required in YYYY-MM format' })
  .trim()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, {
    message: 'Month must be in YYYY-MM format',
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

export const budgetIdParamSchema = z.object({
  id: uuidSchema('budget ID'),
});

export const createBudgetSchema = z.object({
  space_id: uuidSchema('space_id'),
  category_id: uuidSchema('category_id'),
  month: monthSchema,
  amount: amountSchema,
});

export const updateBudgetSchema = z
  .object({
    space_id: uuidSchema('space_id').optional(),
    category_id: uuidSchema('category_id').optional(),
    month: monthSchema.optional(),
    amount: amountSchema.optional(),
  })
  .refine(
    (data) =>
      data.space_id !== undefined ||
      data.category_id !== undefined ||
      data.month !== undefined ||
      data.amount !== undefined,
    {
      message:
        'At least one field (space_id, category_id, month, or amount) must be provided',
    }
  );

export const listBudgetsQuerySchema = z.object({
  space_id: uuidSchema('space_id').optional(),
  category_id: uuidSchema('category_id').optional(),
  month: monthSchema.optional(),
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
});
