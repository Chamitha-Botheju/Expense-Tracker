import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { configureTestDatabaseEnvironment } from '../../src/config/testDatabase.js';
import {
  cleanupCreatedTestUsers,
  connectToGuardedTestDatabase,
} from '../helpers/database.js';
import { createUniqueTestUser, registerTestUser } from '../helpers/auth.js';
import { createTestAgent } from '../helpers/requests.js';

function currentColomboDate() {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

describe('category routes (PostgreSQL integration)', () => {
  let app;
  let appPool;
  let testPool;
  let usersCreatedByTest = [];

  beforeAll(async () => {
    // Validate TEST_DATABASE_URL before importing app modules that initialize a pool.
    configureTestDatabaseEnvironment();
    testPool = await connectToGuardedTestDatabase();
    ({ default: app } = await import('../../src/app.js'));
    ({ default: appPool } = await import('../../src/config/db.js'));
  }, 30_000);

  afterEach(async () => {
    await cleanupCreatedTestUsers(testPool, usersCreatedByTest);
    usersCreatedByTest = [];
  });

  afterAll(async () => {
    await testPool?.end();
    await appPool?.end();
  });

  async function createUserAgent() {
    const user = createUniqueTestUser();
    usersCreatedByTest.push(user);
    const agent = createTestAgent(app);
    const registration = await registerTestUser(agent, user);
    expect(registration.status).toBe(200);
    return { user, agent };
  }

  async function createCategory(agent, name, type) {
    return agent.post('/api/categories').send({ name, type });
  }

  async function createSpace(agent, name) {
    const response = await agent.post('/api/spaces').send({
      name,
      space_type: 'other',
    });
    expect(response.status).toBe(201);
    return response.body.space;
  }

  async function createTransaction(agent, transaction) {
    return agent.post('/api/transactions').send({
      transaction_date: currentColomboDate(),
      ...transaction,
    });
  }

  it('creates and lists income and expense categories by type', async () => {
    const { agent } = await createUserAgent();
    const income = await createCategory(agent, 'Integration Salary', 'income');
    const expense = await createCategory(agent, 'Integration Groceries', 'expense');
    expect(income.status).toBe(201);
    expect(income.body.category).toMatchObject({ name: 'Integration Salary', type: 'income' });
    expect(expense.status).toBe(201);
    expect(expense.body.category).toMatchObject({ name: 'Integration Groceries', type: 'expense' });

    const all = await agent.get('/api/categories');
    expect(all.status).toBe(200);
    expect(all.body.categories.map(({ id }) => id)).toEqual(expect.arrayContaining([
      income.body.category.id,
      expense.body.category.id,
    ]));

    const incomes = await agent.get('/api/categories?type=income');
    const expenses = await agent.get('/api/categories?type=expense');
    expect(incomes.status).toBe(200);
    expect(incomes.body.categories).toEqual([
      expect.objectContaining({ id: income.body.category.id, type: 'income' }),
    ]);
    expect(expenses.status).toBe(200);
    expect(expenses.body.categories).toEqual([
      expect.objectContaining({ id: expense.body.category.id, type: 'expense' }),
    ]);
  });

  it('retrieves a category by ID and updates its name', async () => {
    const { agent } = await createUserAgent();
    const created = await createCategory(agent, 'Initial Category Name', 'expense');
    expect(created.status).toBe(201);

    const retrieved = await agent.get(`/api/categories/${created.body.category.id}`);
    expect(retrieved.status).toBe(200);
    expect(retrieved.body.category).toMatchObject({
      id: created.body.category.id,
      name: 'Initial Category Name',
      type: 'expense',
    });

    const updated = await agent.put(`/api/categories/${created.body.category.id}`).send({
      name: 'Revised Category Name',
    });
    expect(updated.status).toBe(200);
    expect(updated.body.category).toMatchObject({
      id: created.body.category.id,
      name: 'Revised Category Name',
      type: 'expense',
    });
  });

  it('rejects case-insensitive duplicate names within a type without changing existing categories', async () => {
    const { agent } = await createUserAgent();
    const first = await createCategory(agent, 'Utilities', 'expense');
    const second = await createCategory(agent, 'Transport', 'expense');
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);

    const duplicateCreate = await createCategory(agent, 'uTILITIES', 'expense');
    expect(duplicateCreate.status).toBe(409);
    expect(duplicateCreate.body.message).toMatch(/already exists/i);

    const duplicateUpdate = await agent.put(`/api/categories/${second.body.category.id}`).send({
      name: 'UTILITIES',
    });
    expect(duplicateUpdate.status).toBe(409);
    expect(duplicateUpdate.body.message).toMatch(/already exists/i);

    const list = await agent.get('/api/categories?type=expense');
    expect(list.body.categories).toHaveLength(2);
    expect(list.body.categories.find(({ id }) => id === second.body.category.id).name).toBe('Transport');
  });

  it('allows the same category name once for each category type', async () => {
    const { agent } = await createUserAgent();
    const income = await createCategory(agent, 'Shared Name', 'income');
    const expense = await createCategory(agent, 'shared name', 'expense');
    expect(income.status).toBe(201);
    expect(expense.status).toBe(201);
    expect(income.body.category.type).toBe('income');
    expect(expense.body.category.type).toBe('expense');
  });

  it('rejects invalid category types and names without creating partial records', async () => {
    const { agent } = await createUserAgent();

    const invalidType = await createCategory(agent, 'Invalid Type Category', 'transfer');
    expect(invalidType.status).toBe(400);
    expect(invalidType.body.message).toMatch(/category type must be either income or expense/i);

    const blankName = await createCategory(agent, '   ', 'expense');
    expect(blankName.status).toBe(400);
    expect(blankName.body.message).toMatch(/cannot be empty/i);

    const longName = await createCategory(agent, 'x'.repeat(81), 'income');
    expect(longName.status).toBe(400);
    expect(longName.body.message).toMatch(/80 characters or fewer/i);

    const list = await agent.get('/api/categories');
    expect(list.status).toBe(200);
    expect(list.body.categories).toEqual([]);
  });

  it('prevents deleting categories referenced by transactions and budgets', async () => {
    const { agent } = await createUserAgent();
    const space = await createSpace(agent, 'Category Reference Space');
    const incomeCategory = await createCategory(agent, 'Income In Use', 'income');
    const budgetCategory = await createCategory(agent, 'Budget In Use', 'expense');

    const transaction = await createTransaction(agent, {
      type: 'income',
      to_space_id: space.id,
      category_id: incomeCategory.body.category.id,
      amount: '42.00',
      description: 'References income category',
    });
    expect(transaction.status).toBe(201);

    const budget = await agent.post('/api/budgets').send({
      space_id: space.id,
      category_id: budgetCategory.body.category.id,
      month: '2041-03',
      amount: '150.00',
    });
    expect(budget.status).toBe(201);

    const transactionReferenceDelete = await agent.delete(`/api/categories/${incomeCategory.body.category.id}`);
    expect(transactionReferenceDelete.status).toBe(409);
    expect(transactionReferenceDelete.body.message).toMatch(/referenced by existing transactions or budgets/i);

    const budgetReferenceDelete = await agent.delete(`/api/categories/${budgetCategory.body.category.id}`);
    expect(budgetReferenceDelete.status).toBe(409);
    expect(budgetReferenceDelete.body.message).toMatch(/referenced by existing transactions or budgets/i);

    expect((await agent.get(`/api/categories/${incomeCategory.body.category.id}`)).status).toBe(200);
    expect((await agent.get(`/api/categories/${budgetCategory.body.category.id}`)).status).toBe(200);
    expect((await agent.get('/api/transactions')).body.pagination.total).toBe(1);
    expect((await agent.get('/api/budgets')).body.pagination.total).toBe(1);
  });

  it('deletes an unused category successfully', async () => {
    const { agent } = await createUserAgent();
    const category = await createCategory(agent, 'Unused Category', 'expense');
    expect(category.status).toBe(201);

    const deleted = await agent.delete(`/api/categories/${category.body.category.id}`);
    expect(deleted.status).toBe(200);
    expect(deleted.body).toMatchObject({
      status: 'ok',
      message: 'Category deleted',
      category: { id: category.body.category.id, name: 'Unused Category' },
    });

    expect((await agent.get(`/api/categories/${category.body.category.id}`)).status).toBe(404);
    expect((await agent.get('/api/categories?type=expense')).body.categories).toEqual([]);
  });

  it('prevents another user from reading, updating, or deleting a category', async () => {
    const owner = await createUserAgent();
    const otherUser = await createUserAgent();
    const category = await createCategory(owner.agent, 'Private Category', 'income');
    expect(category.status).toBe(201);

    const categoryId = category.body.category.id;
    expect((await otherUser.agent.get(`/api/categories/${categoryId}`)).status).toBe(404);
    expect((await otherUser.agent.put(`/api/categories/${categoryId}`).send({ name: 'Changed by other user' })).status).toBe(404);
    expect((await otherUser.agent.delete(`/api/categories/${categoryId}`)).status).toBe(404);

    const ownerRecord = await owner.agent.get(`/api/categories/${categoryId}`);
    expect(ownerRecord.status).toBe(200);
    expect(ownerRecord.body.category.name).toBe('Private Category');
  });
}, 30_000);
