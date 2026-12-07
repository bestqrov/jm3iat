const request = require('supertest');
const app = require('../server');
const { cleanDb } = require('./helpers/db');
const { createOrg } = require('./helpers/factories');

let token;
beforeEach(async () => { await cleanDb(); ({ token } = await createOrg()); });
const auth = () => ({ Authorization: `Bearer ${token}` });

describe('POST /api/meetings', () => {
  it('creates meeting (201)', async () => {
    const res = await request(app).post('/api/meetings').set(auth())
      .send({ title: 'الاجتماع العام', date: new Date().toISOString(), location: 'مقر الجمعية' });
    expect(res.status).toBe(201);
    expect(res.body.title).toBe('الاجتماع العام');
  });

  it('returns 400 when title missing', async () => {
    expect((await request(app).post('/api/meetings').set(auth()).send({ date: new Date() })).status).toBe(400);
  });

  it('returns 401 without token', async () => {
    expect((await request(app).post('/api/meetings').send({ title: 't', date: new Date() })).status).toBe(401);
  });
});

describe('women quota', () => {
  it('refuses a meeting while the bureau has no woman (403 WOMEN_QUOTA)', async () => {
    const { token: t } = await createOrg({ withWoman: false });
    const res = await request(app).post('/api/meetings').set({ Authorization: `Bearer ${t}` })
      .send({ title: 'اجتماع', date: new Date().toISOString() });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('WOMEN_QUOTA');
  });
});

describe('GET /api/meetings', () => {
  it('returns array (200)', async () => {
    await request(app).post('/api/meetings').set(auth()).send({ title: 'اجتماع', date: new Date() });
    const res = await request(app).get('/api/meetings').set(auth());
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThanOrEqual(1);
  });
});

describe('DELETE /api/meetings/:id', () => {
  it('deletes meeting (200)', async () => {
    const { body: m } = await request(app).post('/api/meetings').set(auth())
      .send({ title: 'للحذف', date: new Date() });
    expect((await request(app).delete(`/api/meetings/${m.id}`).set(auth())).status).toBe(200);
  });
});

describe('autoCancelStaleMeetings', () => {
  const prisma = require('../config/database');
  const { autoCancelStaleMeetings } = require('../modules/meetings/meetings.controller');
  const past = () => new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);

  it('cancels an empty stale meeting, completes one with a PV, leaves recent ones', async () => {
    const mk = (body) => request(app).post('/api/meetings').set(auth()).send(body).then((r) => r.body);
    const empty = await mk({ title: 'فارغ', date: past() });
    const withPv = await mk({ title: 'بمحضر', date: past() });
    const recent = await mk({ title: 'قريب', date: new Date() });
    await prisma.meeting.update({ where: { id: withPv.id }, data: { pvContent: 'محضر' } });

    const r = await autoCancelStaleMeetings();
    expect(r).toEqual({ completed: 1, cancelled: 1 });

    const st = async (id) => (await prisma.meeting.findUnique({ where: { id } })).status;
    expect(await st(empty.id)).toBe('CANCELLED');
    expect(await st(withPv.id)).toBe('COMPLETED');
    expect(await st(recent.id)).toBe('SCHEDULED');
    expect(await prisma.notification.count({ where: { link: `/meetings/${empty.id}` } })).toBe(1);
  });
});
