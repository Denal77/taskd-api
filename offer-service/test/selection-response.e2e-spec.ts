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

const SERVICE_TOKEN = 'test-only-internal-token-0123456789-abcdef';

describe('Selection response (e2e, US-18)', () => {
  let app: INestApplication<App>;
  let pool: Pool;
  const identity = new FakeIdentityClient();
  const asDelegator = 'taskd_session=delegator-token';
  const asRuth = 'taskd_session=ruth-token';
  const asKoffi = 'taskd_session=koffi-token';
  let offerId: string;
  let taskId: string;
  let ruth: string;
  let koffi: string;

  const accept = (collaboratorId: string, amount = 1500) =>
    request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskId}/applications/${collaboratorId}/accept`)
      .set('Cookie', asDelegator)
      .send({ agreedAmount: amount });
  const respond = (
    cookie: string,
    action: 'accept-selection' | 'decline-selection',
  ) =>
    request(app.getHttpServer())
      .post(`/api/v1/me/applications/${taskId}/${action}`)
      .set('Cookie', cookie)
      .send({});
  // Simule le temps qui passe : la sélection a été décidée il y a `hours` heures.
  const ageSelection = (collaboratorId: string, hours: number) =>
    pool.query(
      `UPDATE offer.applications SET decided_at = now() - make_interval(hours => $2)
       WHERE collaborator_id = $1`,
      [collaboratorId, hours],
    );
  const taskStatus = async () =>
    (
      await pool.query<{ status: string }>(
        'SELECT status FROM offer.tasks WHERE id = $1',
        [taskId],
      )
    ).rows[0]!.status;
  const applicationStatus = async (collaboratorId: string) =>
    (
      await pool.query<{ status: string }>(
        'SELECT status FROM offer.applications WHERE collaborator_id = $1',
        [collaboratorId],
      )
    ).rows[0]!.status;

  beforeAll(async () => {
    app = await createTestApp(identity);
    pool = getPool(app);
  });

  beforeEach(async () => {
    await resetDatabase(pool);
    identity.clear();
    const delegatorId = await insertUser(pool, { delegator: true });
    ruth = await insertUser(pool, { collaborator: true });
    koffi = await insertUser(pool, { collaborator: true });
    identity.register('delegator-token', {
      id: delegatorId,
      roles: ['delegator'],
    });
    identity.register('ruth-token', {
      id: ruth,
      roles: ['collaborator'],
      profileCompleted: true,
    });
    identity.register('koffi-token', {
      id: koffi,
      roles: ['collaborator'],
      profileCompleted: true,
    });
    identity.registerSummary({
      userId: delegatorId,
      firstName: 'Ama',
      lastName: 'Doe',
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
    taskId = await insertTask(
      pool,
      offerId,
      'published',
      'Maquette de la page d’accueil',
    );
    for (const id of [ruth, koffi]) {
      await pool.query(
        'INSERT INTO offer.applications (collaborator_id, task_id) VALUES ($1, $2)',
        [id, taskId],
      );
    }
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Modale « Félicitation » (Mes candidatures)', () => {
    it('affiche le délégueur, l’offre, la tâche, le montant et la date limite de réponse', async () => {
      await accept(ruth, 1500).expect(200);
      const res = await request(app.getHttpServer())
        .get('/api/v1/me/applications')
        .set('Cookie', asRuth)
        .expect(200);
      expect(res.body[0]).toMatchObject({
        status: 'selected',
        agreedAmount: 1500,
        respondedAt: null,
        task: {
          name: 'Maquette de la page d’accueil',
          offerName: 'Refonte du site vitrine',
          delegator: { firstName: 'Ama', lastName: 'Doe' },
        },
      });
      // 48 h après la décision.
      const limit = new Date(res.body[0].respondBefore).getTime();
      const decided = new Date(res.body[0].decidedAt).getTime();
      expect(limit - decided).toBe(48 * 3_600_000);
    });
  });

  describe('Accepter la sélection', () => {
    it('200 : réponse enregistrée, la candidature reste retenue, le montant est figé', async () => {
      await accept(ruth).expect(200);
      const res = await respond(asRuth, 'accept-selection').expect(200);
      expect(res.body).toMatchObject({
        status: 'selected',
        agreedAmount: 1500,
        respondBefore: null,
      });
      expect(res.body.respondedAt).not.toBeNull();
      // Le délégueur ne peut plus annuler la sélection pour changer le montant (US-29).
      const cancel = await request(app.getHttpServer())
        .post(`/api/v1/tasks/${taskId}/applications/${ruth}/cancel-selection`)
        .set('Cookie', asDelegator)
        .expect(409);
      expect(cancel.body.code).toBe('SELECTION_ALREADY_ANSWERED');
      expect(await taskStatus()).toBe('assigned');
    });

    it('409 SELECTION_ALREADY_ANSWERED au second essai', async () => {
      await accept(ruth).expect(200);
      await respond(asRuth, 'accept-selection').expect(200);
      const res = await respond(asRuth, 'decline-selection').expect(409);
      expect(res.body.code).toBe('SELECTION_ALREADY_ANSWERED');
    });

    it('409 APPLICATION_NOT_SELECTED si la candidature n’a pas été retenue', async () => {
      const res = await respond(asKoffi, 'accept-selection').expect(409);
      expect(res.body.code).toBe('APPLICATION_NOT_SELECTED');
    });
  });

  describe('Décliner la sélection', () => {
    it('200 : « déclinée », la place se libère, la tâche revient « En sélection »', async () => {
      await accept(ruth).expect(200);
      expect(await taskStatus()).toBe('assigned');
      const res = await respond(asRuth, 'decline-selection').expect(200);
      expect(res.body.status).toBe('declined');
      expect(await taskStatus()).toBe('selecting');
      // Le délégueur peut retenir quelqu'un d'autre.
      await accept(koffi).expect(200);
    });
  });

  describe('Qui peut répondre', () => {
    it('403 FORBIDDEN_ROLE pour un délégueur', async () => {
      await accept(ruth).expect(200);
      const res = await respond(asDelegator, 'accept-selection').expect(403);
      expect(res.body.code).toBe('FORBIDDEN_ROLE');
    });

    it('un autre collaborateur ne peut pas répondre à la place du retenu', async () => {
      await accept(ruth).expect(200);
      // Koffi a une candidature « envoyée », pas retenue : il ne peut rien accepter.
      await respond(asKoffi, 'accept-selection').expect(409);
      expect(await applicationStatus(ruth)).toBe('selected');
    });

    it('404 sans candidature sur cette tâche', async () => {
      taskId = await insertTask(
        pool,
        offerId,
        'published',
        'Rédaction des textes du site',
      );
      const res = await respond(asRuth, 'accept-selection').expect(404);
      expect(res.body.code).toBe('APPLICATION_NOT_FOUND');
    });
  });

  describe('Délai de 48 h (expiration à la lecture, décision A)', () => {
    it('409 SELECTION_EXPIRED après 48 h, et la place est libérée', async () => {
      await accept(ruth).expect(200);
      await ageSelection(ruth, 49);
      const res = await respond(asRuth, 'accept-selection').expect(409);
      expect(res.body.code).toBe('SELECTION_EXPIRED');
      expect(await applicationStatus(ruth)).toBe('expired');
      expect(await taskStatus()).toBe('selecting');
    });

    it('à 47 h, la réponse est encore possible', async () => {
      await accept(ruth).expect(200);
      await ageSelection(ruth, 47);
      await respond(asRuth, 'accept-selection').expect(200);
    });

    it('la liste des candidats du délégueur montre l’expiration et permet d’en retenir un autre', async () => {
      await accept(ruth).expect(200);
      await ageSelection(ruth, 49);
      const list = await request(app.getHttpServer())
        .get(`/api/v1/tasks/${taskId}/applications`)
        .set('Cookie', asDelegator)
        .expect(200);
      expect(
        list.body.find(
          (c: { collaboratorId: string }) => c.collaboratorId === ruth,
        ).status,
      ).toBe('expired');
      await accept(koffi).expect(200);
    });

    it('« Mes offres » recalcule le statut : l’offre n’est plus « en cours »', async () => {
      await accept(ruth).expect(200);
      await ageSelection(ruth, 49);
      const offer = await request(app.getHttpServer())
        .get(`/api/v1/me/offers/${offerId}`)
        .set('Cookie', asDelegator)
        .expect(200);
      expect(offer.body.status).toBe('pending');
    });

    it('une tâche libérée par expiration accepte de nouveau des candidatures', async () => {
      await pool.query(
        `DELETE FROM offer.applications WHERE collaborator_id = $1`,
        [koffi],
      );
      await accept(ruth).expect(200);
      await ageSelection(ruth, 49);
      await request(app.getHttpServer())
        .post(`/api/v1/tasks/${taskId}/applications`)
        .set('Cookie', asKoffi)
        .send({})
        .expect(201);
    });
  });

  describe('POST /internal/jobs/expire-selections', () => {
    it('200 avec le jeton de service : expire et compte les sélections dépassées', async () => {
      await accept(ruth).expect(200);
      await ageSelection(ruth, 49);
      const res = await request(app.getHttpServer())
        .post('/internal/jobs/expire-selections')
        .set('x-service-token', SERVICE_TOKEN)
        .expect(200);
      expect(res.body).toEqual({ expired: 1 });
      // Rejouable : la seconde fois, il n'y a plus rien à faire.
      const again = await request(app.getHttpServer())
        .post('/internal/jobs/expire-selections')
        .set('x-service-token', SERVICE_TOKEN)
        .expect(200);
      expect(again.body).toEqual({ expired: 0 });
    });

    it('401 sans jeton de service', async () => {
      await request(app.getHttpServer())
        .post('/internal/jobs/expire-selections')
        .expect(401);
    });

    it('404 sous le préfixe public /api/v1', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/internal/jobs/expire-selections')
        .set('x-service-token', SERVICE_TOKEN)
        .expect(404);
    });
  });
});
