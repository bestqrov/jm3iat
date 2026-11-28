const request = require('supertest');
const app = require('../server');
const prisma = require('../config/database');
const { cleanDb } = require('./helpers/db');
const { createOrg } = require('./helpers/factories');

beforeEach(cleanDb);
const H = (t) => ({ Authorization: `Bearer ${t}` });

describe('Bad input returns 4xx with a readable message, never 500', () => {
  it('malformed ids and missing fields', async () => {
    const A = await createOrg();
    await prisma.organization.update({ where: { id: A.org.id }, data: { modules: ['COOP', 'PROJECTS'] } });
    const h = H(A.token);
    const r1 = await request(app).put('/api/coop/products/not-an-id').set(h).send({ name: 'x' });
    expect(r1.status).toBeGreaterThanOrEqual(400); expect(r1.status).toBeLessThan(500);
    const r2 = await request(app).post('/api/coop/board-meetings').set(h).send({});
    expect(r2.status).toBe(400); expect(r2.body.messageAr).toBeTruthy();
    const r3 = await request(app).post('/api/coop/projects').set(h).send({});
    expect(r3.status).toBe(400);
    const r4 = await request(app).post('/api/coop/movements').set(h).send({ productId: 'x', type: 'IN', quantity: 'abc' });
    expect(r4.status).toBe(400);
    const r5 = await request(app).post('/api/recurring').set(h).send({ description: 'x', amount: -1 });
    expect(r5.status).toBe(400);
  });

  it('server errors do not leak internal messages', async () => {
    const A = await createOrg();
    await prisma.organization.update({ where: { id: A.org.id }, data: { modules: ['COOP'] } });
    const r = await request(app).delete('/api/coop/sales/zzz').set(H(A.token));
    expect(JSON.stringify(r.body)).not.toMatch(/prisma|invocation|ObjectId/i);
  });
});
