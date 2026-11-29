const request = require('supertest');
const app = require('../server');
const prisma = require('../config/database');
const { cleanDb } = require('./helpers/db');
const { createOrg } = require('./helpers/factories');

const coopOrg = async () => {
  const o = await createOrg();
  await prisma.organization.update({ where: { id: o.org.id }, data: { modules: ['COOP'] } });
  return { ...o, h: { Authorization: `Bearer ${o.token}` } };
};

let A, B;
beforeEach(async () => {
  await cleanDb();
  A = await coopOrg();
  B = await coopOrg();
});

const stockOf = async (org, productId) => {
  const mv = await prisma.coopStockMovement.findMany({ where: { organizationId: org.org.id, productId } });
  return mv.reduce((s, m) => s + (m.type === 'IN' ? m.quantity : m.type === 'OUT' ? -m.quantity : 0), 0);
};

describe('Coop tenant isolation', () => {
  it('org B cannot update or delete org A product', async () => {
    const { body: p } = await request(app).post('/api/coop/products').set(A.h).send({ name: 'زيت' });
    expect((await request(app).put(`/api/coop/products/${p.id}`).set(B.h).send({ name: 'hacked' })).status).toBe(404);
    expect((await request(app).delete(`/api/coop/products/${p.id}`).set(B.h)).status).toBe(404);
    const still = await prisma.coopStockProduct.findUnique({ where: { id: p.id } });
    expect(still.name).toBe('زيت');
  });

  it('org B cannot delete org A client or sale', async () => {
    const { body: c } = await request(app).post('/api/coop/clients').set(A.h).send({ name: 'زبون' });
    const { body: s } = await request(app).post('/api/coop/sales').set(A.h).send({ clientName: 'x', items: [{ description: 'a', quantity: 1, unitPrice: 10 }] });
    expect((await request(app).delete(`/api/coop/clients/${c.id}`).set(B.h)).status).toBe(404);
    expect((await request(app).delete(`/api/coop/sales/${s.id}`).set(B.h)).status).toBe(404);
  });

  it('org B cannot reference org A product in a movement', async () => {
    const { body: p } = await request(app).post('/api/coop/products').set(A.h).send({ name: 'زيت' });
    const res = await request(app).post('/api/coop/movements').set(B.h).send({ productId: p.id, type: 'IN', quantity: 5 });
    expect(res.status).toBe(400);
  });

  it('owner can still update its own product', async () => {
    const { body: p } = await request(app).post('/api/coop/products').set(A.h).send({ name: 'زيت' });
    const res = await request(app).put(`/api/coop/products/${p.id}`).set(A.h).send({ name: 'زيت زيتون' });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe('زيت زيتون');
  });
});

describe('Coop sales logic', () => {
  it('computes totals server-side, ignoring client subtotal', async () => {
    const res = await request(app).post('/api/coop/sales').set(A.h).send({
      clientName: 'x', discount: 10,
      items: [{ description: 'a', quantity: 2, unitPrice: 50, subtotal: 1 }],
    });
    expect(res.body.totalAmount).toBe(90);
    expect(res.body.items[0].subtotal).toBe(100);
  });

  it('restores stock when a completed sale is deleted', async () => {
    const { body: p } = await request(app).post('/api/coop/products').set(A.h).send({ name: 'عسل' });
    await request(app).post('/api/coop/movements').set(A.h).send({ productId: p.id, type: 'IN', quantity: 10 });
    const { body: s } = await request(app).post('/api/coop/sales').set(A.h).send({
      clientName: 'x', items: [{ productId: p.id, description: 'عسل', quantity: 3, unitPrice: 100 }],
    });
    await request(app).put(`/api/coop/sales/${s.id}`).set(A.h).send({ status: 'COMPLETED' });
    expect(await stockOf(A, p.id)).toBe(7);
    await request(app).delete(`/api/coop/sales/${s.id}`).set(A.h);
    expect(await stockOf(A, p.id)).toBe(10);
  });
});

describe('Accountant file', () => {
  it('exports a yearly Excel workbook with all sheets', async () => {
    const ExcelJS = require('exceljs');
    const { body: p } = await request(app).post('/api/coop/products').set(A.h).send({ name: 'زيت' });
    await request(app).post('/api/coop/movements').set(A.h).send({ productId: p.id, type: 'IN', quantity: 10, unitPrice: 50 });
    const { body: s } = await request(app).post('/api/coop/sales').set(A.h).send({ clientName: 'c', items: [{ productId: p.id, description: 'زيت', quantity: 2, unitPrice: 100 }] });
    await request(app).put(`/api/coop/sales/${s.id}`).set(A.h).send({ status: 'COMPLETED' });
    const res = await request(app).get(`/api/coop/accounting-export?year=${new Date().getFullYear()}`).set(A.h)
      .buffer(true).parse((r, cb) => { const d = []; r.on('data', (c) => d.push(c)); r.on('end', () => cb(null, Buffer.concat(d))); });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/spreadsheetml/);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(res.body);
    expect(wb.worksheets.map((w) => w.name)).toEqual(expect.arrayContaining(['Synthèse - ملخص', 'Factures - الفواتير', 'Ventes - المبيعات', 'Stock au 31-12 - المخزون', 'Parts sociales - الحصص']));
    const stock = wb.getWorksheet('Stock au 31-12 - المخزون');
    expect(stock.getRow(2).getCell(4).value).toBe(8);     // 10 in - 2 sold
    expect(stock.getRow(2).getCell(6).value).toBe(400);   // 8 × 50
  });
});
