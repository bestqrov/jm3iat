const request = require('supertest');
const bcrypt = require('bcryptjs');
const app = require('../server');
const prisma = require('../config/database');
const { cleanDb } = require('./helpers/db');
const { createOrg } = require('./helpers/factories');

beforeEach(cleanDb);
const H = (t) => ({ Authorization: `Bearer ${t}` });

describe('Setup assistant', () => {
  it('ticks steps from data, finishes only when complete, then alerts the super admin', async () => {
    const A = await createOrg();
    const h = H(A.token);
    let o = (await request(app).get('/api/onboarding').set(h)).body;
    expect(o.eligible).toBe(true);
    expect(o.completed).toBe(false);
    expect(o.steps.map((s) => s.key)).toEqual(['profile', 'bureau', 'members', 'fee']);
    expect((await request(app).post('/api/onboarding/complete').set(h)).status).toBe(400);

    await prisma.organization.update({ where: { id: A.org.id }, data: { address: 'شارع 1', city: 'تيزنيت', membershipFee: 100 } });
    for (const [name, role] of [['ر', 'PRESIDENT'], ['أ', 'TREASURER'], ['ك', 'SECRETARY'], ['ع1', 'MEMBER'], ['ع2', 'MEMBER']]) {
      await request(app).post('/api/members').set(h).send({ name, role });
    }
    o = (await request(app).get('/api/onboarding').set(h)).body;
    expect(o.doneCount).toBe(o.steps.length);
    expect((await request(app).post('/api/onboarding/complete').set(h)).status).toBe(200);
    expect((await request(app).get('/api/onboarding').set(h)).body.completed).toBe(true);

    await prisma.user.create({ data: { email: 'sa@x.ma', password: await bcrypt.hash('Admin12345', 12), name: 'SA', role: 'SUPER_ADMIN' } });
    const sa = (await request(app).post('/api/auth/login').send({ email: 'sa@x.ma', password: 'Admin12345' })).body.token;
    const alerts = (await request(app).get('/api/superadmin/alerts?unread=1').set(H(sa))).body;
    expect(alerts.unread).toBe(1);
    const a = alerts.alerts[0];
    expect(a.data.kind).toBe('ASSOC');
    expect(a.data.phone).toBeTruthy();
    expect(a.data.trialEndsAt).toBeTruthy();
    expect(a.data.partner).toBeNull();
    // completing twice does not alert twice
    await request(app).post('/api/onboarding/complete').set(h);
    expect((await request(app).get('/api/superadmin/alerts').set(H(sa))).body.alerts).toHaveLength(1);
  });

  it('cooperatives get the share-value step instead of the fee', async () => {
    const r = await request(app).post('/api/auth/register').send({ orgName: 'تعاونية', orgEmail: 'c@x.ma', adminName: 'a', adminEmail: 'ca@x.ma', password: 'Test12345', signupAs: 'COOPERATIVE', modules: ['PRODUCTIVE'] });
    const o = (await request(app).get('/api/onboarding').set(H(r.body.token))).body;
    expect(o.isCoop).toBe(true);
    expect(o.steps.map((s) => s.key)).toContain('capital');
    expect(o.steps.map((s) => s.key)).not.toContain('fee');
  });
});
