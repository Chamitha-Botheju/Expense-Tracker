import { describe, expect, it } from 'vitest';
import {
  createTransactionSchema,
  listTransactionsQuerySchema,
  transactionIdParamSchema,
  updateTransactionSchema,
} from '../../src/validations/transactionValidation.js';

const spaceA = '11111111-1111-4111-8111-111111111111';
const spaceB = '22222222-2222-4222-8222-222222222222';
const category = '33333333-3333-4333-8333-333333333333';
const transactionId = '44444444-4444-4444-8444-444444444444';

describe('createTransactionSchema', () => {
  it.each([
    [
      'income',
      {
        type: 'income',
        to_space_id: spaceA,
        category_id: category,
        amount: '25.50',
      },
      '25.50',
    ],
    [
      'expense',
      {
        type: 'expense',
        from_space_id: spaceA,
        category_id: category,
        amount: 25.5,
      },
      '25.5',
    ],
    [
      'transfer',
      {
        type: 'transfer',
        from_space_id: spaceA,
        to_space_id: spaceB,
        amount: '25.50',
      },
      '25.50',
    ],
    [
      'opening balance',
      { type: 'opening_balance', to_space_id: spaceA, amount: '25.50' },
      '25.50',
    ],
  ])('accepts a valid %s transaction and normalizes values', (_label, input, expectedAmount) => {
    const result = createTransactionSchema.safeParse(input);

    expect(result.success).toBe(true);
    expect(result.data.amount).toBe(expectedAmount);
    expect(result.data.description).toBe('');
  });

  it('allows explicitly null unused fields where the create schema supports them', () => {
    expect(
      createTransactionSchema.safeParse({
        type: 'income',
        from_space_id: null,
        to_space_id: spaceA,
        category_id: category,
        amount: '1',
      }).success
    ).toBe(true);
    expect(
      createTransactionSchema.safeParse({
        type: 'expense',
        from_space_id: spaceA,
        to_space_id: null,
        category_id: category,
        amount: '1',
      }).success
    ).toBe(true);
  });

  it('requires income destination and category UUIDs rather than null values', () => {
    const result = createTransactionSchema.safeParse({
      type: 'income',
      to_space_id: null,
      category_id: category,
      amount: '1',
    });

    expect(result.success).toBe(false);
    expect(result.error.issues.some((issue) => issue.path[0] === 'to_space_id')).toBe(true);
  });

  it.each(['0', '-1', '1.001', '10000000000', '1e2', '']) (
    'rejects invalid or out-of-range amount %s',
    (amount) => {
      expect(
        createTransactionSchema.safeParse({
          type: 'income',
          to_space_id: spaceA,
          category_id: category,
          amount,
        }).success
      ).toBe(false);
    }
  );

  it('accepts the maximum schema amount and trims descriptions', () => {
    const result = createTransactionSchema.safeParse({
      type: 'expense',
      from_space_id: spaceA,
      category_id: category,
      amount: '9999999999.99',
      description: '  groceries  ',
      transaction_date: '2024-02-29',
    });

    expect(result.success).toBe(true);
    expect(result.data.amount).toBe('9999999999.99');
    expect(result.data.description).toBe('groceries');
  });

  it('rejects same-space transfers and transfer categories', () => {
    const sameSpace = createTransactionSchema.safeParse({
      type: 'transfer',
      from_space_id: spaceA,
      to_space_id: spaceA,
      amount: '1',
    });
    const categorized = createTransactionSchema.safeParse({
      type: 'transfer',
      from_space_id: spaceA,
      to_space_id: spaceB,
      category_id: category,
      amount: '1',
    });

    expect(sameSpace.success).toBe(false);
    expect(sameSpace.error.issues.some((issue) => issue.path[0] === 'to_space_id')).toBe(true);
    expect(categorized.success).toBe(false);
  });

  it.each(['2023-02-29', '2024-13-01', '2024-04-31', '2024-2-01']) (
    'rejects invalid transaction calendar date %s',
    (transaction_date) => {
      expect(
        createTransactionSchema.safeParse({
          type: 'opening_balance',
          to_space_id: spaceA,
          amount: '1',
          transaction_date,
        }).success
      ).toBe(false);
    }
  );
});

describe('transaction update and query schemas', () => {
  it('requires at least one update field and permits clearing nullable fields', () => {
    expect(updateTransactionSchema.safeParse({}).success).toBe(false);
    expect(
      updateTransactionSchema.safeParse({ category_id: null, to_space_id: null }).success
    ).toBe(true);
  });

  it('applies transaction list defaults and rejects unsafe sort inputs', () => {
    expect(listTransactionsQuerySchema.parse({})).toMatchObject({
      page: 1,
      limit: 20,
      sort_by: 'transaction_date',
      sort_order: 'desc',
    });
    expect(
      listTransactionsQuerySchema.safeParse({ sort_by: 'amount; DROP TABLE transactions' }).success
    ).toBe(false);
    expect(
      listTransactionsQuerySchema.safeParse({ start_date: '2024-03-02', end_date: '2024-03-01' }).success
    ).toBe(false);
  });

  it('enforces transaction ID UUID format', () => {
    expect(transactionIdParamSchema.safeParse({ id: transactionId }).success).toBe(true);
    expect(transactionIdParamSchema.safeParse({ id: 'not-a-uuid' }).success).toBe(false);
  });
});
