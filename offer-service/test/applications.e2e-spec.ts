import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from './helpers/test-app.js';
import { FakeIdentityClient } from './helpers/fake-identity.client.js';
import {
  getPool,
  insertTask,
  insertUser,
  resetDatabase,
} from './helpers/database.js';

describe('Applications (e2e)', () => {
  let app: INestApplication<App>;
  let pool: Pool;
  const identity = new FakeIdentityClient();
  // Collaborateur au profil complété / incomplet, délégueur, compte double rôle.
  const asCollaborator = 'taskd_session=collaborator-token';
  const asIncomplete = 'taskd_session=incomplete-token';
  const asDelegator = 'taskd_session=delegator-token';
  const asOwnerCollaborator = 'taskd_session=owner-collab-token';
  let delegatorId: string;
  let offerId: string;
  let taskId: string;

  const apply = (cookie: string, id = taskId, body: object = {}) =>
    request(app.getHttpServer())
      .post(`/api/v1/tasks/${id}/applications`)
      .set('Cookie', cookie)
      .send(body);

  beforeAll(async () => {
    app = await createTestApp(identity);
    pool = getPool(app);
  });

  beforeEach(async () => {
    await resetDatabase(pool);
    identity.clear();
    // Le délégueur est AUSSI collaborateur : utile pour tester « sa propre tâche ».
    delegatorId = await insertUser(pool, {
      delegator: true,
      collaborator: true,
    });
    const collaboratorId = await insertUser(pool, { collaborator: true });
    const incompleteId = await insertUser(pool, { collaborator: true });
    identity.register('delegator-token', {
      id: delegatorId,
      roles: ['delegator'],
    });
    identity.register('owner-collab-token', {
      id: delegatorId,
      roles: ['delegator', 'collaborator'],
      profileCompleted: true,
    });
    identity.register('collaborator-token', {
      id: collaboratorId,
      roles: ['collaborator'],
      profileCompleted: true,
    });
    identity.register('incomplete-token', {
      id: incompleteId,
      roles: ['collaborator'],
      profileCompleted: false,
    });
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
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /tasks/:taskId/applications', () => {
    it('201 enregistre la candidature avec le message de motivation', async () => {
      const res = await apply(asCollaborator, taskId, {
        motivationMessage: '  J’ai déjà réalisé trois maquettes similaires.  ',
      }).expect(201);
      expect(res.body).toMatchObject({
        taskId,
        status: 'sent',
        motivationMessage: 'J’ai déjà réalisé trois maquettes similaires.',
        withdrawnAt: null,
        task: {
          name: 'Maquette de la page d’accueil',
          offerId,
          offerName: 'Refonte du site vitrine',
        },
      });
    });

    it('le message est facultatif ; vide → null', async () => {
      const res = await apply(asCollaborator, taskId, {
        motivationMessage: '   ',
      }).expect(201);
      expect(res.body.motivationMessage).toBeNull();
    });

    it('le délégueur voit le nombre de candidatures sur sa carte d’offre', async () => {
      await apply(asCollaborator).expect(201);
      const offer = await request(app.getHttpServer())
        .get(`/api/v1/me/offers/${offerId}`)
        .set('Cookie', asDelegator)
        .expect(200);
      expect(offer.body.applicationCount).toBe(1);
    });

    it('400 si le message dépasse 1 000 caractères', async () => {
      const res = await apply(asCollaborator, taskId, {
        motivationMessage: 'a'.repeat(1001),
      }).expect(400);
      expect(res.body.errors).toContainEqual({
        field: 'motivationMessage',
        code: 'MOTIVATION_MESSAGE_TOO_LONG',
      });
    });

    it('403 PROFILE_INCOMPLETE si le profil n’est pas complété', async () => {
      const res = await apply(asIncomplete).expect(403);
      expect(res.body.code).toBe('PROFILE_INCOMPLETE');
      const { rowCount } = await pool.query('SELECT 1 FROM offer.applications');
      expect(rowCount).toBe(0);
    });

    it('403 FORBIDDEN_ROLE pour un délégueur', async () => {
      const res = await apply(asDelegator).expect(403);
      expect(res.body.code).toBe('FORBIDDEN_ROLE');
    });

    it('403 CANNOT_APPLY_OWN_TASK sur sa propre tâche', async () => {
      const res = await apply(asOwnerCollaborator).expect(403);
      expect(res.body.code).toBe('CANNOT_APPLY_OWN_TASK');
    });

    it('409 ALREADY_APPLIED au second essai', async () => {
      await apply(asCollaborator).expect(201);
      const res = await apply(asCollaborator).expect(409);
      expect(res.body.code).toBe('ALREADY_APPLIED');
    });

    it('404 si la tâche n’existe pas, est en brouillon ou annulée', async () => {
      await apply(asCollaborator, crypto.randomUUID()).expect(404);
      const draft = await insertTask(pool, offerId, 'draft');
      await apply(asCollaborator, draft).expect(404);
      const cancelled = await insertTask(pool, offerId, 'cancelled');
      const res = await apply(asCollaborator, cancelled).expect(404);
      expect(res.body.code).toBe('TASK_NOT_FOUND');
    });

    it('409 TASK_NOT_OPEN si la tâche est attribuée ou clôturée', async () => {
      const assigned = await insertTask(pool, offerId, 'assigned');
      await apply(asCollaborator, assigned).expect(409);
      const closed = await insertTask(pool, offerId, 'closed');
      const res = await apply(asCollaborator, closed).expect(409);
      expect(res.body.code).toBe('TASK_NOT_OPEN');
    });

    it('409 TASK_NOT_OPEN si la deadline est dépassée', async () => {
      await pool.query(
        `UPDATE offer.tasks SET deadline = now() - interval '1 hour' WHERE id = $1`,
        [taskId],
      );
      const res = await apply(asCollaborator).expect(409);
      expect(res.body.code).toBe('TASK_NOT_OPEN');
    });

    it('accepte aussi une tâche en cours de sélection', async () => {
      const selecting = await insertTask(pool, offerId, 'selecting');
      await apply(asCollaborator, selecting).expect(201);
    });

    it('409 QUIZ_REQUIRED si la tâche a un quiz', async () => {
      await pool.query(
        `INSERT INTO offer.quizzes (title, task_id) VALUES ('Quiz design', $1)`,
        [taskId],
      );
      const res = await apply(asCollaborator).expect(409);
      expect(res.body.code).toBe('QUIZ_REQUIRED');
    });
  });

  describe('Mes candidatures et retrait', () => {
    it('liste mes candidatures, la plus récente d’abord', async () => {
      const second = await insertTask(
        pool,
        offerId,
        'published',
        'Rédaction des textes du site',
      );
      await apply(asCollaborator).expect(201);
      await apply(asCollaborator, second).expect(201);
      const res = await request(app.getHttpServer())
        .get('/api/v1/me/applications')
        .set('Cookie', asCollaborator)
        .expect(200);
      expect(
        res.body.map((a: { task: { name: string } }) => a.task.name),
      ).toEqual([
        'Rédaction des textes du site',
        'Maquette de la page d’accueil',
      ]);
    });

    it('ne montre jamais les candidatures des autres', async () => {
      await apply(asCollaborator).expect(201);
      const res = await request(app.getHttpServer())
        .get('/api/v1/me/applications')
        .set('Cookie', asIncomplete)
        .expect(200);
      expect(res.body).toEqual([]);
    });

    it('200 retire une candidature envoyée ; impossible de repostuler ensuite', async () => {
      await apply(asCollaborator).expect(201);
      const res = await request(app.getHttpServer())
        .post(`/api/v1/me/applications/${taskId}/withdraw`)
        .set('Cookie', asCollaborator)
        .expect(200);
      expect(res.body.status).toBe('withdrawn');
      expect(res.body.withdrawnAt).not.toBeNull();
      const again = await apply(asCollaborator).expect(409);
      expect(again.body.code).toBe('ALREADY_APPLIED');
    });

    it('409 APPLICATION_NOT_WITHDRAWABLE si elle a été retenue', async () => {
      await apply(asCollaborator).expect(201);
      await pool.query(`UPDATE offer.applications SET status = 'selected'`);
      const res = await request(app.getHttpServer())
        .post(`/api/v1/me/applications/${taskId}/withdraw`)
        .set('Cookie', asCollaborator)
        .expect(409);
      expect(res.body.code).toBe('APPLICATION_NOT_WITHDRAWABLE');
    });

    it('404 APPLICATION_NOT_FOUND sans candidature', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/me/applications/${taskId}/withdraw`)
        .set('Cookie', asCollaborator)
        .expect(404);
      expect(res.body.code).toBe('APPLICATION_NOT_FOUND');
    });
  });
});
