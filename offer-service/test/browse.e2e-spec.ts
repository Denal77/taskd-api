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
  resetStorage,
} from './helpers/database.js';

const PDF = Buffer.from('%PDF-1.7\nfake pdf body');

describe('Browse open tasks (e2e, US-20, US-21)', () => {
  let app: INestApplication<App>;
  let pool: Pool;
  const identity = new FakeIdentityClient();
  const asDelegator = 'taskd_session=delegator-token';
  const asRuth = 'taskd_session=ruth-token';
  let delegatorId: string;
  let ruth: string;
  let offerId: string;
  let design: string;
  let web: string;

  const browse = (query = '', cookie = asRuth) =>
    request(app.getHttpServer())
      .get(`/api/v1/tasks${query}`)
      .set('Cookie', cookie);
  const names = (body: { items: { name: string }[] }) =>
    body.items.map((t) => t.name);

  // Une tâche publiée, avec ses compétences.
  async function openTask(
    name: string,
    skillIds: string[],
    status = 'published',
  ): Promise<string> {
    const id = await insertTask(pool, offerId, status, name);
    for (const skillId of skillIds) {
      await pool.query(
        'INSERT INTO offer.task_skills (task_id, skill_id) VALUES ($1, $2)',
        [id, skillId],
      );
    }
    return id;
  }

  beforeAll(async () => {
    app = await createTestApp(identity);
    pool = getPool(app);
  });

  beforeEach(async () => {
    await resetDatabase(pool);
    await resetStorage();
    identity.clear();
    delegatorId = await insertUser(pool, { delegator: true });
    ruth = await insertUser(pool, { collaborator: true });
    identity.register('delegator-token', {
      id: delegatorId,
      roles: ['delegator'],
    });
    identity.register('ruth-token', {
      id: ruth,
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
    [design, web] = await insertSkills(pool, [
      'Design graphique',
      'Développement web',
    ]);
    const offer = await request(app.getHttpServer())
      .post('/api/v1/me/offers')
      .set('Cookie', asDelegator)
      .send({
        name: 'Refonte du site vitrine',
        budget: { min: 50000, max: 100000 },
      })
      .expect(201);
    offerId = (offer.body as { id: string }).id;
  });

  afterAll(async () => {
    await resetStorage();
    await app.close();
  });

  describe('GET /tasks (US-20)', () => {
    it('montre seulement les tâches ouvertes, avec une place, à la deadline future', async () => {
      await openTask('Tâche publiée', [design]);
      await openTask('Tâche en sélection', [design], 'selecting');
      await openTask('Tâche brouillon', [design], 'draft');
      await openTask('Tâche annulée', [design], 'cancelled');
      await openTask('Tâche attribuée', [design], 'assigned');
      const expired = await openTask('Tâche expirée', [design]);
      await pool.query(
        `UPDATE offer.tasks SET deadline = now() - interval '1 hour' WHERE id = $1`,
        [expired],
      );
      const full = await openTask('Tâche complète', [design], 'selecting');
      await pool.query(
        `INSERT INTO offer.applications (collaborator_id, task_id, status, decided_at, agreed_amount)
         VALUES ($1, $2, 'selected', now(), 1500)`,
        [await insertUser(pool, { collaborator: true }), full],
      );

      const res = await browse().expect(200);
      expect(names(res.body).sort()).toEqual([
        'Tâche en sélection',
        'Tâche publiée',
      ]);
      expect(res.body).toMatchObject({
        page: 1,
        pageSize: 10,
        total: 2,
        hasMore: false,
      });
    });

    it('affiche la carte : compétences, budget, deadline, délégueur, places restantes', async () => {
      await openTask('Maquette de la page d’accueil', [design, web]);
      const res = await browse().expect(200);
      expect(res.body.items[0]).toMatchObject({
        name: 'Maquette de la page d’accueil',
        imageUrl: null,
        budget: { currency: 'XOF', min: 1000, max: 2000 },
        placesLeft: 1,
        offerName: 'Refonte du site vitrine',
        delegator: { firstName: 'Ama', lastName: 'Doe', averageRating: null },
        myApplicationStatus: null,
      });
      expect(
        res.body.items[0].skills.map((s: { name: string }) => s.name),
      ).toEqual(['Design graphique', 'Développement web']);
    });

    it('10 par page, la plus récente d’abord', async () => {
      for (let i = 1; i <= 12; i++) {
        await openTask(`Tâche numéro ${String(i).padStart(2, '0')}`, [design]);
      }
      const page1 = await browse().expect(200);
      expect(page1.body.items).toHaveLength(10);
      expect(page1.body.items[0].name).toBe('Tâche numéro 12');
      expect(page1.body.hasMore).toBe(true);
      const page2 = await browse('?page=2').expect(200);
      expect(page2.body.items).toHaveLength(2);
      expect(page2.body.hasMore).toBe(false);
    });

    it('recherche dans le titre, la description et les compétences, sans accents', async () => {
      await openTask('Création de logo', [design]);
      await openTask('Site e-commerce', [web]);
      expect(
        names((await browse('?search=CREATION').expect(200)).body),
      ).toEqual(['Création de logo']);
      // « developpement » n'est que dans le nom d'une compétence.
      expect(
        names((await browse('?search=developpement').expect(200)).body),
      ).toEqual(['Site e-commerce']);
    });

    it('filtres de compétence cumulés : au moins une des compétences', async () => {
      await openTask('Logo de marque', [design]);
      await openTask('Site vitrine', [web]);
      const one = await browse(`?skillIds=${design}`).expect(200);
      expect(names(one.body)).toEqual(['Logo de marque']);
      const both = await browse(`?skillIds=${design},${web}`).expect(200);
      expect(both.body.total).toBe(2);
    });

    it('« Candidature envoyée » : myApplicationStatus est rempli après avoir postulé', async () => {
      const id = await openTask('Logo de marque', [design]);
      await request(app.getHttpServer())
        .post(`/api/v1/tasks/${id}/applications`)
        .set('Cookie', asRuth)
        .send({})
        .expect(201);
      const res = await browse().expect(200);
      expect(res.body.items[0].myApplicationStatus).toBe('sent');
    });

    it('400 sur des filtres invalides ; 403 pour un délégueur', async () => {
      const bad = await browse('?search=a&skillIds=xyz').expect(400);
      const codes = (bad.body.errors as { code: string }[]).map((e) => e.code);
      expect(codes).toEqual(
        expect.arrayContaining(['SEARCH_TOO_SHORT', 'SKILL_ID_INVALID']),
      );
      await browse('', asDelegator).expect(403);
    });
  });

  describe('GET /tasks/:taskId (US-21)', () => {
    it('affiche le détail complet : description entière, fichiers, quiz, peut postuler', async () => {
      const id = await openTask('Maquette de la page d’accueil', [design]);
      await pool.query(
        `UPDATE offer.tasks SET description = repeat('x', 300) WHERE id = $1`,
        [id],
      );
      const res = await browse(`/${id}`).expect(200);
      expect(res.body).toMatchObject({
        id,
        requiredLevel: 'beginner',
        placesLeft: 1,
        files: [],
        quiz: { hasQuiz: false, questionCount: 0 },
        canApply: true,
        delegator: { firstName: 'Ama' },
      });
      expect(res.body.description).toHaveLength(300);
    });

    it('canApply est false après avoir postulé', async () => {
      const id = await openTask('Logo de marque', [design]);
      await request(app.getHttpServer())
        .post(`/api/v1/tasks/${id}/applications`)
        .set('Cookie', asRuth)
        .send({})
        .expect(201);
      const res = await browse(`/${id}`).expect(200);
      expect(res.body).toMatchObject({
        canApply: false,
        myApplicationStatus: 'sent',
      });
    });

    it('404 « Offre introuvable » pour une tâche inexistante, en brouillon ou annulée', async () => {
      await browse(`/${crypto.randomUUID()}`).expect(404);
      const draft = await openTask('Brouillon', [design], 'draft');
      await browse(`/${draft}`).expect(404);
      const cancelled = await openTask('Annulée', [design], 'cancelled');
      const res = await browse(`/${cancelled}`).expect(404);
      expect(res.body.code).toBe('TASK_NOT_FOUND');
    });

    it('liste les pièces jointes et donne un lien signé de 15 minutes', async () => {
      // Le délégueur prépare une tâche en brouillon avec un fichier, puis la publie.
      const task = await request(app.getHttpServer())
        .post(`/api/v1/me/offers/${offerId}/tasks`)
        .set('Cookie', asDelegator)
        .send({
          name: 'Maquette de la page d’accueil',
          description:
            'Réaliser la maquette complète de la page d’accueil du site.',
          deadline: new Date(Date.now() + 7 * 86_400_000)
            .toISOString()
            .slice(0, 10),
          skillIds: [design],
          requiredLevel: 'beginner',
          budget: { min: 30000, max: 60000 },
        })
        .expect(201);
      const taskId = (task.body as { id: string }).id;
      const file = await request(app.getHttpServer())
        .post(`/api/v1/me/offers/${offerId}/tasks/${taskId}/files`)
        .set('Cookie', asDelegator)
        .attach('file', PDF, 'cahier.pdf')
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/v1/me/offers/${offerId}/tasks/${taskId}/publish`)
        .set('Cookie', asDelegator)
        .expect(200);

      const detail = await browse(`/${taskId}`).expect(200);
      expect(detail.body.files).toEqual([
        { id: file.body.id, name: 'cahier.pdf', type: 'pdf', size: PDF.length },
      ]);

      const link = await browse(`/${taskId}/files/${file.body.id}/link`).expect(
        200,
      );
      const download = await request(app.getHttpServer())
        .get(link.body.url)
        .set('Cookie', asRuth)
        .buffer(true)
        .expect(200);
      expect(Buffer.from(download.body as Buffer).equals(PDF)).toBe(true);
    });
  });

  describe('CORS (CDC §13)', () => {
    it('autorise le front déclaré, avec les cookies', async () => {
      const res = await request(app.getHttpServer())
        .options('/api/v1/tasks')
        .set('Origin', 'http://localhost:5173')
        .set('Access-Control-Request-Method', 'GET');
      expect(res.headers['access-control-allow-origin']).toBe(
        'http://localhost:5173',
      );
      expect(res.headers['access-control-allow-credentials']).toBe('true');
    });

    it('n’autorise pas un autre site', async () => {
      const res = await request(app.getHttpServer())
        .options('/api/v1/tasks')
        .set('Origin', 'https://pirate.example')
        .set('Access-Control-Request-Method', 'GET');
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });
  });
});
