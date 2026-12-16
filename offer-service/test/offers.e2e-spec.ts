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

// Une offre valide, qu'on modifie test par test.
const validOffer = () => ({
  name: 'Refonte du site vitrine',
  description: 'Nouveau site pour la boutique',
  budget: { currency: 'XOF', min: 100000, max: 500000 },
});

describe('Offers (e2e)', () => {
  let app: INestApplication<App>;
  let pool: Pool;
  const identity = new FakeIdentityClient();
  let delegatorId: string;
  // Cookies prêts à l'emploi.
  const asDelegator = 'taskd_session=delegator-token';
  const asOtherDelegator = 'taskd_session=other-token';
  const asCollaborator = 'taskd_session=collaborator-token';

  beforeAll(async () => {
    app = await createTestApp(identity);
    pool = getPool(app);
  });

  beforeEach(async () => {
    await resetDatabase(pool);
    identity.clear();
    delegatorId = await insertUser(pool, { delegator: true });
    const otherId = await insertUser(pool, { delegator: true });
    const collaboratorId = await insertUser(pool, { collaborator: true });
    identity.register('delegator-token', {
      id: delegatorId,
      roles: ['delegator'],
    });
    identity.register('other-token', { id: otherId, roles: ['delegator'] });
    identity.register('collaborator-token', {
      id: collaboratorId,
      roles: ['collaborator'],
    });
  });

  afterAll(async () => {
    await app.close();
  });

  // Raccourci : crée une offre par l'API et renvoie son id.
  async function createOffer(body: object = validOffer()): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/api/v1/me/offers')
      .set('Cookie', asDelegator)
      .send(body)
      .expect(201);
    return (res.body as { id: string }).id;
  }

  describe('Accès', () => {
    it('401 sans cookie', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/me/offers')
        .expect(401);
      expect(res.body.code).toBe('UNAUTHENTICATED');
    });

    it('401 avec une session inconnue', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/me/offers')
        .set('Cookie', 'taskd_session=nope')
        .expect(401);
    });

    it('403 pour un collaborateur', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/me/offers')
        .set('Cookie', asCollaborator)
        .expect(403);
      expect(res.body.code).toBe('FORBIDDEN_ROLE');
    });
  });

  describe('POST /me/offers', () => {
    it('201 crée une offre en brouillon', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/me/offers')
        .set('Cookie', asDelegator)
        .send(validOffer())
        .expect(201);
      expect(res.body).toMatchObject({
        name: 'Refonte du site vitrine',
        description: 'Nouveau site pour la boutique',
        budget: { currency: 'XOF', min: 100000, max: 500000 },
        status: 'draft',
        taskCount: 0,
        applicationCount: 0,
        nearestDeadline: null,
        skills: [],
      });
      // Le propriétaire est bien le délégueur connecté, pas une valeur envoyée par le client.
      const { rows } = await pool.query(
        'SELECT delegator_id FROM offer.offers',
      );
      expect(rows[0].delegator_id).toBe(delegatorId);
    });

    it('XOF par défaut et description vide → null', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/me/offers')
        .set('Cookie', asDelegator)
        .send({
          name: '  Logo  ',
          description: '   ',
          budget: { min: 1, max: 2 },
        })
        .expect(400);
      // "  Logo  " fait 4 caractères après trim : trop court.
      expect(res.body.errors).toContainEqual({
        field: 'name',
        code: 'NAME_TOO_SHORT',
      });

      const ok = await request(app.getHttpServer())
        .post('/api/v1/me/offers')
        .set('Cookie', asDelegator)
        .send({
          name: 'Logo de marque',
          description: '   ',
          budget: { min: 1, max: 2 },
        })
        .expect(201);
      expect(ok.body.budget.currency).toBe('XOF');
      expect(ok.body.description).toBeNull();
    });

    it('400 si min >= max', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/me/offers')
        .set('Cookie', asDelegator)
        .send({ ...validOffer(), budget: { min: 500, max: 500 } })
        .expect(400);
      expect(res.body.errors).toContainEqual({
        field: 'budget',
        code: 'BUDGET_RANGE_INVALID',
      });
    });

    it('400 si montant négatif, décimal ou devise invalide', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/me/offers')
        .set('Cookie', asDelegator)
        .send({
          ...validOffer(),
          budget: { currency: 'xof', min: -5, max: 10.5 },
        })
        .expect(400);
      expect(res.body.errors).toEqual(
        expect.arrayContaining([
          { field: 'budget.currency', code: 'CURRENCY_INVALID' },
          { field: 'budget.min', code: 'BUDGET_MUST_BE_POSITIVE' },
          { field: 'budget.max', code: 'BUDGET_MUST_BE_INTEGER' },
        ]),
      );
    });

    it('400 si champ inconnu (ex. delegatorId)', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/me/offers')
        .set('Cookie', asDelegator)
        .send({
          ...validOffer(),
          delegatorId: '00000000-0000-0000-0000-000000000000',
        })
        .expect(400);
      expect(res.body.errors[0].code).toBe('UNKNOWN_FIELD');
    });

    it('400 si nom manquant', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/me/offers')
        .set('Cookie', asDelegator)
        .send({ budget: { min: 1, max: 2 } })
        .expect(400);
      expect(res.body.errors).toContainEqual({
        field: 'name',
        code: 'NAME_REQUIRED',
      });
    });
  });

  describe('GET /me/offers', () => {
    it('pagine par 5, la plus récente d’abord', async () => {
      for (let i = 1; i <= 7; i++) {
        await createOffer({ ...validOffer(), name: `Offre numéro ${i}` });
      }
      const page1 = await request(app.getHttpServer())
        .get('/api/v1/me/offers')
        .set('Cookie', asDelegator)
        .expect(200);
      expect(page1.body).toMatchObject({
        page: 1,
        pageSize: 5,
        total: 7,
        hasMore: true,
      });
      expect(page1.body.items).toHaveLength(5);
      expect(page1.body.items[0].name).toBe('Offre numéro 7');

      const page2 = await request(app.getHttpServer())
        .get('/api/v1/me/offers?page=2')
        .set('Cookie', asDelegator)
        .expect(200);
      expect(page2.body).toMatchObject({ page: 2, total: 7, hasMore: false });
      expect(page2.body.items).toHaveLength(2);
    });

    it('ne montre jamais les offres d’un autre délégueur', async () => {
      await createOffer();
      const res = await request(app.getHttpServer())
        .get('/api/v1/me/offers')
        .set('Cookie', asOtherDelegator)
        .expect(200);
      expect(res.body.total).toBe(0);
      expect(res.body.items).toEqual([]);
    });

    it('recherche sans tenir compte des accents ni des majuscules', async () => {
      await createOffer({ ...validOffer(), name: 'Création de logo' });
      await createOffer({ ...validOffer(), name: 'Rédaction web' });
      const res = await request(app.getHttpServer())
        .get('/api/v1/me/offers?search=CREATION')
        .set('Cookie', asDelegator)
        .expect(200);
      expect(res.body.items.map((o: { name: string }) => o.name)).toEqual([
        'Création de logo',
      ]);
    });

    it('recherche aussi dans la description (US-15)', async () => {
      await createOffer({
        ...validOffer(),
        name: 'Projet alpha',
        description: 'Boutique en ligne de pagnes',
      });
      await createOffer({
        ...validOffer(),
        name: 'Projet beta',
        description: null,
      });
      const res = await request(app.getHttpServer())
        .get('/api/v1/me/offers?search=pagnes')
        .set('Cookie', asDelegator)
        .expect(200);
      expect(res.body.items.map((o: { name: string }) => o.name)).toEqual([
        'Projet alpha',
      ]);
    });

    it('% et _ sont des lettres, pas des jokers', async () => {
      await createOffer({ ...validOffer(), name: 'Remise 100% client' });
      await createOffer({ ...validOffer(), name: 'Autre offre test' });
      const res = await request(app.getHttpServer())
        .get('/api/v1/me/offers?search=0%25')
        .set('Cookie', asDelegator)
        .expect(200);
      expect(res.body.total).toBe(1);
    });

    it('400 si la recherche fait moins de 2 caractères', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/me/offers?search=a')
        .set('Cookie', asDelegator)
        .expect(400);
      expect(res.body.errors).toContainEqual({
        field: 'search',
        code: 'SEARCH_TOO_SHORT',
      });
    });

    it('400 si page ou statut invalide', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/me/offers?page=0&status=nimporte')
        .set('Cookie', asDelegator)
        .expect(400);
      expect(res.body.errors).toEqual(
        expect.arrayContaining([
          { field: 'page', code: 'PAGE_INVALID' },
          { field: 'status', code: 'STATUS_INVALID' },
        ]),
      );
    });

    it('statut calculé depuis les tâches, et filtre par statut', async () => {
      const draft = await createOffer({
        ...validOffer(),
        name: 'Offre brouillon',
      });
      await insertTask(pool, draft, 'draft');
      const pending = await createOffer({
        ...validOffer(),
        name: 'Offre en attente',
      });
      await insertTask(pool, pending, 'published');
      const running = await createOffer({
        ...validOffer(),
        name: 'Offre en cours',
      });
      await insertTask(pool, running, 'published');
      await insertTask(pool, running, 'in_progress');
      const done = await createOffer({
        ...validOffer(),
        name: 'Offre terminée',
      });
      await insertTask(pool, done, 'closed');
      await insertTask(pool, done, 'cancelled');

      const all = await request(app.getHttpServer())
        .get('/api/v1/me/offers')
        .set('Cookie', asDelegator)
        .expect(200);
      const byName = Object.fromEntries(
        all.body.items.map((o: { name: string; status: string }) => [
          o.name,
          o.status,
        ]),
      );
      expect(byName).toEqual({
        'Offre brouillon': 'draft',
        'Offre en attente': 'pending',
        'Offre en cours': 'in_progress',
        'Offre terminée': 'completed',
      });

      const filtered = await request(app.getHttpServer())
        .get('/api/v1/me/offers?status=in_progress')
        .set('Cookie', asDelegator)
        .expect(200);
      expect(filtered.body.total).toBe(1);
      expect(filtered.body.items[0]).toMatchObject({
        name: 'Offre en cours',
        taskCount: 2,
      });
    });
  });

  describe('GET /me/offers/:id', () => {
    it('200 pour son offre', async () => {
      const id = await createOffer();
      const res = await request(app.getHttpServer())
        .get(`/api/v1/me/offers/${id}`)
        .set('Cookie', asDelegator)
        .expect(200);
      expect(res.body.id).toBe(id);
    });

    it('404 pour l’offre d’un autre délégueur', async () => {
      const id = await createOffer();
      const res = await request(app.getHttpServer())
        .get(`/api/v1/me/offers/${id}`)
        .set('Cookie', asOtherDelegator)
        .expect(404);
      expect(res.body.code).toBe('OFFER_NOT_FOUND');
    });

    it('400 si l’id n’est pas un UUID', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/me/offers/abc')
        .set('Cookie', asDelegator)
        .expect(400);
    });
  });

  describe('PATCH /me/offers/:id', () => {
    it('200 modifie seulement les champs envoyés', async () => {
      const id = await createOffer();
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/me/offers/${id}`)
        .set('Cookie', asDelegator)
        .send({ name: 'Nouveau nom de l’offre' })
        .expect(200);
      expect(res.body).toMatchObject({
        name: 'Nouveau nom de l’offre',
        description: 'Nouveau site pour la boutique',
        budget: { min: 100000, max: 500000 },
      });
    });

    it('400 si corps vide', async () => {
      const id = await createOffer();
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/me/offers/${id}`)
        .set('Cookie', asDelegator)
        .send({})
        .expect(400);
      expect(res.body.errors[0].code).toBe('NOTHING_TO_UPDATE');
    });

    it('404 pour l’offre d’un autre délégueur (et rien ne change)', async () => {
      const id = await createOffer();
      await request(app.getHttpServer())
        .patch(`/api/v1/me/offers/${id}`)
        .set('Cookie', asOtherDelegator)
        .send({ name: 'Piratage du nom' })
        .expect(404);
      const { rows } = await pool.query(
        'SELECT name FROM offer.offers WHERE id = $1',
        [id],
      );
      expect(rows[0].name).toBe('Refonte du site vitrine');
    });
  });

  describe('DELETE /me/offers/:id', () => {
    it('204 supprime une offre en brouillon et ses tâches en brouillon', async () => {
      const id = await createOffer();
      await insertTask(pool, id, 'draft');
      await request(app.getHttpServer())
        .delete(`/api/v1/me/offers/${id}`)
        .set('Cookie', asDelegator)
        .expect(204);
      const offers = await pool.query('SELECT 1 FROM offer.offers');
      const tasks = await pool.query('SELECT 1 FROM offer.tasks');
      expect(offers.rowCount).toBe(0);
      expect(tasks.rowCount).toBe(0);
    });

    it('409 si une tâche est publiée (et rien n’est supprimé)', async () => {
      const id = await createOffer();
      await insertTask(pool, id, 'draft');
      await insertTask(pool, id, 'published');
      const res = await request(app.getHttpServer())
        .delete(`/api/v1/me/offers/${id}`)
        .set('Cookie', asDelegator)
        .expect(409);
      expect(res.body.code).toBe('OFFER_NOT_DRAFT');
      const tasks = await pool.query('SELECT 1 FROM offer.tasks');
      expect(tasks.rowCount).toBe(2);
    });

    it('404 pour l’offre d’un autre délégueur', async () => {
      const id = await createOffer();
      await request(app.getHttpServer())
        .delete(`/api/v1/me/offers/${id}`)
        .set('Cookie', asOtherDelegator)
        .expect(404);
    });
  });
});
