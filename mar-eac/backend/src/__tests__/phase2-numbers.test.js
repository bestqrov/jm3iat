const request = require('supertest');
const app = require('../server');
const prisma = require('../config/database');
const { cleanDb } = require('./helpers/db');
const { createOrg } = require('./helpers/factories');

beforeEach(cleanDb);
const H = (t) => ({ Authorization: `Bearer ${t}` });
const year = new Date().getFullYear();

const coopOrg = async () => {
  const o = await createOrg();
  await prisma.organization.update({ where: { id: o.org.id }, data: { modules: ['COOP', 'WATER', 'COMMERCE'] } });
  return { ...o, h: H(o.token) };
};
const product = async (A, name = 'زيت', stock = 0) => {
  const p = (await request(app).post('/api/coop/products').set(A.h).send({ name })).body;
  if (stock) await request(app).post('/api/coop/movements').set(A.h).send({ productId: p.id, type: 'IN', quantity: stock });
  return p;
};
const stockOf = async (A, id) => (await request(app).get('/api/coop/products').set(A.h)).body.find((p) => p.id === id).currentStock;

describe('Coop numbering', () => {
  it('numbers are yearly, sequential and never reused after delete', async () => {
    const A = await coopOrg();
    const line = [{ description: 'x', quantity: 1, unitPrice: 10 }];
    const i1 = (await request(app).post('/api/coop/invoices').set(A.h).send({ clientName: 'c', items: line })).body;
    const i2 = (await request(app).post('/api/coop/invoices').set(A.h).send({ clientName: 'c', items: line })).body;
    expect(i1.number).toBe(`FA-${year}-001`);
    expect(i2.number).toBe(`FA-${year}-002`);
    await request(app).delete(`/api/coop/invoices/${i2.id}`).set(A.h);
    const i3 = (await request(app).post('/api/coop/invoices').set(A.h).send({ clientName: 'c', items: line })).body;
    expect(i3.number).toBe(`FA-${year}-003`);
  });

  it('paid invoices cannot be deleted; empty invoices are rejected', async () => {
    const A = await coopOrg();
    expect((await request(app).post('/api/coop/invoices').set(A.h).send({ clientName: 'c', items: [] })).status).toBe(400);
    const inv = (await request(app).post('/api/coop/invoices').set(A.h).send({ clientName: 'c', items: [{ description: 'x', quantity: 1, unitPrice: 5 }] })).body;
    await request(app).put(`/api/coop/invoices/${inv.id}`).set(A.h).send({ status: 'PAID' });
    expect((await request(app).delete(`/api/coop/invoices/${inv.id}`).set(A.h)).status).toBe(400);
  });
});

describe('Coop stock', () => {
  it('ADJUST is applied in date order and can set stock to 0', async () => {
    const A = await coopOrg();
    const p = await product(A);
    await request(app).post('/api/coop/movements').set(A.h).send({ productId: p.id, type: 'IN', quantity: 10, date: '2026-01-10' });
    await request(app).post('/api/coop/movements').set(A.h).send({ productId: p.id, type: 'ADJUST', quantity: 0, date: '2026-01-05' });
    expect(await stockOf(A, p.id)).toBe(10); // adjust happened before the IN
    expect((await request(app).post('/api/coop/movements').set(A.h).send({ productId: p.id, type: 'ADJUST', quantity: 0 })).status).toBe(201);
    expect(await stockOf(A, p.id)).toBe(0);
  });

  it('cannot take out or sell more than in stock', async () => {
    const A = await coopOrg();
    const p = await product(A, 'عسل', 2);
    expect((await request(app).post('/api/coop/movements').set(A.h).send({ productId: p.id, type: 'OUT', quantity: 5 })).status).toBe(400);
    const s = (await request(app).post('/api/coop/sales').set(A.h).send({ clientName: 'c', items: [{ productId: p.id, description: 'عسل', quantity: 3, unitPrice: 100 }] })).body;
    const r = await request(app).put(`/api/coop/sales/${s.id}`).set(A.h).send({ status: 'COMPLETED' });
    expect(r.status).toBe(400);
    expect(r.body.code).toBe('INSUFFICIENT_STOCK');
  });

  it('draft sale lines can be edited and totals follow', async () => {
    const A = await coopOrg();
    const s = (await request(app).post('/api/coop/sales').set(A.h).send({ clientName: 'c', items: [{ description: 'a', quantity: 1, unitPrice: 10 }] })).body;
    const r = await request(app).put(`/api/coop/sales/${s.id}`).set(A.h).send({ items: [{ description: 'a', quantity: 3, unitPrice: 10 }], discount: 5 });
    expect(r.status).toBe(200);
    expect(r.body.totalAmount).toBe(25);
    expect(r.body.items).toHaveLength(1);
    expect((await request(app).put(`/api/coop/sales/${s.id}`).set(A.h).send({ paidAmount: 999 })).status).toBe(400);
  });

  it('production: completes once, consumes inputs, reverses on un-complete', async () => {
    const A = await coopOrg();
    const raw = await product(A, 'زيتون', 100);
    const prod = (await request(app).post('/api/coop/productions').set(A.h).send({
      productName: 'زيت', plannedQty: 10, inputs: [{ productId: raw.id, description: 'زيتون', quantity: 40, unitPrice: 2 }],
    })).body;
    await request(app).put(`/api/coop/productions/${prod.id}`).set(A.h).send({ status: 'COMPLETED', actualQty: 10 });
    await request(app).put(`/api/coop/productions/${prod.id}`).set(A.h).send({ status: 'COMPLETED', actualQty: 10 });
    const products = (await request(app).get('/api/coop/products').set(A.h)).body;
    const oil = products.find((p) => p.name === 'زيت');
    expect(oil.currentStock).toBe(10);           // not 20
    expect(await stockOf(A, raw.id)).toBe(60);   // 100 - 40
    await request(app).put(`/api/coop/productions/${prod.id}`).set(A.h).send({ status: 'CANCELLED' });
    expect(await stockOf(A, oil.id)).toBe(0);
    expect(await stockOf(A, raw.id)).toBe(100);
  });

  it('production: keeps sector, campaign, quality and risks through a status change', async () => {
    const A = await coopOrg();
    const send = (body) => request(app).post('/api/coop/productions').set(A.h).send({ productName: 'زيت', plannedQty: 10, ...body });
    const risk = { type: 'WATER', level: 'HIGH', description: 'جفاف', support: ['ASSISTANCE', 'ORIENTATION'], action: 'ري بالتنقيط' };
    const created = await send({
      sector: 'Oléicole', campaign: '2026/2027', year: '2026', quality: 'Extra', risks: [risk],
      inputs: [{ description: 'زيتون', quantity: 40, unitPrice: 2, quality: 'Bio' }],
    });
    expect(created.status).toBe(200);
    const url = `/api/coop/productions/${created.body.id}`;
    expect((await request(app).put(url).set(A.h).send({ status: 'IN_PROGRESS' })).status).toBe(200);
    const [p] = (await request(app).get('/api/coop/productions').set(A.h)).body;
    expect(p).toMatchObject({ status: 'IN_PROGRESS', sector: 'Oléicole', campaign: '2026/2027', year: 2026, quality: 'Extra', risks: [risk] });
    expect(p.inputs[0].quality).toBe('Bio');

    expect((await request(app).put(url).set(A.h).send({ year: 2030 })).status).toBe(400); // checked against the saved campaign
    expect((await request(app).put(url).set(A.h).send({ campaign: '', year: '', risks: [] })).body).toMatchObject({ campaign: null, year: null, risks: [] });
    expect((await send({ campaign: '2026/2028' })).status).toBe(400);
    expect((await send({ risks: [{ type: 'NOPE' }] })).status).toBe(400);
  });

  it('production: batches saved before the campaign fields existed still load and complete', async () => {
    const A = await coopOrg();
    await prisma.$runCommandRaw({ insert: 'CoopProduction', documents: [{
      organizationId: { $oid: A.org.id }, batchNumber: 'PROD-OLD', productName: 'قديم', status: 'PLANNED', plannedQty: 5, productionCost: 10,
      createdAt: { $date: '2025-01-01T00:00:00Z' }, updatedAt: { $date: '2025-01-01T00:00:00Z' },
    }] });
    const [old] = (await request(app).get('/api/coop/productions').set(A.h)).body;
    expect(old).toMatchObject({ campaign: null, risks: [] });
    expect((await request(app).put(`/api/coop/productions/${old.id}`).set(A.h).send({ status: 'COMPLETED', actualQty: 5 })).status).toBe(200);
  });

  it('dashboard revenue includes completed sales and paid invoices', async () => {
    const A = await coopOrg();
    const s = (await request(app).post('/api/coop/sales').set(A.h).send({ clientName: 'c', items: [{ description: 'a', quantity: 1, unitPrice: 100 }] })).body;
    await request(app).put(`/api/coop/sales/${s.id}`).set(A.h).send({ status: 'COMPLETED' });
    const inv = (await request(app).post('/api/coop/invoices').set(A.h).send({ clientName: 'c', items: [{ description: 'x', quantity: 1, unitPrice: 50 }] })).body;
    await request(app).put(`/api/coop/invoices/${inv.id}`).set(A.h).send({ status: 'PAID' });
    const st = (await request(app).get('/api/coop/stats').set(A.h)).body;
    expect(st.totalRevenue).toBe(150);
    const rp = (await request(app).get('/api/coop/reports').set(A.h)).body;
    expect(rp.totalRevenue).toBe(150);
  });
});

describe('Commerce orders', () => {
  it('returning twice restores stock once; deleting pending order restores stock', async () => {
    const A = await coopOrg();
    const p = (await request(app).post('/api/commerce/products').set(A.h).send({ name: 'ص', costPrice: 10, sellingPrice: 30, commission: 2 })).body;
    await request(app).post('/api/commerce/stock').set(A.h).send({ productId: p.id, type: 'IN', quantity: 5 });
    const o = (await request(app).post('/api/commerce/orders').set(A.h).send({ clientName: 'ز', items: [{ productId: p.id, quantity: 2 }] })).body;
    expect(o.id).toBeTruthy();
    const profit = await prisma.commerceOrderProfit.findFirst({ where: { orderId: o.id } });
    expect(profit.platformFee).toBe(4);
    await request(app).put(`/api/commerce/orders/${o.id}`).set(A.h).send({ status: 'RETURNED' });
    expect((await request(app).put(`/api/commerce/orders/${o.id}`).set(A.h).send({ status: 'RETURNED' })).status).toBe(200);
    expect((await request(app).put(`/api/commerce/orders/${o.id}`).set(A.h).send({ status: 'SHIPPED' })).status).toBe(400);
    const mv = await prisma.commerceStockMovement.findMany({ where: { productId: p.id, type: 'RETURN' } });
    expect(mv).toHaveLength(1);
    const o2 = (await request(app).post('/api/commerce/orders').set(A.h).send({ clientName: 'ز', items: [{ productId: p.id, quantity: 9 }] }));
    expect(o2.status).toBe(400); // only 5 in stock
  });
});

describe('Finance, water, members', () => {
  it('finance rejects negative / non-numeric amounts and returns an opening balance', async () => {
    const A = await createOrg();
    const h = H(A.token);
    expect((await request(app).post('/api/finance').set(h).send({ type: 'INCOME', amount: -5, category: 'x' })).status).toBe(400);
    expect((await request(app).post('/api/finance').set(h).send({ type: 'INCOME', amount: 'abc', category: 'x' })).status).toBe(400);
    await request(app).post('/api/finance').set(h).send({ type: 'INCOME', amount: 1000, category: 'x', date: `${year - 1}-06-01` });
    await request(app).post('/api/finance').set(h).send({ type: 'EXPENSE', amount: 200, category: 'x', date: `${year}-03-01` });
    const sum = (await request(app).get(`/api/finance/summary?year=${year}`).set(h)).body;
    expect(sum.openingBalance).toBe(1000);
    expect(sum.closingBalance).toBe(800);
  });

  it('water: missed month uses the right previous reading; lower reading is refused', async () => {
    const A = await coopOrg();
    const inst = (await request(app).post('/api/water').set(A.h).send({ householdName: 'دار', meterNumber: 'M1' })).body;
    expect(inst.id).toBeTruthy();
    await request(app).post(`/api/water/${inst.id}/readings`).set(A.h).send({ currentReading: 100, month: 1, year });
    await request(app).post(`/api/water/${inst.id}/readings`).set(A.h).send({ currentReading: 160, month: 3, year });
    const feb = await request(app).post(`/api/water/${inst.id}/readings`).set(A.h).send({ currentReading: 130, month: 2, year });
    expect(feb.status).toBe(201);
    expect(feb.body.consumption).toBe(30);
    const mar = await prisma.meterReading.findFirst({ where: { installationId: inst.id, month: 3 } });
    expect(mar.consumption).toBe(30);
    expect((await request(app).post(`/api/water/${inst.id}/readings`).set(A.h).send({ currentReading: 50, month: 4, year })).status).toBe(400);
  });

  it('renewing a member records the fee once in finance', async () => {
    const A = await createOrg();
    const h = H(A.token);
    await prisma.organization.update({ where: { id: A.org.id }, data: { membershipFee: 100 } });
    const m = (await request(app).post('/api/members').set(h).send({ name: 'عضو' })).body;
    expect((await request(app).post(`/api/members/${m.id}/renew`).set(h).send({})).status).toBe(200);
    expect((await request(app).post(`/api/members/${m.id}/renew`).set(h).send({})).status).toBe(400);
    const tx = await prisma.transaction.findMany({ where: { organizationId: A.org.id, category: 'Cotisations' } });
    expect(tx).toHaveLength(1);
    expect(tx[0].amount).toBe(100);
  });
});
