import { describe, expect, it } from 'vitest';
import {
  budgetIdParamSchema,
  createBudgetSchema,
  listBudgetsQuerySchema,
  updateBudgetSchema,
} from '../../src/validations/budgetValidation.js';

const spaceId = '11111111-1111-4111-8111-111111111111';
const categoryId = '22222222-2222-4222-8222-222222222222';
const budgetId = '33333333-3333-4333-8333-333333333333';

describe('budget schemas', () => {
  it('accepts valid UUIDs, YYYY-MM month, positive amount and normalizes amount', () => {
    const result = createBudgetSchema.safeParse({
      space_id: spaceId,
      category_id: categoryId,
      month: ' 2024-02 ',
      amount: ' 125.40 ',
    });

    expect(result.success).toBe(true);
    expect(result.data).toMatchObject({ month: '2024-02', amount: '125.40' });
  });

  it('accepts month and amount boundaries', () => {
    expect(
      createBudgetSchema.safeParse({
        space_id: spaceId,
        category_id: categoryId,
        month: '0001-01',
        amount: '9999999999.99',
      }).success
    ).toBe(true);
    expect(
      createBudgetSchema.safeParse({
        space_id: spaceId,
        category_id: categoryId,
        month: '9999-12',
        amount: '0.01',
      }).success
    ).toBe(true);
  });

  it.each(['2024-00', '2024-13', '24-01', '2024-1', '2024-01-01']) (
    'rejects malformed or out-of-range month %s',
    (month) => {
      expect(
        createBudgetSchema.safeParse({ space_id: spaceId, category_id: categoryId, month, amount: '1' }).success
      ).toBe(false);
    }
  );

  it.each(['0', '-1', '1.001', '10000000000', '1e2']) (
    'rejects invalid or out-of-range budget amount %s',
    (amount) => {
      expect(
        createBudgetSchema.safeParse({ space_id: spaceId, category_id: categoryId, month: '2024-01', amount }).success
      ).toBe(false);
    }
  );

  it('requires all fields on create and at least one field on update', () => {
    expect(createBudgetSchema.safeParse({}).success).toBe(false);
    expect(updateBudgetSchema.safeParse({}).success).toBe(false);
    expect(updateBudgetSchema.safeParse({ amount: '200' }).success).toBe(true);
  });

  it('defaults list pagination and enforces its limits', () => {
    expect(listBudgetsQuerySchema.parse({})).toMatchObject({ page: 1, limit: 20 });
    expect(listBudgetsQuerySchema.parse({ page: '2', limit: '100' })).toMatchObject({
      page: 2,
      limit: 100,
    });
    expect(listBudgetsQuerySchema.safeParse({ page: '0' }).success).toBe(false);
    expect(listBudgetsQuerySchema.safeParse({ limit: '101' }).success).toBe(false);
  });

  it('validates budget ID UUID format', () => {
    expect(budgetIdParamSchema.safeParse({ id: budgetId }).success).toBe(true);
    expect(budgetIdParamSchema.safeParse({ id: 'bad-id' }).success).toBe(false);
  });
});
