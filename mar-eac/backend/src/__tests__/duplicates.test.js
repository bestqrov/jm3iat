const request = require('supertest');
const app = require('../server');
const prisma = require('../config/database');
const { cleanDb } = require('./helpers/db');
const { createOrg } = require('./helpers/factories');
const { nameKey, phoneKey } = require('../utils/duplicates');

beforeEach(cleanDb);
const H = (t) => ({ Authorization: `Bearer ${t}` });
const reg = (o) => request(app).post('/api/auth/register').send({ adminName: 'a', password: 'Test12345', ...o });

describe('No duplicates', () => {
  it('normalizes names and phones', () => {
    expect(nameKey('تعاونيّة  الغلة الذهبية')).toBe(nameKey('تعاونيه الغله الذهبيه'));
    expect(nameKey('Coopérative Azro')).toBe(nameKey('cooperative  azro'));
    expect(phoneKey('+212 6 61 22 33 44')).toBe(phoneKey('0661223344'));
  });

  it('refuses registering the same organization twice', async () => {
    expect((await reg({ orgName: 'تعاونية الغلة الذهبية', orgEmail: 'a@x.ma', adminEmail: 'aa@x.ma', orgPhone: '0661223344' })).status).toBe(201);
    const sameName = await reg({ orgName: 'تعاونيه الغله الذهبيه', orgEmail: 'b@x.ma', adminEmail: 'bb@x.ma' });
    expect(sameName.status).toBe(409);
    expect(sameName.body.messageAr).toBeTruthy();
    expect((await reg({ orgName: 'أخرى', orgEmail: 'c@x.ma', adminEmail: 'cc@x.ma', orgPhone: '+212661223344' })).status).toBe(409);
    expect((await reg({ orgName: 'ثالثة', orgEmail: 'A@X.MA', adminEmail: 'dd@x.ma' })).status).toBe(409);
    expect((await reg({ orgName: 'رابعة', orgEmail: 'e@x.ma', adminEmail: 'AA@x.ma' })).status).toBe(409);
  });

  it('login is case-insensitive on email', async () => {
    const { user } = await createOrg();
    expect((await request(app).post('/api/auth/login').send({ email: user.email.toUpperCase(), password: 'Test1234!' })).status).toBe(200);
  });

  it('refuses duplicate members, products, clients and meters inside an organization', async () => {
    const A = await createOrg();
    await prisma.organization.update({ where: { id: A.org.id }, data: { modules: ['COOP', 'WATER'] } });
    const h = H(A.token);
    expect((await request(app).post('/api/members').set(h).send({ name: 'سعيد العلوي', phone: '0611111111' })).status).toBe(201);
    expect((await request(app).post('/api/members').set(h).send({ name: 'سعيد  العلوي' })).status).toBe(409);
    expect((await request(app).post('/api/members').set(h).send({ name: 'آخر', phone: '+212611111111' })).status).toBe(409);
    expect((await request(app).post('/api/coop/products').set(h).send({ name: 'زيت أركان' })).status).toBe(201);
    expect((await request(app).post('/api/coop/products').set(h).send({ name: 'زيت اركان' })).status).toBe(409);
    expect((await request(app).post('/api/coop/clients').set(h).send({ name: 'متجر الأطلس' })).status).toBe(200);
    expect((await request(app).post('/api/coop/clients').set(h).send({ name: 'متجر الاطلس' })).status).toBe(409);
    expect((await request(app).post('/api/water').set(h).send({ householdName: 'دار', meterNumber: 'C-101' })).status).toBe(201);
    expect((await request(app).post('/api/water').set(h).send({ householdName: 'دار 2', meterNumber: 'c101' })).status).toBe(409);
  });
});

describe('Emails are never repeated', () => {
  it('members, clients and staff accounts', async () => {
    const A = await createOrg();
    await prisma.organization.update({ where: { id: A.org.id }, data: { modules: ['COOP'] } });
    const h = H(A.token);
    expect((await request(app).post('/api/members').set(h).send({ name: 'أ', email: 'm@x.ma' })).status).toBe(201);
    const r = await request(app).post('/api/members').set(h).send({ name: 'ب', email: 'M@X.ma' });
    expect(r.status).toBe(409); expect(r.body.field).toBe('email');
    const b = (await request(app).post('/api/members').set(h).send({ name: 'ج', email: 'other@x.ma' })).body;
    expect((await request(app).put(`/api/members/${b.id}`).set(h).send({ email: 'm@x.ma' })).status).toBe(409);
    expect((await request(app).put(`/api/members/${b.id}`).set(h).send({ name: 'ج' })).status).toBe(200); // itself is not a duplicate
    expect((await request(app).post('/api/coop/clients').set(h).send({ name: 'ز1', email: 'c@x.ma' })).status).toBe(200);
    expect((await request(app).post('/api/coop/clients').set(h).send({ name: 'ز2', email: 'C@x.ma' })).status).toBe(409);
    const staff = await request(app).post('/api/settings/staff').set(h).send({ name: 's', email: A.user.email.toUpperCase(), password: 'Staff12345', role: 'TREASURER' });
    expect(staff.status).toBe(409);
  });
});
