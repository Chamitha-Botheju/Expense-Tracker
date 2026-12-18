import request from 'supertest';

export function createTestRequest(app) {
  return request(app);
}

export function createTestAgent(app) {
  return request.agent(app);
}
