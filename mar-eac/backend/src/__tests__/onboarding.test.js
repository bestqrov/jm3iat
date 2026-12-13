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
    for (const [name, role] of [['أ', 'TREASURER'], ['ك', 'SECRETARY'], ['ع1', 'MEMBER'], ['ع2', 'MEMBER'], ['ع3', 'MEMBER']]) {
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

describe('Registration fills the bureau and both profiles', () => {
  it('the registering admin becomes the president; Arabic name/region are stored', async () => {
    const r = await request(app).post('/api/auth/register').send({ orgName: 'تعاونية إمدوكال', orgEmail: 'i@x.ma', adminName: 'أحمد', adminEmail: 'ah@x.ma', password: 'Test12345', orgCity: 'agadir', orgRegion: 'سوس-ماسة', orgPhone: '0612000000' });
    expect(r.status).toBe(201);
    const org = await prisma.organization.findUnique({ where: { id: r.body.organization.id } });
    expect(org.nameAr).toBe('تعاونية إمدوكال');
    expect(org.region).toBe('Souss-Massa');
    expect(org.regionAr).toBe('سوس-ماسة');
    const pres = await prisma.member.findFirst({ where: { organizationId: org.id, role: 'PRESIDENT' } });
    expect(pres.name).toBe('أحمد');
    expect(pres.email).toBe('ah@x.ma');
  });
});

describe('"Complete" buttons lead to the missing field', () => {
  const link = (steps, key) => steps.find((s) => s.key === key).link;

  it('profile link names only what is missing, and the Arabic fields count', async () => {
    const A = await createOrg();
    const h = H(A.token);
    await prisma.organization.update({ where: { id: A.org.id }, data: { phone: null, city: null, address: null, cityAr: 'تيزنيت' } });
    let o = (await request(app).get('/api/onboarding').set(h)).body;
    expect(link(o.steps, 'profile')).toBe('/settings?focus=phone,address');
    await request(app).put('/api/auth/organization').set(h).send({ phone: '0612000000', addressAr: 'شارع 1' });
    o = (await request(app).get('/api/onboarding').set(h)).body;
    expect(o.steps.find((s) => s.key === 'profile').done).toBe(true);
  });
});

describe('boardLink', () => {
  const { boardLink } = require('../utils/setupLinks');
  const p = { id: 'p', role: 'PRESIDENT', cin: 'A1', gender: 'M' };
  it('targets the missing role, then the CIN, then the gender, then a new member', () => {
    expect(boardLink([], ['PRESIDENT'], false)).toBe('/administratifs?add=1&role=PRESIDENT&focus=memberName');
    expect(boardLink([{ ...p, cin: null }], ['PRESIDENT'], false)).toBe('/administratifs?edit=p&focus=memberCin');
    expect(boardLink([{ ...p, gender: null }], ['PRESIDENT'], false)).toBe('/administratifs?edit=p&focus=memberGender');
    expect(boardLink([p], ['PRESIDENT'], false)).toBe('/administratifs?add=1&role=ADVISOR&focus=memberName');
  });
});
