const request = require('supertest');
const app = require('../server');
const prisma = require('../config/database');
const { cleanDb } = require('./helpers/db');
const { createOrg } = require('./helpers/factories');
const { storageInfo } = require('../utils/stockStorage');

const now = new Date('2026-12-27T12:00:00Z');
const mv = (type, quantity, date, extra = {}) => ({ type, quantity, date: new Date(date), createdAt: new Date(date), ...extra });
const types = (info) => info.alerts.map((a) => a.type);

describe('storageInfo', () => {
  it('withdrawals use the oldest deposit first', () => {
    const r = storageInfo({}, [mv('IN', 10, '2026-12-01'), mv('IN', 5, '2026-12-20'), mv('OUT', 12, '2026-12-22')], now);
    expect(r.lots).toEqual([expect.objectContaining({ quantity: 3, daysStored: 7 })]);
    expect(r.lastDepositAt).toEqual(new Date('2026-12-20'));
    expect(r.lastWithdrawalAt).toEqual(new Date('2026-12-22'));
  });

  it('keeps lots equal to the stock with adjustments and withdrawals recorded early', () => {
    const total = (m) => storageInfo({}, m, now).lots.reduce((s, l) => s + l.quantity, 0);
    expect(total([mv('IN', 10, '2026-12-01'), mv('ADJUST', 4, '2026-12-02')])).toBe(4);
    expect(total([mv('IN', 10, '2026-12-01'), mv('ADJUST', 15, '2026-12-02')])).toBe(15);
    expect(total([mv('OUT', 3, '2026-12-01'), mv('IN', 10, '2026-12-02')])).toBe(7);
    expect(total([mv('OUT', 3, '2026-12-01'), mv('ADJUST', 6, '2026-12-02')])).toBe(6);
  });

  it('expiry: own date wins over shelf life, last day is not expired, sold goods raise nothing', () => {
    const p = { shelfLifeDays: 10 };
    expect(types(storageInfo(p, [mv('IN', 1, '2026-12-01')], now))).toEqual(['EXPIRED']);
    expect(storageInfo(p, [mv('IN', 1, '2026-12-17')], now).alerts).toEqual([{ type: 'EXPIRING', days: 0, quantity: 1 }]);
    expect(types(storageInfo(p, [mv('IN', 1, '2026-12-21')], now))).toEqual([]);
    expect(types(storageInfo(p, [mv('IN', 1, '2026-12-01', { expiryDate: new Date('2027-12-01') })], now))).toEqual([]);
    expect(types(storageInfo(p, [mv('IN', 1, '2026-12-01'), mv('OUT', 1, '2026-12-05')], now))).toEqual([]);
  });

  it('storage duration: warns near the limit, then once exceeded', () => {
    const at = (date) => storageInfo({ maxStorageDays: 20 }, [mv('IN', 2, date)], now).alerts;
    expect(at('2026-12-20')).toEqual([]);
    expect(at('2026-12-10')).toEqual([{ type: 'STORAGE_ENDING', days: 3, quantity: 2 }]);
    expect(at('2026-12-01')).toEqual([{ type: 'STORAGE_EXCEEDED', days: -6, quantity: 2 }]);
  });
});

describe('Coop stock storage API', () => {
  beforeEach(cleanDb);

  it('saves storage settings and shows alerts in products and dashboard', async () => {
    const { org, token } = await createOrg();
    await prisma.organization.update({ where: { id: org.id }, data: { modules: ['COOP'] } });
    const h = { Authorization: `Bearer ${token}` };
    const post = (url, body) => request(app).post(`/api/coop${url}`).set(h).send(body);

    expect((await post('/products', { name: 'x', shelfLifeDays: -1 })).status).toBe(400);
    const created = await post('/products', { name: 'عسل', shelfLifeDays: '30', maxStorageDays: '10', storageConditions: 'جاف', storageTreatment: 'تبريد' });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ shelfLifeDays: 30, maxStorageDays: 10, storageConditions: 'جاف', storageTreatment: 'تبريد' });
    const productId = created.body.id;

    const ago = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
    expect((await post('/movements', { productId, type: 'IN', quantity: 5, date: ago(5), expiryDate: ago(6) })).status).toBe(400);
    expect((await post('/movements', { productId, type: 'IN', quantity: 5, date: ago(40) })).status).toBe(201);

    const [p] = (await request(app).get('/api/coop/products').set(h)).body;
    expect(types(p)).toEqual(['EXPIRED', 'STORAGE_EXCEEDED']);
    const stats = (await request(app).get('/api/coop/stats').set(h)).body;
    expect(types(stats.stockSummary[0])).toEqual(['EXPIRED', 'STORAGE_EXCEEDED']);
    expect(stats.stockSummary[0].stock).toBe(5);

    // An edit that does not mention the storage fields keeps them; an empty value clears
    const put = (body) => request(app).put(`/api/coop/products/${productId}`).set(h).send(body);
    expect((await put({ name: 'عسل حر' })).body).toMatchObject({ shelfLifeDays: 30, storageConditions: 'جاف' });
    expect((await put({ shelfLifeDays: '' })).body.shelfLifeDays).toBeNull();
  });
});
