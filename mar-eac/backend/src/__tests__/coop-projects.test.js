const request = require('supertest');
const app = require('../server');
const prisma = require('../config/database');
const { cleanDb } = require('./helpers/db');
const { createOrg } = require('./helpers/factories');

beforeEach(cleanDb);

// A cooperative without the association PROJECTS module, on the lowest plan
const coop = async () => {
  const { org, token } = await createOrg();
  await prisma.organization.update({ where: { id: org.id }, data: { modules: ['COOP'] } });
  await prisma.subscription.updateMany({ where: { organizationId: org.id }, data: { plan: 'BASIC' } });
  const call = (method, url, body) => request(app)[method](`/api/coop/projects${url}`).set({ Authorization: `Bearer ${token}` }).send(body);
  return { org, call };
};

describe('Cooperative project follow-up', () => {
  it('milestones, funding, technical card and report work with the COOP module only', async () => {
    const A = await coop();
    const { id } = (await A.call('post', '', { title: 'Pressoir', type: 'FINANCEMENT', budget: 1000 })).body;

    const plan = await A.call('post', `/${id}/milestones/generate`);
    expect(plan.status).toBe(200);
    expect(plan.body).toHaveLength(6);
    expect((await A.call('put', `/${id}/milestones/${plan.body[0].id}`, { status: 'COMPLETED' })).body.status).toBe('COMPLETED');

    const entry = await A.call('post', `/${id}/funding`, { source: 'GRANT', amount: 250 });
    expect(entry.status).toBe(201);
    expect((await A.call('get', `/${id}/funding`)).body).toMatchObject({ totalBudget: 1000, fundedAmount: 250 });
    await A.call('put', `/${id}`, { budget: 2000 });
    expect((await A.call('get', '')).body[0].funding).toEqual({ totalBudget: 2000, fundedAmount: 250 });
    expect((await A.call('delete', `/${id}/funding/${entry.body.id}`)).status).toBe(200);

    expect((await A.call('put', `/${id}/technical-card`, { components: 'x' })).status).toBe(200);
    expect((await A.call('get', `/${id}/technical-card`)).body.technicalCard.components).toBe('x');
    for (const url of ['report', 'technical-card/pdf']) {
      const pdf = await A.call('get', `/${id}/${url}`);
      expect(pdf.status).toBe(200);
      expect(pdf.headers['content-type']).toMatch('application/pdf');
    }
  });

  it('another cooperative cannot reach the project', async () => {
    const A = await coop();
    const B = await coop();
    const { id } = (await A.call('post', '', { title: 'P' })).body;
    for (const [method, url] of [['get', 'milestones'], ['post', 'milestones/generate'], ['get', 'funding'], ['post', 'funding'], ['get', 'technical-card'], ['get', 'report']]) {
      expect((await B.call(method, `/${id}/${url}`, { source: 'GRANT', amount: 5 })).status).toBe(404);
    }
  });

  it('deleting removes the follow-up and keeps requests; projects without funding still accept entries', async () => {
    const A = await coop();
    const old = await prisma.project.create({ data: { organizationId: A.org.id, title: 'Ancien', type: 'INTERNE', budget: 500 } });
    expect((await A.call('post', `/${old.id}/funding`, { source: 'INTERNAL', amount: 100 })).status).toBe(201);
    await A.call('post', `/${old.id}/milestones`, { title: 'm' });
    await prisma.request.create({ data: { organizationId: A.org.id, projectId: old.id, title: 'r' } });
    expect((await A.call('delete', `/${old.id}`)).status).toBe(200);
    expect(await Promise.all([prisma.funding.count(), prisma.fundingEntry.count(), prisma.projectMilestone.count()])).toEqual([0, 0, 0]);
    expect((await prisma.request.findFirst()).projectId).toBeNull();
  });
});
