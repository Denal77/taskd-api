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

describe('Candidates (e2e)', () => {
  let app: INestApplication<App>;
  let pool: Pool;
  const identity = new FakeIdentityClient();
  const asDelegator = 'taskd_session=delegator-token';
  const asOtherDelegator = 'taskd_session=other-token';
  const asCollaborator = 'taskd_session=ruth-token';
  let offerId: string;
  let taskId: string;
  let ruth: string;
  let koffi: string;

  const url = (suffix = '') => `/api/v1/tasks/${taskId}/applications${suffix}`;
  const post = (path: string, body: object = {}, cookie = asDelegator) =>
    request(app.getHttpServer())
      .post(url(path))
      .set('Cookie', cookie)
      .send(body);

  // Un collaborateur postule directement en base (la tâche 6 est déjà testée par ailleurs).
  async function applyAs(collaboratorId: string, id = taskId): Promise<void> {
    await pool.query(
      'INSERT INTO offer.applications (collaborator_id, task_id) VALUES ($1, $2)',
      [collaboratorId, id],
    );
  }

  beforeAll(async () => {
    app = await createTestApp(identity);
    pool = getPool(app);
  });

  beforeEach(async () => {
    await resetDatabase(pool);
    identity.clear();
    const delegatorId = await insertUser(pool, { delegator: true });
    const otherId = await insertUser(pool, { delegator: true });
    ruth = await insertUser(pool, { collaborator: true });
    koffi = await insertUser(pool, { collaborator: true });
    identity.register('delegator-token', {
      id: delegatorId,
      roles: ['delegator'],
    });
    identity.register('other-token', { id: otherId, roles: ['delegator'] });
    identity.register('ruth-token', {
      id: ruth,
      roles: ['collaborator'],
      profileCompleted: true,
    });
    identity.registerSummary({
      userId: ruth,
      firstName: 'Ruth',
      lastName: 'Akpovi',
      title: 'Designer UI',
      biographyExcerpt: 'Designer passionnée.',
    });
    identity.registerSummary({
      userId: koffi,
      firstName: 'Koffi',
      lastName: 'Mensah',
      title: null,
      biographyExcerpt: null,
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
    // Budget de la tâche : 1 000 à 2 000 (voir insertTask), 1 place.
    taskId = await insertTask(
      pool,
      offerId,
      'published',
      'Maquette de la page d’accueil',
    );
    await applyAs(ruth);
    await applyAs(koffi);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET /tasks/:taskId/applications (US-16)', () => {
    it('liste les candidats avec leur carte, par date de candidature, en un seul appel à identity', async () => {
      const res = await request(app.getHttpServer())
        .get(url())
        .set('Cookie', asDelegator)
        .expect(200);
      expect(res.body).toHaveLength(2);
      expect(res.body[0]).toMatchObject({
        collaboratorId: ruth,
        status: 'sent',
        quizScore: null,
        candidate: {
          firstName: 'Ruth',
          lastName: 'Akpovi',
          title: 'Designer UI',
          averageRating: null,
          reviewCount: null,
        },
      });
      expect(res.body[1].collaboratorId).toBe(koffi);
      expect(identity.summaryCalls).toBe(1);
    });

    it('masque les refusés par défaut, les montre avec includeRejected=true', async () => {
      await post(`/${koffi}/reject`).expect(200);
      const hidden = await request(app.getHttpServer())
        .get(url())
        .set('Cookie', asDelegator)
        .expect(200);
      expect(
        hidden.body.map((c: { collaboratorId: string }) => c.collaboratorId),
      ).toEqual([ruth]);
      const shown = await request(app.getHttpServer())
        .get(url('?includeRejected=true'))
        .set('Cookie', asDelegator)
        .expect(200);
      expect(shown.body).toHaveLength(2);
    });

    it('ne montre jamais les candidatures retirées', async () => {
      await pool.query(
        `UPDATE offer.applications SET status = 'withdrawn' WHERE collaborator_id = $1`,
        [koffi],
      );
      const res = await request(app.getHttpServer())
        .get(url())
        .set('Cookie', asDelegator)
        .expect(200);
      expect(res.body).toHaveLength(1);
    });

    it('403 NOT_OFFER_OWNER pour un autre délégueur (cahier US-16)', async () => {
      const res = await request(app.getHttpServer())
        .get(url())
        .set('Cookie', asOtherDelegator)
        .expect(403);
      expect(res.body.code).toBe('NOT_OFFER_OWNER');
    });

    it('403 FORBIDDEN_ROLE pour un collaborateur', async () => {
      const res = await request(app.getHttpServer())
        .get(url())
        .set('Cookie', asCollaborator)
        .expect(403);
      expect(res.body.code).toBe('FORBIDDEN_ROLE');
    });

    it('404 si la tâche n’existe pas', async () => {
      taskId = crypto.randomUUID();
      await request(app.getHttpServer())
        .get(url())
        .set('Cookie', asDelegator)
        .expect(404);
    });
  });

  describe('Accepter (US-17, US-29)', () => {
    it('200 retient le candidat avec le montant ; la tâche (1 place) passe « Attribuée »', async () => {
      const res = await post(`/${ruth}/accept`, { agreedAmount: 1500 }).expect(
        200,
      );
      expect(res.body).toMatchObject({
        collaboratorId: ruth,
        status: 'selected',
        agreedAmount: 1500,
        taskStatus: 'assigned',
        candidate: { firstName: 'Ruth' },
      });
      expect(res.body.decidedAt).not.toBeNull();
      // L'offre passe « en cours » (règle 11).
      const offer = await request(app.getHttpServer())
        .get(`/api/v1/me/offers/${offerId}`)
        .set('Cookie', asDelegator)
        .expect(200);
      expect(offer.body.status).toBe('in_progress');
    });

    it('accepte les bornes du budget, refuse en dehors (400 AGREED_AMOUNT_OUT_OF_RANGE)', async () => {
      const low = await post(`/${ruth}/accept`, { agreedAmount: 999 }).expect(
        400,
      );
      expect(low.body.errors).toEqual([
        { field: 'agreedAmount', code: 'AGREED_AMOUNT_OUT_OF_RANGE' },
      ]);
      await post(`/${ruth}/accept`, { agreedAmount: 2001 }).expect(400);
      await post(`/${ruth}/accept`, { agreedAmount: 1000 }).expect(200);
    });

    it('400 si le montant manque ou n’est pas entier', async () => {
      const res = await post(`/${ruth}/accept`, {
        agreedAmount: 1500.5,
      }).expect(400);
      expect(res.body.errors).toContainEqual({
        field: 'agreedAmount',
        code: 'AGREED_AMOUNT_MUST_BE_INTEGER',
      });
      await post(`/${ruth}/accept`, {}).expect(400);
    });

    it('409 TASK_FULL : la seule place est prise', async () => {
      await post(`/${ruth}/accept`, { agreedAmount: 1500 }).expect(200);
      const res = await post(`/${koffi}/accept`, { agreedAmount: 1500 }).expect(
        409,
      );
      expect(res.body.code).toBe('TASK_FULL');
    });

    it('2 places : « En sélection » après le 1er, « Attribuée » après le 2e', async () => {
      await pool.query(
        'UPDATE offer.tasks SET places_count = 2 WHERE id = $1',
        [taskId],
      );
      const first = await post(`/${ruth}/accept`, {
        agreedAmount: 1500,
      }).expect(200);
      expect(first.body.taskStatus).toBe('selecting');
      const second = await post(`/${koffi}/accept`, {
        agreedAmount: 1200,
      }).expect(200);
      expect(second.body.taskStatus).toBe('assigned');
    });

    it('deux « Accepter » simultanés ne dépassent jamais le nombre de places', async () => {
      const [a, b] = await Promise.all([
        post(`/${ruth}/accept`, { agreedAmount: 1500 }),
        post(`/${koffi}/accept`, { agreedAmount: 1500 }),
      ]);
      expect([a.status, b.status].sort((x, y) => x - y)).toEqual([200, 409]);
      const { rows } = await pool.query(
        `SELECT count(*)::int AS n FROM offer.applications WHERE status = 'selected'`,
      );
      expect(rows[0].n).toBe(1);
    });

    it('409 APPLICATION_NOT_PENDING : une candidature refusée ne peut plus être acceptée', async () => {
      await post(`/${ruth}/reject`).expect(200);
      const res = await post(`/${ruth}/accept`, { agreedAmount: 1500 }).expect(
        409,
      );
      expect(res.body.code).toBe('APPLICATION_NOT_PENDING');
    });

    it('409 TASK_DEADLINE_PASSED si la deadline est dépassée', async () => {
      await pool.query(
        `UPDATE offer.tasks SET deadline = now() - interval '1 hour' WHERE id = $1`,
        [taskId],
      );
      const res = await post(`/${ruth}/accept`, { agreedAmount: 1500 }).expect(
        409,
      );
      expect(res.body.code).toBe('TASK_DEADLINE_PASSED');
    });

    it('404 APPLICATION_NOT_FOUND pour un collaborateur qui n’a pas postulé', async () => {
      const res = await post(`/${crypto.randomUUID()}/accept`, {
        agreedAmount: 1500,
      }).expect(404);
      expect(res.body.code).toBe('APPLICATION_NOT_FOUND');
    });

    it('403 NOT_OFFER_OWNER pour un autre délégueur, et rien ne change', async () => {
      await post(
        `/${ruth}/accept`,
        { agreedAmount: 1500 },
        asOtherDelegator,
      ).expect(403);
      const { rows } = await pool.query(
        `SELECT status FROM offer.applications WHERE collaborator_id = $1`,
        [ruth],
      );
      expect(rows[0].status).toBe('sent');
    });
  });

  describe('Refuser (US-17)', () => {
    it('200 refuse avec un motif facultatif ; la tâche ne change pas', async () => {
      const res = await post(`/${ruth}/reject`, {
        reason: '  Profil trop junior  ',
      }).expect(200);
      expect(res.body).toMatchObject({
        status: 'rejected',
        rejectionReason: 'Profil trop junior',
        taskStatus: 'published',
      });
    });

    it('le motif est facultatif', async () => {
      const res = await post(`/${ruth}/reject`).expect(200);
      expect(res.body.rejectionReason).toBeNull();
    });

    it('409 sur une candidature retenue (il faut annuler la sélection)', async () => {
      await post(`/${ruth}/accept`, { agreedAmount: 1500 }).expect(200);
      const res = await post(`/${ruth}/reject`).expect(409);
      expect(res.body.code).toBe('APPLICATION_NOT_PENDING');
    });
  });

  describe('Annuler une sélection (US-29)', () => {
    it('200 : la candidature redevient « envoyée », sans montant ; la tâche revient « En sélection »', async () => {
      await post(`/${ruth}/accept`, { agreedAmount: 1500 }).expect(200);
      const res = await post(`/${ruth}/cancel-selection`).expect(200);
      expect(res.body).toMatchObject({
        status: 'sent',
        agreedAmount: null,
        decidedAt: null,
        taskStatus: 'selecting',
      });
      // La place est libre : on peut retenir quelqu'un d'autre.
      await post(`/${koffi}/accept`, { agreedAmount: 1800 }).expect(200);
    });

    it('409 APPLICATION_NOT_SELECTED sur une candidature non retenue', async () => {
      const res = await post(`/${ruth}/cancel-selection`).expect(409);
      expect(res.body.code).toBe('APPLICATION_NOT_SELECTED');
    });

    it('409 SELECTION_ALREADY_ANSWERED si le collaborateur a déjà répondu', async () => {
      await post(`/${ruth}/accept`, { agreedAmount: 1500 }).expect(200);
      await pool.query(
        'UPDATE offer.applications SET responded_at = now() WHERE collaborator_id = $1',
        [ruth],
      );
      const res = await post(`/${ruth}/cancel-selection`).expect(409);
      expect(res.body.code).toBe('SELECTION_ALREADY_ANSWERED');
    });
  });

  it('un collaborateur ne peut plus postuler à une tâche attribuée (lien avec la tâche 6)', async () => {
    const other = await insertTask(
      pool,
      offerId,
      'published',
      'Rédaction des textes du site',
    );
    await applyAs(koffi, other);
    taskId = other;
    await post(`/${koffi}/accept`, { agreedAmount: 1500 }).expect(200);
    const res = await request(app.getHttpServer())
      .post(`/api/v1/tasks/${other}/applications`)
      .set('Cookie', asCollaborator)
      .send({})
      .expect(409);
    expect(res.body.code).toBe('TASK_NOT_OPEN');
  });
});
