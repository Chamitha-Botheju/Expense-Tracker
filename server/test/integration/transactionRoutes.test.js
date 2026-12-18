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

describe('transaction routes (PostgreSQL integration)', () => {
  let app;
  let appPool;
  let testPool;
  let usersCreatedByTest = [];

  beforeAll(async () => {
    // Run the local/test database guard before importing modules that create the app pool.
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

  async function createSpace(agent, suffix) {
    const response = await agent.post('/api/spaces').send({
      name: `Integration ${suffix} ${Date.now()}`,
      space_type: 'savings',
    });
    expect(response.status).toBe(201);
    return response.body.space;
  }

  async function createCategory(agent, type, suffix) {
    const response = await agent.post('/api/categories').send({
      name: `Integration ${suffix} ${Date.now()}`,
      type,
    });
    expect(response.status).toBe(201);
    return response.body.category;
  }

  async function createTransaction(agent, input) {
    return agent.post('/api/transactions').send({
      transaction_date: currentColomboDate(),
      ...input,
    });
  }

  async function getSpaceBalance(agent, spaceId) {
    const response = await agent.get(`/api/spaces/${spaceId}`);
    expect(response.status).toBe(200);
    return response.body.space.balance;
  }

  it('creates income, expense, and transfer transactions and reflects their balances', async () => {
    const { agent } = await createUserAgent();
    const source = await createSpace(agent, 'source');
    const destination = await createSpace(agent, 'destination');
    const incomeCategory = await createCategory(agent, 'income', 'income');
    const expenseCategory = await createCategory(agent, 'expense', 'expense');

    for (const [space, amount] of [[source, '1000.00'], [destination, '300.00']]) {
      const opening = await createTransaction(agent, {
        type: 'opening_balance',
        to_space_id: space.id,
        amount,
        description: 'Integration opening balance',
      });
      expect(opening.status).toBe(201);
    }

    const income = await createTransaction(agent, {
      type: 'income',
      to_space_id: source.id,
      category_id: incomeCategory.id,
      amount: '100.00',
      description: 'Integration income',
    });
    expect(income.status).toBe(201);
    expect(income.body.transaction).toMatchObject({
      type: 'income',
      to_space_id: source.id,
      amount: '100.00',
      category_name: incomeCategory.name,
    });

    const expense = await createTransaction(agent, {
      type: 'expense',
      from_space_id: source.id,
      category_id: expenseCategory.id,
      amount: '50.00',
      description: 'Integration expense',
    });
    expect(expense.status).toBe(201);
    expect(expense.body.transaction.type).toBe('expense');

    const transfer = await createTransaction(agent, {
      type: 'transfer',
      from_space_id: source.id,
      to_space_id: destination.id,
      category_id: null,
      amount: '125.00',
      description: 'Integration transfer',
    });
    expect(transfer.status).toBe(201);
    expect(transfer.body.transaction.type).toBe('transfer');
    expect(transfer.body.transaction.category_id).toBeNull();

    expect(await getSpaceBalance(agent, source.id)).toBe('925.00');
    expect(await getSpaceBalance(agent, destination.id)).toBe('425.00');

    const dashboard = await agent.get('/api/dashboard/summary');
    expect(dashboard.status).toBe(200);
    expect(dashboard.body.totals).toMatchObject({
      monthly_income: '100.00',
      monthly_expenses: '50.00',
    });
  });

  it('retrieves transactions with type filters and stable pagination metadata', async () => {
    const { agent } = await createUserAgent();
    const space = await createSpace(agent, 'pagination');
    const category = await createCategory(agent, 'expense', 'page');

    for (const amount of ['15.00', '25.00', '35.00']) {
      const created = await createTransaction(agent, {
        type: 'expense',
        from_space_id: space.id,
        category_id: category.id,
        amount,
        description: `Page ${amount}`,
      });
      expect(created.status).toBe(201);
    }

    const pageOne = await agent
      .get('/api/transactions')
      .query({ type: 'expense', space_id: space.id, sort_by: 'amount', sort_order: 'asc', page: 1, limit: 2 });
    const pageTwo = await agent
      .get('/api/transactions')
      .query({ type: 'expense', space_id: space.id, sort_by: 'amount', sort_order: 'asc', page: 2, limit: 2 });

    expect(pageOne.status).toBe(200);
    expect(pageOne.body.transactions.map(({ amount }) => amount)).toEqual(['15.00', '25.00']);
    expect(pageOne.body.pagination).toMatchObject({ page: 1, limit: 2, total: 3, totalPages: 2 });
    expect(pageTwo.status).toBe(200);
    expect(pageTwo.body.transactions.map(({ amount }) => amount)).toEqual(['35.00']);
  });

  it('updates an expense and deletes it while recalculating the space balance', async () => {
    const { agent } = await createUserAgent();
    const space = await createSpace(agent, 'update-delete');
    const category = await createCategory(agent, 'expense', 'update');
    expect((await createTransaction(agent, {
      type: 'opening_balance', to_space_id: space.id, amount: '1000.00',
    })).status).toBe(201);

    const created = await createTransaction(agent, {
      type: 'expense', from_space_id: space.id, category_id: category.id,
      amount: '100.00', description: 'Before edit',
    });
    expect(created.status).toBe(201);
    expect(await getSpaceBalance(agent, space.id)).toBe('900.00');

    const updated = await agent.put(`/api/transactions/${created.body.transaction.id}`).send({
      amount: '140.00', description: 'After edit',
    });
    expect(updated.status).toBe(200);
    expect(updated.body.transaction).toMatchObject({ amount: '140.00', description: 'After edit' });
    expect(await getSpaceBalance(agent, space.id)).toBe('860.00');

    const deleted = await agent.delete(`/api/transactions/${created.body.transaction.id}`);
    expect(deleted.status).toBe(200);
    expect(deleted.body.transaction.id).toBe(created.body.transaction.id);
    expect(await getSpaceBalance(agent, space.id)).toBe('1000.00');
    expect((await agent.get(`/api/transactions/${created.body.transaction.id}`)).status).toBe(404);
  });

  it('rejects invalid amounts and same-space transfers with validation responses', async () => {
    const { agent } = await createUserAgent();
    const space = await createSpace(agent, 'invalid');
    const category = await createCategory(agent, 'income', 'invalid');

    const invalidAmount = await createTransaction(agent, {
      type: 'income', to_space_id: space.id, category_id: category.id, amount: '0',
    });
    expect(invalidAmount.status).toBe(400);
    expect(invalidAmount.body).toMatchObject({ status: 'error' });
    expect(invalidAmount.body.message).toMatch(/greater than zero/i);

    const sameSpaceTransfer = await createTransaction(agent, {
      type: 'transfer', from_space_id: space.id, to_space_id: space.id,
      category_id: null, amount: '10.00',
    });
    expect(sameSpaceTransfer.status).toBe(400);
    expect(sameSpaceTransfer.body.message).toMatch(/different/i);

    const list = await agent.get('/api/transactions');
    expect(list.body.pagination.total).toBe(0);
  });

  it('rejects creation and updates involving archived spaces without partial changes', async () => {
    const { agent } = await createUserAgent();
    const source = await createSpace(agent, 'archived-source');
    const destination = await createSpace(agent, 'archived-destination');
    const incomeCategory = await createCategory(agent, 'income', 'archived');

    const existing = await createTransaction(agent, {
      type: 'income', to_space_id: source.id, category_id: incomeCategory.id,
      amount: '80.00', description: 'Active transaction',
    });
    expect(existing.status).toBe(201);

    const archived = await agent.patch(`/api/spaces/${destination.id}/archive`);
    expect(archived.status).toBe(200);

    const createAgainstArchived = await createTransaction(agent, {
      type: 'income', to_space_id: destination.id, category_id: incomeCategory.id,
      amount: '20.00', description: 'Must roll back',
    });
    expect(createAgainstArchived.status).toBe(400);
    expect(createAgainstArchived.body.message).toMatch(/archived spaces/i);

    const updateIntoArchived = await agent.put(`/api/transactions/${existing.body.transaction.id}`).send({
      to_space_id: destination.id,
    });
    expect(updateIntoArchived.status).toBe(400);
    expect(updateIntoArchived.body.message).toMatch(/archived spaces/i);

    const stillExisting = await agent.get(`/api/transactions/${existing.body.transaction.id}`);
    expect(stillExisting.status).toBe(200);
    expect(stillExisting.body.transaction.to_space_id).toBe(source.id);
    expect((await agent.get('/api/transactions')).body.pagination.total).toBe(1);
    expect(await getSpaceBalance(agent, source.id)).toBe('80.00');
  });

  it('rolls back a transaction when category business validation fails after locks are acquired', async () => {
    const { agent } = await createUserAgent();
    const space = await createSpace(agent, 'rollback');
    const incomeCategory = await createCategory(agent, 'income', 'rollback');
    expect((await createTransaction(agent, {
      type: 'opening_balance', to_space_id: space.id, amount: '250.00',
    })).status).toBe(201);

    const failed = await createTransaction(agent, {
      type: 'expense', from_space_id: space.id, category_id: incomeCategory.id,
      amount: '40.00', description: 'Wrong category type',
    });
    expect(failed.status).toBe(400);
    expect(failed.body.message).toMatch(/category type must be expense/i);
    expect((await agent.get('/api/transactions')).body.pagination.total).toBe(1);
    expect(await getSpaceBalance(agent, space.id)).toBe('250.00');
  });

  it('prevents another user from reading, updating, or deleting a transaction', async () => {
    const owner = await createUserAgent();
    const otherUser = await createUserAgent();
    const space = await createSpace(owner.agent, 'private');
    const category = await createCategory(owner.agent, 'income', 'private');
    const created = await createTransaction(owner.agent, {
      type: 'income', to_space_id: space.id, category_id: category.id,
      amount: '55.00', description: 'Private integration transaction',
    });
    expect(created.status).toBe(201);

    const transactionId = created.body.transaction.id;
    expect((await otherUser.agent.get(`/api/transactions/${transactionId}`)).status).toBe(404);
    expect((await otherUser.agent.put(`/api/transactions/${transactionId}`).send({ amount: '99.00' })).status).toBe(404);
    expect((await otherUser.agent.delete(`/api/transactions/${transactionId}`)).status).toBe(404);

    const ownerRecord = await owner.agent.get(`/api/transactions/${transactionId}`);
    expect(ownerRecord.status).toBe(200);
    expect(ownerRecord.body.transaction.amount).toBe('55.00');
  });
}, 30_000);
