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

describe('financial space routes (PostgreSQL integration)', () => {
  let app;
  let appPool;
  let testPool;
  let usersCreatedByTest = [];

  beforeAll(async () => {
    // Validate the disposable database before importing app modules that create a pool.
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
    const response = await registerTestUser(agent, user);
    expect(response.status).toBe(200);
    return { user, agent };
  }

  async function createSpace(agent, name, extra = {}) {
    const response = await agent.post('/api/spaces').send({
      name,
      space_type: 'savings',
      ...extra,
    });
    return response;
  }

  async function createCategory(agent, name, type = 'expense') {
    const response = await agent.post('/api/categories').send({ name, type });
    expect(response.status).toBe(201);
    return response.body.category;
  }

  async function createTransaction(agent, transaction) {
    return agent.post('/api/transactions').send({
      transaction_date: currentColomboDate(),
      ...transaction,
    });
  }

  async function getSpace(agent, spaceId) {
    const response = await agent.get(`/api/spaces/${spaceId}`);
    expect(response.status).toBe(200);
    return response.body.space;
  }

  async function getDefaultSpace(agent) {
    const response = await agent.get('/api/spaces');
    expect(response.status).toBe(200);
    const space = response.body.spaces.find(({ is_default }) => is_default);
    expect(space).toBeTruthy();
    return space;
  }

  it('lists and retrieves spaces and creates a custom financial space', async () => {
    const { agent } = await createUserAgent();
    const listBefore = await agent.get('/api/spaces');
    expect(listBefore.status).toBe(200);
    expect(listBefore.body.spaces).toHaveLength(1);
    expect(listBefore.body.spaces[0]).toMatchObject({
      name: 'General Finances',
      is_default: true,
      status: 'active',
      currency_code: 'LKR',
      balance: '0.00',
    });

    const created = await createSpace(agent, 'Holiday Savings', {
      description: 'A temporary test savings space',
    });
    expect(created.status).toBe(201);
    expect(created.body.space).toMatchObject({
      name: 'Holiday Savings',
      description: 'A temporary test savings space',
      space_type: 'savings',
      is_default: false,
      status: 'active',
      currency_code: 'LKR',
      balance: '0.00',
    });

    const listAfter = await agent.get('/api/spaces?status=active');
    expect(listAfter.status).toBe(200);
    expect(listAfter.body.spaces.map(({ id }) => id)).toContain(created.body.space.id);

    const retrieved = await agent.get(`/api/spaces/${created.body.space.id}`);
    expect(retrieved.status).toBe(200);
    expect(retrieved.body.space.id).toBe(created.body.space.id);
  });

  it('updates permitted fields and rejects duplicate names case-insensitively', async () => {
    const { agent } = await createUserAgent();
    const first = await createSpace(agent, 'Travel Fund');
    const second = await createSpace(agent, 'Emergency Fund');
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);

    const updated = await agent.put(`/api/spaces/${first.body.space.id}`).send({
      name: 'Travel Savings',
      description: 'Updated integration description',
      space_type: 'project',
    });
    expect(updated.status).toBe(200);
    expect(updated.body.space).toMatchObject({
      name: 'Travel Savings',
      description: 'Updated integration description',
      space_type: 'project',
    });

    const duplicateCreate = await createSpace(agent, 'travel savings');
    expect(duplicateCreate.status).toBe(409);
    expect(duplicateCreate.body.message).toMatch(/already exists/i);

    const duplicateRename = await agent.put(`/api/spaces/${second.body.space.id}`).send({
      name: 'TRAVEL SAVINGS',
    });
    expect(duplicateRename.status).toBe(409);
    expect(duplicateRename.body.message).toMatch(/already exists/i);
    expect((await getSpace(agent, second.body.space.id)).name).toBe('Emergency Fund');
  });

  it('archives and restores a custom space and blocks transaction and budget writes while archived', async () => {
    const { agent } = await createUserAgent();
    const space = (await createSpace(agent, 'Archived Space')).body.space;
    const expenseCategory = await createCategory(agent, 'Archived Budget Category');
    const budget = await agent.post('/api/budgets').send({
      space_id: space.id,
      category_id: expenseCategory.id,
      month: '2040-01',
      amount: '300.00',
    });
    expect(budget.status).toBe(201);

    const archived = await agent.patch(`/api/spaces/${space.id}/archive`);
    expect(archived.status).toBe(200);
    expect(archived.body.space.status).toBe('archived');
    expect((await agent.get('/api/spaces?status=archived')).body.spaces.map(({ id }) => id)).toContain(space.id);

    const transactionWrite = await createTransaction(agent, {
      type: 'opening_balance', to_space_id: space.id, amount: '50.00',
    });
    expect(transactionWrite.status).toBe(400);
    expect(transactionWrite.body.message).toMatch(/archived spaces/i);

    const budgetWrite = await agent.post('/api/budgets').send({
      space_id: space.id,
      category_id: expenseCategory.id,
      month: '2040-02',
      amount: '100.00',
    });
    expect(budgetWrite.status).toBe(400);
    expect(budgetWrite.body.message).toMatch(/archived spaces/i);

    const budgetUpdate = await agent.put(`/api/budgets/${budget.body.budget.id}`).send({ amount: '350.00' });
    expect(budgetUpdate.status).toBe(400);
    expect(budgetUpdate.body.message).toMatch(/archived spaces/i);

    const restored = await agent.patch(`/api/spaces/${space.id}/restore`);
    expect(restored.status).toBe(200);
    expect(restored.body.space.status).toBe('active');
    expect((await agent.get('/api/spaces?status=active')).body.spaces.map(({ id }) => id)).toContain(space.id);
  });

  it('protects the default General Finances space from rename, archive, and deletion', async () => {
    const { agent } = await createUserAgent();
    const defaultSpace = await getDefaultSpace(agent);

    const renamed = await agent.put(`/api/spaces/${defaultSpace.id}`).send({ name: 'Renamed Default' });
    expect(renamed.status).toBe(400);
    expect(renamed.body.message).toMatch(/cannot be renamed/i);

    const archived = await agent.patch(`/api/spaces/${defaultSpace.id}/archive`);
    expect(archived.status).toBe(400);
    expect(archived.body.message).toMatch(/cannot be archived/i);

    const deleted = await agent.delete(`/api/spaces/${defaultSpace.id}`);
    expect(deleted.status).toBe(400);
    expect(deleted.body.message).toMatch(/cannot be deleted/i);
    expect((await getSpace(agent, defaultSpace.id)).name).toBe('General Finances');
  });

  it('transfers a positive remaining balance to General Finances and preserves history after soft deletion', async () => {
    const { agent } = await createUserAgent();
    const defaultSpace = await getDefaultSpace(agent);
    const space = (await createSpace(agent, 'Positive Balance Space')).body.space;
    const opening = await createTransaction(agent, {
      type: 'opening_balance',
      to_space_id: space.id,
      amount: '1250.50',
      description: 'Opening history to preserve',
    });
    expect(opening.status).toBe(201);

    const deleted = await agent.delete(`/api/spaces/${space.id}`);
    expect(deleted.status).toBe(200);
    expect(deleted.body.space.deleted_at).toBeTruthy();
    expect(deleted.body.transfers).toHaveLength(1);
    expect(deleted.body.transfers[0]).toMatchObject({
      type: 'transfer',
      from_space_id: space.id,
      to_space_id: defaultSpace.id,
      amount: '1250.50',
    });
    expect(deleted.body.transfers[0].description).toMatch(/generated by deleting financial space/i);

    expect((await getSpace(agent, defaultSpace.id)).balance).toBe('1250.50');
    const activeSpaces = await agent.get('/api/spaces?status=active');
    const archivedSpaces = await agent.get('/api/spaces?status=archived');
    expect(activeSpaces.body.spaces.map(({ id }) => id)).not.toContain(space.id);
    expect(archivedSpaces.body.spaces.map(({ id }) => id)).not.toContain(space.id);

    const history = await agent.get('/api/transactions').query({ space_id: space.id });
    expect(history.status).toBe(200);
    expect(history.body.transactions).toHaveLength(2);
    expect(history.body.transactions.map(({ id }) => id)).toContain(opening.body.transaction.id);
    expect(history.body.transactions.some(({ type }) => type === 'transfer')).toBe(true);
    expect(history.body.transactions.find(({ id }) => id === opening.body.transaction.id).to_space_deleted_at).toBeTruthy();
  });

  it('soft-deletes a zero-balance space without generating a transfer', async () => {
    const { agent } = await createUserAgent();
    const space = (await createSpace(agent, 'Zero Balance Space')).body.space;

    const deleted = await agent.delete(`/api/spaces/${space.id}`);
    expect(deleted.status).toBe(200);
    expect(deleted.body.space.deleted_at).toBeTruthy();
    expect(deleted.body.transfers).toEqual([]);

    const spaces = await agent.get('/api/spaces');
    expect(spaces.body.spaces.map(({ id }) => id)).not.toContain(space.id);
    const byId = await agent.get(`/api/spaces/${space.id}`);
    expect(byId.status).toBe(200);
    expect(byId.body.space.deleted_at).toBeTruthy();
  });

  it('rejects deletion of a negative-balance space without transferring or partially deleting it', async () => {
    const { agent } = await createUserAgent();
    const defaultSpace = await getDefaultSpace(agent);
    const space = (await createSpace(agent, 'Negative Balance Space')).body.space;
    const expenseCategory = await createCategory(agent, 'Negative Balance Expense');
    const opening = await createTransaction(agent, {
      type: 'opening_balance', to_space_id: space.id, amount: '100.00',
    });
    const expense = await createTransaction(agent, {
      type: 'expense', from_space_id: space.id, category_id: expenseCategory.id,
      amount: '130.00', description: 'Creates negative balance for deletion test',
    });
    expect(opening.status).toBe(201);
    expect(expense.status).toBe(201);

    const rejected = await agent.delete(`/api/spaces/${space.id}`);
    expect(rejected.status).toBe(409);
    expect(rejected.body.message).toMatch(/negative balance/i);

    const unchangedSpace = await getSpace(agent, space.id);
    expect(unchangedSpace.deleted_at).toBeNull();
    expect(unchangedSpace.balance).toBe('-30.00');
    expect(await getSpace(agent, defaultSpace.id).then(({ balance }) => balance)).toBe('0.00');
    expect((await agent.get('/api/transactions').query({ space_id: space.id })).body.pagination.total).toBe(2);
  });

  it('deletes an archived positive-balance space and transfers its balance safely', async () => {
    const { agent } = await createUserAgent();
    const defaultSpace = await getDefaultSpace(agent);
    const space = (await createSpace(agent, 'Archived Positive Space')).body.space;
    const opening = await createTransaction(agent, {
      type: 'opening_balance', to_space_id: space.id, amount: '75.25',
    });
    expect(opening.status).toBe(201);
    expect((await agent.patch(`/api/spaces/${space.id}/archive`)).status).toBe(200);

    const deleted = await agent.delete(`/api/spaces/${space.id}`);
    expect(deleted.status).toBe(200);
    expect(deleted.body.space.status).toBe('archived');
    expect(deleted.body.transfers).toHaveLength(1);
    expect(deleted.body.transfers[0]).toMatchObject({
      type: 'transfer', from_space_id: space.id, to_space_id: defaultSpace.id, amount: '75.25',
    });
    expect((await getSpace(agent, defaultSpace.id)).balance).toBe('75.25');
  });

  it('prevents another user from reading, updating, archiving, or deleting a space', async () => {
    const owner = await createUserAgent();
    const otherUser = await createUserAgent();
    const space = (await createSpace(owner.agent, 'Private Space')).body.space;

    expect((await otherUser.agent.get(`/api/spaces/${space.id}`)).status).toBe(404);
    expect((await otherUser.agent.put(`/api/spaces/${space.id}`).send({ name: 'Hijack' })).status).toBe(404);
    expect((await otherUser.agent.patch(`/api/spaces/${space.id}/archive`)).status).toBe(404);
    expect((await otherUser.agent.delete(`/api/spaces/${space.id}`)).status).toBe(404);

    const ownerView = await getSpace(owner.agent, space.id);
    expect(ownerView.name).toBe('Private Space');
    expect(ownerView.status).toBe('active');
    expect(ownerView.deleted_at).toBeNull();
  });
}, 30_000);
