import { randomUUID } from 'node:crypto';

export function createUniqueTestUser() {
  const id = randomUUID();
  return {
    name: 'SpendWise Integration Test',
    email: `spendwise-integration-${id}@example.test`,
    password: `Test-${randomUUID()}-Aa1!`,
  };
}

export function registerTestUser(agent, user) {
  return agent.post('/api/auth/sign-up/email').send(user);
}

export function signInTestUser(agent, user) {
  return agent
    .post('/api/auth/sign-in/email')
    .send({ email: user.email, password: user.password });
}

export function getTestSession(agent) {
  return agent.get('/api/auth/get-session');
}

export function signOutTestUser(agent) {
  return agent.post('/api/auth/sign-out');
}
