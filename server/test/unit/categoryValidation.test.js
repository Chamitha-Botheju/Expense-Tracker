import { describe, expect, it } from 'vitest';
import {
  categoryIdParamSchema,
  createCategorySchema,
  listCategoriesQuerySchema,
  updateCategorySchema,
} from '../../src/validations/categoryValidation.js';

const categoryId = '11111111-1111-4111-8111-111111111111';

describe('category schemas', () => {
  it.each(['income', 'expense'])('accepts %s categories', (type) => {
    const result = createCategorySchema.safeParse({ name: '  Utilities  ', type });

    expect(result.success).toBe(true);
    expect(result.data.name).toBe('Utilities');
    expect(result.data.type).toBe(type);
  });

  it('accepts the maximum name length and rejects empty or overlong names', () => {
    expect(createCategorySchema.safeParse({ name: 'x'.repeat(80), type: 'expense' }).success).toBe(true);
    expect(createCategorySchema.safeParse({ name: '   ', type: 'expense' }).success).toBe(false);
    expect(createCategorySchema.safeParse({ name: 'x'.repeat(81), type: 'expense' }).success).toBe(false);
  });

  it('rejects unsupported types and invalid list filters', () => {
    expect(createCategorySchema.safeParse({ name: 'Other', type: 'transfer' }).success).toBe(false);
    expect(listCategoriesQuerySchema.safeParse({ type: 'expense' }).success).toBe(true);
    expect(listCategoriesQuerySchema.safeParse({ type: 'transfer' }).success).toBe(false);
  });

  it('requires at least one update field', () => {
    expect(updateCategorySchema.safeParse({}).success).toBe(false);
    expect(updateCategorySchema.safeParse({ name: 'Renamed' }).success).toBe(true);
    expect(updateCategorySchema.safeParse({ type: 'income' }).success).toBe(true);
  });

  it('validates category ID UUID format', () => {
    expect(categoryIdParamSchema.safeParse({ id: categoryId }).success).toBe(true);
    expect(categoryIdParamSchema.safeParse({ id: 'not-a-uuid' }).success).toBe(false);
  });
});
