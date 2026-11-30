const request = require('supertest');
const app = require('../server');
const prisma = require('../config/database');
const { cleanDb } = require('./helpers/db');
const { createOrg } = require('./helpers/factories');

beforeEach(cleanDb);
const H = (t) => ({ Authorization: `Bearer ${t}` });

describe('Password reset', () => {
  it('never returns a password and answers the same for unknown emails', async () => {
    const { user } = await createOrg();
    const known = await request(app).post('/api/auth/forgot-password').send({ email: user.email });
    const unknown = await request(app).post('/api/auth/forgot-password').send({ email: 'nobody@x.ma' });
    expect(known.status).toBe(200);
    expect(unknown.status).toBe(200);
    expect(known.body).toEqual(unknown.body);
    expect(JSON.stringify(known.body)).not.toMatch(/tempPassword/);
    // password unchanged: old one still logs in
    const login = await request(app).post('/api/auth/login').send({ email: user.email, password: 'Test1234!' });
    expect(login.status).toBe(200);
  });

  it('resets with a valid token only once', async () => {
    const { user } = await createOrg();
    const crypto = require('crypto');
    const token = 'a'.repeat(64);
    await prisma.user.update({ where: { id: user.id }, data: {
      resetTokenHash: crypto.createHash('sha256').update(token).digest('hex'),
      resetTokenExpires: new Date(Date.now() + 60000) } });
    expect((await request(app).post('/api/auth/reset-password').send({ token, password: 'short' })).status).toBe(400);
    expect((await request(app).post('/api/auth/reset-password').send({ token, password: 'NewPass123' })).status).toBe(200);
    expect((await request(app).post('/api/auth/reset-password').send({ token, password: 'NewPass123' })).status).toBe(400);
    expect((await request(app).post('/api/auth/login').send({ email: user.email, password: 'NewPass123' })).status).toBe(200);
  });

  it('register rejects weak password and bad email', async () => {
    const r1 = await request(app).post('/api/auth/register').send({ orgName: 'x', orgEmail: 'o@x.ma', adminName: 'a', adminEmail: 'a@x.ma', password: '123' });
    const r2 = await request(app).post('/api/auth/register').send({ orgName: 'x', orgEmail: 'bad', adminName: 'a', adminEmail: 'a@x.ma', password: 'Good12345' });
    expect(r1.status).toBe(400);
    expect(r2.status).toBe(400);
  });
});

describe('Cross-tenant meetings, voting, milestones', () => {
  let A, B, meeting, memberA;
  beforeEach(async () => {
    A = await createOrg(); B = await createOrg();
    meeting = (await request(app).post('/api/meetings').set(H(A.token)).send({ title: 'م', date: new Date() })).body;
    // The registering admin is created as the president member automatically
    const list = (await request(app).get('/api/members').set(H(A.token))).body;
    memberA = (Array.isArray(list) ? list : list.members || list.data).find((m) => m.role === 'PRESIDENT');
  });

  it('org B cannot touch org A attendance, decisions or PV', async () => {
    expect((await request(app).post(`/api/meetings/${meeting.id}/attendees`).set(H(B.token)).send({ memberIds: [memberA.id] })).status).toBe(404);
    expect((await request(app).put(`/api/meetings/${meeting.id}/attendance`).set(H(B.token)).send({ memberId: memberA.id, present: true })).status).toBe(404);
    const d = (await request(app).post(`/api/meetings/${meeting.id}/decisions`).set(H(A.token)).send({ description: 'قرار' })).body;
    expect((await request(app).put(`/api/meetings/${meeting.id}/decisions/${d.id}`).set(H(B.token)).send({ status: 'DONE' })).status).toBe(404);
    expect((await request(app).put(`/api/meetings/${meeting.id}/decisions/${d.id}`).set(H(A.token)).send({ status: 'WHATEVER' })).status).toBe(400);
  });

  it('org A cannot add org B members to its meeting', async () => {
    const memberB = (await request(app).post('/api/members').set(H(B.token)).send({ name: 'غريب' })).body;
    expect((await request(app).post(`/api/meetings/${meeting.id}/attendees`).set(H(A.token)).send({ memberIds: [memberB.id] })).status).toBe(400);
  });

  it('voting: only present members vote, other orgs cannot close or read', async () => {
    await request(app).post(`/api/meetings/${meeting.id}/attendees`).set(H(A.token)).send({ memberIds: [memberA.id] });
    await request(app).put(`/api/meetings/${meeting.id}/attendance`).set(H(A.token)).send({ memberId: memberA.id, present: true });
    const s = (await request(app).post(`/api/voting/meetings/${meeting.id}/sessions`).set(H(A.token)).send({ title: 'تصويت' })).body;
    expect(s.id).toBeTruthy();
    expect((await request(app).put(`/api/voting/sessions/${s.id}/close`).set(H(B.token))).status).toBe(404);
    expect((await request(app).get(`/api/voting/sessions/${s.id}/results`).set(H(B.token))).status).toBe(404);
    const absent = (await request(app).post('/api/members').set(H(A.token)).send({ name: 'غائب' })).body;
    expect((await request(app).post(`/api/voting/sessions/${s.id}/vote`).set(H(A.token)).send({ memberId: absent.id, choice: 'YES' })).status).toBe(400);
    expect((await request(app).post(`/api/voting/sessions/${s.id}/vote`).set(H(A.token)).send({ memberId: memberA.id, choice: 'YES' })).status).toBe(200);
  });

  it('milestones of org A project are not editable by org B', async () => {
    await prisma.organization.updateMany({ data: { modules: ['PROJECTS'] } });
    const p = (await request(app).post('/api/projects').set(H(A.token)).send({ title: 'مشروع' })).body;
    const m = (await request(app).post(`/api/projects/${p.id}/milestones`).set(H(A.token)).send({ title: 'مرحلة' })).body;
    expect(m.id).toBeTruthy();
    expect((await request(app).put(`/api/projects/${p.id}/milestones/${m.id}`).set(H(B.token)).send({ title: 'x' })).status).toBe(404);
    expect((await request(app).delete(`/api/projects/${p.id}/milestones/${m.id}`).set(H(B.token))).status).toBe(404);
  });
});

describe('Role permissions', () => {
  it('a TREASURER cannot delete members but can renew; SECRETARY cannot write coop', async () => {
    const A = await createOrg();
    await prisma.organization.update({ where: { id: A.org.id }, data: { modules: ['COOP'] } });
    const mk = async (role, email) => {
      const r = await request(app).post('/api/settings/staff').set(H(A.token)).send({ name: role, email, password: 'Staff12345', role });
      expect(r.status).toBeLessThan(300);
      return (await request(app).post('/api/auth/login').send({ email, password: 'Staff12345' })).body.token;
    };
    const tre = await mk('TREASURER', `t${Date.now()}@x.ma`);
    const sec = await mk('SECRETARY', `s${Date.now()}@x.ma`);
    const m = (await request(app).post('/api/members').set(H(A.token)).send({ name: 'عضو' })).body;
    expect((await request(app).delete(`/api/members/${m.id}`).set(H(tre))).status).toBe(403);
    expect((await request(app).post(`/api/members/${m.id}/renew`).set(H(tre)).send({})).status).not.toBe(403);
    expect((await request(app).get('/api/coop/products').set(H(sec))).status).toBe(200);
    expect((await request(app).post('/api/coop/products').set(H(sec)).send({ name: 'x' })).status).toBe(403);
    expect((await request(app).post('/api/coop/products').set(H(tre)).send({ name: 'x' })).status).toBe(201);
  });
});

describe('Cooperative signups in super admin lists', () => {
  it('coop-page signups appear under cooperatives (pending), not associations, and are not activated', async () => {
    const bcrypt = require('bcryptjs');
    await prisma.user.create({ data: { email: 'sa2@x.ma', password: await bcrypt.hash('Admin12345', 12), name: 'SA', role: 'SUPER_ADMIN' } });
    const sa = (await request(app).post('/api/auth/login').send({ email: 'sa2@x.ma', password: 'Admin12345' })).body.token;
    await request(app).post('/api/auth/register').send({ orgName: 'تعاونية', orgEmail: 'c@x.ma', adminName: 'a', adminEmail: 'ca@x.ma', password: 'Test12345', assocType: 'PRODUCTIVE', modules: ['PRODUCTIVE'], signupAs: 'COOPERATIVE' });
    await request(app).post('/api/auth/register').send({ orgName: 'جمعية', orgEmail: 'j@x.ma', adminName: 'a', adminEmail: 'ja@x.ma', password: 'Test12345' });
    const coops = (await request(app).get('/api/superadmin/organizations?kind=coop').set(H(sa))).body.data;
    const assocs = (await request(app).get('/api/superadmin/organizations?kind=assoc').set(H(sa))).body.data;
    const pending = (await request(app).get('/api/superadmin/organizations?kind=coop&coopState=pending').set(H(sa))).body.data;
    expect(coops.map((o) => o.name)).toEqual(['تعاونية']);
    expect(assocs.map((o) => o.name)).toEqual(['جمعية']);
    expect(pending).toHaveLength(1);
    expect(pending[0].conversionStatus).not.toBe('CONVERTED');
    expect(pending[0].modules).not.toContain('COOP');
  });
});
