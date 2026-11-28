const request = require('supertest');
const app = require('../server');
const { cleanDb } = require('./helpers/db');
const { createOrg } = require('./helpers/factories');

beforeEach(cleanDb);

describe('Marketing is platform-only', () => {
  it('an organization ADMIN cannot list, send or delete campaigns', async () => {
    const { token } = await createOrg();
    const h = { Authorization: `Bearer ${token}` };
    expect((await request(app).get('/api/marketing/campaigns').set(h)).status).toBe(403);
    expect((await request(app).post('/api/marketing/send').set(h).send({})).status).toBe(403);
    expect((await request(app).delete('/api/marketing/campaigns/507f1f77bcf86cd799439011').set(h)).status).toBe(403);
    expect((await request(app).get('/api/marketing/organizations').set(h)).status).toBe(403);
  });
});
