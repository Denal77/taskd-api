import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from './helpers/test-app.js';
import { FakeIdentityClient } from './helpers/fake-identity.client.js';
import {
  getPool,
  insertSkills,
  insertTask,
  insertUser,
  resetDatabase,
} from './helpers/database.js';

describe('Suggestions (e2e, US-46)', () => {
  let app: INestApplication<App>;
  let pool: Pool;
  const identity = new FakeIdentityClient();
  const asDelegator = 'taskd_session=delegator-token';
  const asOther = 'taskd_session=other-token';
  let delegatorId: string;
  let offerId: string;
  let taskId: string;
  let skillId: string;
  let ruth: string;
  let jean: string;

  const card = (userId: string, firstName: string) => ({
    userId,
    firstName,
    lastName: 'Test',
    title: 'Designer',
    biographyExcerpt: null,
    skillIds: [skillId],
    matchingSkills: 1,
  });
  const suggestions = (cookie = asDelegator) =>
    request(app.getHttpServer())
      .get(`/api/v1/tasks/${taskId}/suggestions`)
      .set('Cookie', cookie);

  beforeAll(async () => {
    app = await createTestApp(identity);
    pool = getPool(app);
  });

  beforeEach(async () => {
    await resetDatabase(pool);
    identity.clear();
    delegatorId = await insertUser(pool, { delegator: true });
    const otherId = await insertUser(pool, { delegator: true });
    ruth = await insertUser(pool, { collaborator: true });
    jean = await insertUser(pool, { collaborator: true });
    identity.register('delegator-token', {
      id: delegatorId,
      roles: ['delegator'],
    });
    identity.register('other-token', { id: otherId, roles: ['delegator'] });
    [skillId] = await insertSkills(pool, ['Design graphique']);
    const offer = await request(app.getHttpServer())
      .post('/api/v1/me/offers')
      .set('Cookie', asDelegator)
      .send({
        name: 'Refonte du site vitrine',
        budget: { min: 50000, max: 100000 },
      })
      .expect(201);
    offerId = (offer.body as { id: string }).id;
    taskId = await insertTask(
      pool,
      offerId,
      'published',
      'Maquette de la page d’accueil',
    );
    await pool.query(
      'INSERT INTO offer.task_skills (task_id, skill_id) VALUES ($1, $2)',
      [taskId, skillId!],
    );
    identity.suggestions = [card(ruth, 'Ruth'), card(jean, 'Jean')];
  });

  afterAll(async () => {
    await app.close();
  });

  it('200 : envoie les compétences de la tâche et renvoie les profils suggérés', async () => {
    const res = await suggestions().expect(200);
    expect(res.body.map((s: { firstName: string }) => s.firstName)).toEqual([
      'Ruth',
      'Jean',
    ]);
    expect(identity.lastSuggestionCall).toEqual({
      skillIds: [skillId],
      excludeUserIds: [delegatorId],
      limit: 10,
    });
  });

  it('écarte les collaborateurs qui ont déjà postulé', async () => {
    await pool.query(
      'INSERT INTO offer.applications (collaborator_id, task_id) VALUES ($1, $2)',
      [ruth, taskId],
    );
    const res = await suggestions().expect(200);
    expect(res.body.map((s: { firstName: string }) => s.firstName)).toEqual([
      'Jean',
    ]);
    expect(identity.lastSuggestionCall?.excludeUserIds).toEqual([
      delegatorId,
      ruth,
    ]);
  });

  it('409 TASK_NOT_OPEN sur une tâche en brouillon', async () => {
    taskId = await insertTask(pool, offerId, 'draft');
    const res = await suggestions().expect(409);
    expect(res.body.code).toBe('TASK_NOT_OPEN');
  });

  it('403 NOT_OFFER_OWNER pour un autre délégueur', async () => {
    const res = await suggestions(asOther).expect(403);
    expect(res.body.code).toBe('NOT_OFFER_OWNER');
  });

  it('404 si la tâche n’existe pas', async () => {
    taskId = crypto.randomUUID();
    await suggestions().expect(404);
  });
});
