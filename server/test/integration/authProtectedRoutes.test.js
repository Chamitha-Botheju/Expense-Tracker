import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { configureTestDatabaseEnvironment } from '../../src/config/testDatabase.js';
import { cleanupCreatedTestUsers, connectToGuardedTestDatabase } from '../helpers/database.js';
import {
  createUniqueTestUser,
  getTestSession,
  registerTestUser,
  signInTestUser,
  signOutTestUser,
} from '../helpers/auth.js';
import { createTestAgent, createTestRequest } from '../helpers/requests.js';

const protectedGetRoutes = [
  '/api/me',
  '/api/categories',
  '/api/spaces',
  '/api/transactions',
  '/api/budgets',
  '/api/dashboard/summary',
  '/api/dashboard/trends',
];

describe('authentication and protected routes (PostgreSQL integration)', () => {
  let app;
  let appPool;
  let testPool;
  let usersCreatedByTest = [];

  beforeAll(async () => {
    // Validate TEST_DATABASE_URL and suppress dotenv loading before importing
    // app/auth/db modules, which initialize the production-shaped pg pool.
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

  it('serves the public health endpoint', async () => {
    const response = await createTestRequest(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: 'ok',
      service: 'spendwise-api',
    });
    expect(Number.isNaN(Date.parse(response.body.timestamp))).toBe(false);
  });

  it('reports database connectivity from the public database health endpoint', async () => {
    const response = await createTestRequest(app).get('/api/health/db');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: 'ok',
      database: 'connected',
    });
    expect(response.body).not.toHaveProperty('databaseName');
  });

  it.each(protectedGetRoutes)(
    'returns 401 for unauthenticated GET %s',
    async (route) => {
      const response = await createTestRequest(app).get(route);

      expect(response.status).toBe(401);
      expect(response.body).toMatchObject({
        status: 'error',
        message: 'Authentication required',
      });
    }
  );

  it('registers a user and allows that user to log in with a real session', async () => {
    const user = createUniqueTestUser();
    usersCreatedByTest.push(user);

    const registrationAgent = createTestAgent(app);
    const registration = await registerTestUser(registrationAgent, user);
    expect(registration.status).toBe(200);

    const loginAgent = createTestAgent(app);
    const login = await signInTestUser(loginAgent, user);
    expect(login.status).toBe(200);

    const protectedResponse = await loginAgent.get('/api/me');
    expect(protectedResponse.status).toBe(200);
    expect(protectedResponse.body.user.email).toBe(user.email);
  });

  it('retrieves the authenticated Better Auth session', async () => {
    const user = createUniqueTestUser();
    usersCreatedByTest.push(user);

    const agent = createTestAgent(app);
    const registration = await registerTestUser(agent, user);
    expect(registration.status).toBe(200);

    const sessionResponse = await getTestSession(agent);
    expect(sessionResponse.status).toBe(200);
    expect(sessionResponse.body.user.email).toBe(user.email);
    expect(sessionResponse.body.session).toBeTruthy();
  });

  it('logs out and invalidates the session for protected requests', async () => {
    const user = createUniqueTestUser();
    usersCreatedByTest.push(user);

    const agent = createTestAgent(app);
    const registration = await registerTestUser(agent, user);
    expect(registration.status).toBe(200);

    const signedOut = await signOutTestUser(agent);
    expect(signedOut.status).toBe(200);

    const sessionAfterLogout = await getTestSession(agent);
    expect(sessionAfterLogout.status).toBe(200);
    expect(sessionAfterLogout.body).toBeNull();

    const protectedResponse = await agent.get('/api/me');
    expect(protectedResponse.status).toBe(401);
  });
}, 30_000);
