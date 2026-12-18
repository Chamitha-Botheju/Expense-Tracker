import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { configureTestDatabaseEnvironment } from '../../src/config/testDatabase.js';
import {
  cleanupCreatedTestUsers,
  connectToGuardedTestDatabase,
} from '../helpers/database.js';
import { createUniqueTestUser, registerTestUser } from '../helpers/auth.js';
import { createTestAgent } from '../helpers/requests.js';

describe('budget routes (PostgreSQL integration)', () => {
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

  async function createSpace(agent, label) {
    const response = await agent.post('/api/spaces').send({
      name: `Budget Test ${label} ${randomUUID()}`,
      space_type: 'savings',
    });
    expect(response.status).toBe(201);
    return response.body.space;
  }

  async function createCategory(agent, type, label) {
    const response = await agent.post('/api/categories').send({
      name: `Budget Test ${label} ${randomUUID()}`,
      type,
    });
    expect(response.status).toBe(201);
    return response.body.category;
  }

  async function createBudget(agent, { spaceId, categoryId, month, amount }) {
    return agent.post('/api/budgets').send({
      space_id: spaceId,
      category_id: categoryId,
      month,
      amount,
    });
  }

  async function createTransaction(agent, input) {
    return agent.post('/api/transactions').send(input);
  }

  it('creates, lists, retrieves, updates, and deletes a budget', async () => {
    const { agent } = await createUserAgent();
    const space = await createSpace(agent, 'CRUD');
    const category = await createCategory(agent, 'expense', 'CRUD');

    const created = await createBudget(agent, {
      spaceId: space.id,
      categoryId: category.id,
      month: '2046-01',
      amount: '250.00',
    });
    expect(created.status).toBe(201);
    expect(created.body.budget).toMatchObject({
      space_id: space.id,
      category_id: category.id,
      month: '2046-01',
      amount: '250.00',
      spent: '0.00',
      remaining: '250.00',
      percentage_used: '0.00',
    });

    const budgetId = created.body.budget.id;
    const listed = await agent.get('/api/budgets');
    expect(listed.status).toBe(200);
    expect(listed.body.budgets.map(({ id }) => id)).toContain(budgetId);
    expect(listed.body.pagination.total).toBe(1);

    const retrieved = await agent.get(`/api/budgets/${budgetId}`);
    expect(retrieved.status).toBe(200);
    expect(retrieved.body.budget.id).toBe(budgetId);

    const updated = await agent.put(`/api/budgets/${budgetId}`).send({ amount: '300.00' });
    expect(updated.status).toBe(200);
    expect(updated.body.budget).toMatchObject({ amount: '300.00', remaining: '300.00' });

    const deleted = await agent.delete(`/api/budgets/${budgetId}`);
    expect(deleted.status).toBe(200);
    expect(deleted.body).toMatchObject({
      status: 'ok',
      message: 'Budget deleted',
      budget: { id: budgetId, amount: '300.00' },
    });
    expect((await agent.get(`/api/budgets/${budgetId}`)).status).toBe(404);
    expect((await agent.get('/api/budgets')).body.pagination.total).toBe(0);
  });

  it('rejects duplicate space/category/month budgets but permits other spaces and months', async () => {
    const { agent } = await createUserAgent();
    const firstSpace = await createSpace(agent, 'Duplicate One');
    const secondSpace = await createSpace(agent, 'Duplicate Two');
    const category = await createCategory(agent, 'expense', 'Duplicate');

    const first = await createBudget(agent, {
      spaceId: firstSpace.id, categoryId: category.id, month: '2047-01', amount: '100.00',
    });
    expect(first.status).toBe(201);

    const duplicate = await createBudget(agent, {
      spaceId: firstSpace.id, categoryId: category.id, month: '2047-01', amount: '125.00',
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.message).toMatch(/already exists/i);

    const otherMonth = await createBudget(agent, {
      spaceId: firstSpace.id, categoryId: category.id, month: '2047-02', amount: '100.00',
    });
    const otherSpace = await createBudget(agent, {
      spaceId: secondSpace.id, categoryId: category.id, month: '2047-01', amount: '100.00',
    });
    expect(otherMonth.status).toBe(201);
    expect(otherSpace.status).toBe(201);

    const collidingUpdate = await agent.put(`/api/budgets/${otherMonth.body.budget.id}`).send({
      month: '2047-01',
    });
    expect(collidingUpdate.status).toBe(409);
    expect(collidingUpdate.body.message).toMatch(/already exists/i);

    const afterFailure = await agent.get(`/api/budgets/${otherMonth.body.budget.id}`);
    expect(afterFailure.status).toBe(200);
    expect(afterFailure.body.budget.month).toBe('2047-02');
    expect((await agent.get('/api/budgets')).body.pagination.total).toBe(3);
  });

  it('rejects income categories and invalid input without creating budget records', async () => {
    const { agent } = await createUserAgent();
    const space = await createSpace(agent, 'Validation');
    const incomeCategory = await createCategory(agent, 'income', 'Invalid Budget');
    const expenseCategory = await createCategory(agent, 'expense', 'Valid Budget');

    const wrongCategory = await createBudget(agent, {
      spaceId: space.id,
      categoryId: incomeCategory.id,
      month: '2048-01',
      amount: '100.00',
    });
    expect(wrongCategory.status).toBe(400);
    expect(wrongCategory.body.message).toMatch(/only use expense categories/i);

    const zeroAmount = await createBudget(agent, {
      spaceId: space.id,
      categoryId: expenseCategory.id,
      month: '2048-01',
      amount: '0',
    });
    expect(zeroAmount.status).toBe(400);
    expect(zeroAmount.body.message).toMatch(/greater than zero/i);

    const invalidMonth = await createBudget(agent, {
      spaceId: space.id,
      categoryId: expenseCategory.id,
      month: '2048-13',
      amount: '100.00',
    });
    expect(invalidMonth.status).toBe(400);

    const list = await agent.get('/api/budgets');
    expect(list.status).toBe(200);
    expect(list.body.budgets).toEqual([]);
    expect(list.body.pagination.total).toBe(0);
  });

  it('calculates spending only from matching expenses and reports overspending accurately', async () => {
    const { agent } = await createUserAgent();
    const budgetSpace = await createSpace(agent, 'Spending Source');
    const otherSpace = await createSpace(agent, 'Spending Other');
    const expenseCategory = await createCategory(agent, 'expense', 'Tracked Expense');
    const otherExpenseCategory = await createCategory(agent, 'expense', 'Other Expense');
    const incomeCategory = await createCategory(agent, 'income', 'Tracked Income');
    const month = '2049-05';

    const budget = await createBudget(agent, {
      spaceId: budgetSpace.id,
      categoryId: expenseCategory.id,
      month,
      amount: '100.00',
    });
    expect(budget.status).toBe(201);

    const transactions = [
      {
        type: 'expense', from_space_id: budgetSpace.id,
        category_id: expenseCategory.id, amount: '120.00',
        description: 'Matching overspend', transaction_date: '2049-05-10',
      },
      {
        type: 'expense', from_space_id: otherSpace.id,
        category_id: expenseCategory.id, amount: '40.00',
        description: 'Other space expense', transaction_date: '2049-05-11',
      },
      {
        type: 'expense', from_space_id: budgetSpace.id,
        category_id: otherExpenseCategory.id, amount: '35.00',
        description: 'Other category expense', transaction_date: '2049-05-12',
      },
      {
        type: 'income', to_space_id: budgetSpace.id,
        category_id: incomeCategory.id, amount: '500.00',
        description: 'Income excluded', transaction_date: '2049-05-13',
      },
      {
        type: 'transfer', from_space_id: budgetSpace.id,
        to_space_id: otherSpace.id, category_id: null, amount: '200.00',
        description: 'Transfer excluded', transaction_date: '2049-05-14',
      },
      {
        type: 'opening_balance', to_space_id: budgetSpace.id,
        amount: '800.00', description: 'Opening balance excluded', transaction_date: '2049-05-15',
      },
      {
        type: 'expense', from_space_id: budgetSpace.id,
        category_id: expenseCategory.id, amount: '70.00',
        description: 'Outside budget month', transaction_date: '2049-06-01',
      },
    ];

    for (const transaction of transactions) {
      const response = await createTransaction(agent, transaction);
      expect(response.status).toBe(201);
    }

    const calculated = await agent.get(`/api/budgets/${budget.body.budget.id}`);
    expect(calculated.status).toBe(200);
    expect(calculated.body.budget).toMatchObject({
      amount: '100.00',
      spent: '120.00',
      remaining: '-20.00',
      percentage_used: '120.00',
    });
  });

  it('filters budgets by space and month', async () => {
    const { agent } = await createUserAgent();
    const firstSpace = await createSpace(agent, 'Filter One');
    const secondSpace = await createSpace(agent, 'Filter Two');
    const category = await createCategory(agent, 'expense', 'Filter');

    const firstMonth = await createBudget(agent, {
      spaceId: firstSpace.id, categoryId: category.id, month: '2050-01', amount: '100.00',
    });
    const secondMonth = await createBudget(agent, {
      spaceId: firstSpace.id, categoryId: category.id, month: '2050-02', amount: '200.00',
    });
    const secondSpaceBudget = await createBudget(agent, {
      spaceId: secondSpace.id, categoryId: category.id, month: '2050-01', amount: '300.00',
    });
    expect(firstMonth.status).toBe(201);
    expect(secondMonth.status).toBe(201);
    expect(secondSpaceBudget.status).toBe(201);

    const filtered = await agent.get('/api/budgets').query({
      space_id: firstSpace.id,
      month: '2050-01',
    });
    expect(filtered.status).toBe(200);
    expect(filtered.body.budgets).toHaveLength(1);
    expect(filtered.body.budgets[0].id).toBe(firstMonth.body.budget.id);
    expect(filtered.body.pagination.total).toBe(1);
  });

  it('rejects budget creation and updates when the associated space is archived', async () => {
    const { agent } = await createUserAgent();
    const space = await createSpace(agent, 'Archived');
    const category = await createCategory(agent, 'expense', 'Archived');
    const budget = await createBudget(agent, {
      spaceId: space.id, categoryId: category.id, month: '2051-01', amount: '100.00',
    });
    expect(budget.status).toBe(201);

    const archived = await agent.patch(`/api/spaces/${space.id}/archive`);
    expect(archived.status).toBe(200);

    const creation = await createBudget(agent, {
      spaceId: space.id, categoryId: category.id, month: '2051-02', amount: '150.00',
    });
    expect(creation.status).toBe(400);
    expect(creation.body.message).toMatch(/archived spaces/i);

    const update = await agent.put(`/api/budgets/${budget.body.budget.id}`).send({ amount: '200.00' });
    expect(update.status).toBe(400);
    expect(update.body.message).toMatch(/archived spaces/i);

    const stillPresent = await agent.get(`/api/budgets/${budget.body.budget.id}`);
    expect(stillPresent.status).toBe(200);
    expect(stillPresent.body.budget).toMatchObject({ amount: '100.00', space_status: 'archived' });
    expect((await agent.get('/api/budgets')).body.pagination.total).toBe(1);
  });

  it('prevents another user from reading, updating, or deleting a budget', async () => {
    const owner = await createUserAgent();
    const otherUser = await createUserAgent();
    const space = await createSpace(owner.agent, 'Cross User');
    const category = await createCategory(owner.agent, 'expense', 'Cross User');
    const budget = await createBudget(owner.agent, {
      spaceId: space.id, categoryId: category.id, month: '2052-01', amount: '75.00',
    });
    expect(budget.status).toBe(201);

    const budgetId = budget.body.budget.id;
    expect((await otherUser.agent.get(`/api/budgets/${budgetId}`)).status).toBe(404);
    expect((await otherUser.agent.put(`/api/budgets/${budgetId}`).send({ amount: '99.00' })).status).toBe(404);
    expect((await otherUser.agent.delete(`/api/budgets/${budgetId}`)).status).toBe(404);

    const ownerView = await owner.agent.get(`/api/budgets/${budgetId}`);
    expect(ownerView.status).toBe(200);
    expect(ownerView.body.budget.amount).toBe('75.00');
  });
}, 30_000);
