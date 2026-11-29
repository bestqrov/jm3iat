const request = require('supertest');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const app = require('../server');
const prisma = require('../config/database');
const { cleanDb } = require('./helpers/db');

beforeEach(cleanDb);
const H = (t) => ({ Authorization: `Bearer ${t}` });

async function superAdmin() {
  await prisma.user.create({ data: { email: 'sa@x.ma', password: await bcrypt.hash('Admin12345', 12), name: 'SA', role: 'SUPER_ADMIN' } });
  return (await request(app).post('/api/auth/login').send({ email: 'sa@x.ma', password: 'Admin12345' })).body.token;
}
async function registerWithCode(code, n) {
  const r = await request(app).post('/api/auth/register').send({
    orgName: `جمعية ${n}`, orgEmail: `o${n}@x.ma`, adminName: 'a', adminEmail: `a${n}@x.ma`, password: 'Test12345', promoCode: code,
  });
  expect(r.status).toBe(201);
  return r.body.organization;
}

describe('Partner programme', () => {
  it('commission on payments (20% first, 10% renewals), partner dashboard, payout', async () => {
    const sa = await superAdmin();
    const seller = (await request(app).post('/api/superadmin/promo-sellers').set(H(sa)).send({ name: 'شريك', email: 'p@x.ma', phone: '0600000000' })).body;
    expect(seller.firstRate).toBe(20);
    expect(seller.passwordHash).toBeUndefined();
    await request(app).post('/api/superadmin/promo-codes').set(H(sa)).send({ code: 'PART1', discountType: 'PERCENTAGE', discountValue: 10, sellerId: seller.id });

    const org = await registerWithCode('PART1', 1);
    const usage = await prisma.promoCodeUsage.findFirst({ where: { organizationId: org.id } });
    expect(usage.commissionAmount).toBe(0); // signing up earns nothing

    const p1 = (await request(app).post('/api/superadmin/payments').set(H(sa)).send({ organizationId: org.id, amount: 1200 })).body;
    expect(p1.partnerCommission.amount).toBe(240);
    expect(p1.partnerCommission.type).toBe('FIRST');
    const p2 = (await request(app).post('/api/superadmin/payments').set(H(sa)).send({ organizationId: org.id, amount: 1200 })).body;
    expect(p2.partnerCommission.amount).toBe(120);
    expect(p2.partnerCommission.type).toBe('RENEWAL');

    // partner sets a password from the invitation and logs in
    const token = 'b'.repeat(64);
    await prisma.promoSeller.update({ where: { id: seller.id }, data: {
      resetTokenHash: crypto.createHash('sha256').update(token).digest('hex'), resetTokenExpires: new Date(Date.now() + 60000) } });
    expect((await request(app).post('/api/partner/set-password').send({ token, password: 'Partner123' })).status).toBe(200);
    const login = await request(app).post('/api/partner/login').send({ email: 'p@x.ma', password: 'Partner123' });
    expect(login.status).toBe(200);
    const pt = login.body.token;

    const sum = (await request(app).get('/api/partner/summary').set(H(pt))).body;
    expect(sum.referrals).toBe(1);
    expect(sum.earned).toBe(360);
    const refs = (await request(app).get('/api/partner/referrals').set(H(pt))).body;
    expect(refs[0].orgName).toBe('جمعية 1');
    expect(refs[0].commissionTotal).toBe(360);
    const me = (await request(app).get('/api/partner/me').set(H(pt))).body;
    expect(me.codes[0].signupUrl).toMatch(/register\?promo=PART1/);

    // partner token cannot open the organization app, and user tokens cannot open the partner area
    expect((await request(app).get('/api/members').set(H(pt))).status).toBe(401);
    expect((await request(app).get('/api/partner/summary').set(H(sa))).status).toBe(401);

    // super admin pays the partner
    const payout = (await request(app).post(`/api/superadmin/promo-sellers/${seller.id}/payouts`).set(H(sa)).send({ reference: 'VIR-1' })).body;
    expect(payout.amount).toBe(360);
    const after = (await request(app).get('/api/partner/summary').set(H(pt))).body;
    expect(after.earned).toBe(0);
    expect(after.paid).toBe(360);
    expect((await request(app).get('/api/partner/payouts').set(H(pt))).body[0].reference).toBe('VIR-1');
  });

  it('deleting an unpaid payment cancels its commission; wrong password refused', async () => {
    const sa = await superAdmin();
    const seller = (await request(app).post('/api/superadmin/promo-sellers').set(H(sa)).send({ name: 's', email: 's@x.ma', phone: '06', firstRate: 30 })).body;
    await request(app).post('/api/superadmin/promo-codes').set(H(sa)).send({ code: 'S2', discountType: 'PERCENTAGE', discountValue: 5, sellerId: seller.id });
    const org = await registerWithCode('S2', 2);
    const p = (await request(app).post('/api/superadmin/payments').set(H(sa)).send({ organizationId: org.id, amount: 100 })).body;
    expect(p.partnerCommission.amount).toBe(30);
    await request(app).delete(`/api/superadmin/payments/${p.id}`).set(H(sa));
    expect(await prisma.partnerCommission.count()).toBe(0);
    expect((await request(app).post('/api/partner/login').send({ email: 's@x.ma', password: 'whatever1' })).status).toBe(401);
  });
});

describe('Public packs', () => {
  it('lists active packs with prices only, without auth', async () => {
    await prisma.pack.create({ data: { name: 'X', price: 77, assocType: 'REGULAR', billingCycle: 'MONTHLY' } });
    await prisma.pack.create({ data: { name: 'Off', price: 1, assocType: 'WATER', isActive: false } });
    const r = await request(app).get('/api/public/packs');
    expect(r.status).toBe(200);
    expect(r.body).toEqual([{ assocType: 'REGULAR', billingCycle: 'MONTHLY', price: 77, currency: 'MAD', name: 'X', nameAr: null }]);
  });
});
