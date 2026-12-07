import { z } from 'zod';

const categoryTypeSchema = z.enum(['income', 'expense'], {
  error: 'Category type must be either income or expense',
});

const categoryNameSchema = z
  .string({ error: 'Category name is required' })
  .trim()
  .min(1, 'Category name cannot be empty')
  .max(80, 'Category name must be 80 characters or fewer');

export const categoryIdParamSchema = z.object({
  id: z.uuid({ error: 'Invalid category ID format' }),
});

export const listCategoriesQuerySchema = z.object({
  type: categoryTypeSchema.optional(),
});

export const createCategorySchema = z.object({
  name: categoryNameSchema,
  type: categoryTypeSchema,
});

export const updateCategorySchema = z
  .object({
    name: categoryNameSchema.optional(),
    type: categoryTypeSchema.optional(),
  })
  .refine((data) => data.name !== undefined || data.type !== undefined, {
    message: 'At least one field (name or type) must be provided',
  });
