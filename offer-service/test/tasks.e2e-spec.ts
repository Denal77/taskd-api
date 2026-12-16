import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from './helpers/test-app.js';
import { FakeIdentityClient } from './helpers/fake-identity.client.js';
import {
  daysFromNow,
  getPool,
  insertSkills,
  insertTask,
  insertUser,
  resetDatabase,
} from './helpers/database.js';

describe('Tasks (e2e)', () => {
  let app: INestApplication<App>;
  let pool: Pool;
  const identity = new FakeIdentityClient();
  const asDelegator = 'taskd_session=delegator-token';
  const asOtherDelegator = 'taskd_session=other-token';
  const asCollaborator = 'taskd_session=collaborator-token';
  let offerId: string;
  let skillIds: string[];

  // Une tâche valide (étapes 1 et 3), qu'on modifie test par test.
  const validTask = () => ({
    name: 'Maquette de la page d’accueil',
    description: 'Réaliser la maquette complète de la page d’accueil du site.',
    deadline: daysFromNow(7),
    skillIds: [skillIds[0], skillIds[1]],
    requiredLevel: 'intermediate',
    budget: { min: 30000, max: 60000 },
  });

  const tasksUrl = () => `/api/v1/me/offers/${offerId}/tasks`;

  async function createTask(body: object = validTask()): Promise<string> {
    const res = await request(app.getHttpServer())
      .post(tasksUrl())
      .set('Cookie', asDelegator)
      .send(body)
      .expect(201);
    return (res.body as { id: string }).id;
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
    skillIds = await insertSkills(pool, [
      'Design graphique',
      'UI/UX design',
      'Rédaction web',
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
    await app.close();
  });

  describe('GET /skills', () => {
    it('200 liste le référentiel trié, pour tout utilisateur connecté', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/skills')
        .set('Cookie', asCollaborator)
        .expect(200);
      expect(res.body.map((s: { name: string }) => s.name)).toEqual([
        'Design graphique',
        'Rédaction web',
        'UI/UX design',
      ]);
    });

    it('401 sans session', async () => {
      await request(app.getHttpServer()).get('/api/v1/skills').expect(401);
    });
  });

  describe('POST /tasks/validate-step1', () => {
    const step1 = () => {
      const { name, description, deadline } = validTask();
      return { name, description, deadline };
    };

    it('204 si l’étape 1 est valide, et rien n’est enregistré', async () => {
      await request(app.getHttpServer())
        .post(`${tasksUrl()}/validate-step1`)
        .set('Cookie', asDelegator)
        .send(step1())
        .expect(204);
      const { rowCount } = await pool.query('SELECT 1 FROM offer.tasks');
      expect(rowCount).toBe(0);
    });

    it('400 pour chaque champ invalide', async () => {
      const res = await request(app.getHttpServer())
        .post(`${tasksUrl()}/validate-step1`)
        .set('Cookie', asDelegator)
        .send({
          name: 'abc',
          description: 'trop court',
          deadline: daysFromNow(0),
        })
        .expect(400);
      expect(res.body.errors).toEqual(
        expect.arrayContaining([
          { field: 'name', code: 'NAME_TOO_SHORT' },
          { field: 'description', code: 'DESCRIPTION_TOO_SHORT' },
          { field: 'deadline', code: 'DEADLINE_TOO_SOON' },
        ]),
      );
    });

    it('400 si la deadline n’est pas une date', async () => {
      const res = await request(app.getHttpServer())
        .post(`${tasksUrl()}/validate-step1`)
        .set('Cookie', asDelegator)
        .send({ ...step1(), deadline: '31/12/2026' })
        .expect(400);
      expect(res.body.errors).toContainEqual({
        field: 'deadline',
        code: 'DEADLINE_INVALID',
      });
    });

    it('409 si le nom existe déjà dans l’offre', async () => {
      await createTask();
      const res = await request(app.getHttpServer())
        .post(`${tasksUrl()}/validate-step1`)
        .set('Cookie', asDelegator)
        .send(step1())
        .expect(409);
      expect(res.body.code).toBe('TASK_NAME_TAKEN');
    });

    it('404 sur l’offre d’un autre délégueur', async () => {
      await request(app.getHttpServer())
        .post(`${tasksUrl()}/validate-step1`)
        .set('Cookie', asOtherDelegator)
        .send(step1())
        .expect(404);
    });
  });

  describe('POST /tasks', () => {
    it('201 crée une tâche en brouillon avec ses compétences et la devise de l’offre', async () => {
      const res = await request(app.getHttpServer())
        .post(tasksUrl())
        .set('Cookie', asDelegator)
        .send(validTask())
        .expect(201);
      expect(res.body).toMatchObject({
        offerId,
        name: 'Maquette de la page d’accueil',
        status: 'draft',
        requiredLevel: 'intermediate',
        budget: { currency: 'XOF', min: 30000, max: 60000 },
        placesCount: 1,
        warnings: [],
      });
      expect(res.body.skills.map((s: { name: string }) => s.name)).toEqual([
        'Design graphique',
        'UI/UX design',
      ]);
    });

    it('403 pour un collaborateur', async () => {
      await request(app.getHttpServer())
        .post(tasksUrl())
        .set('Cookie', asCollaborator)
        .send(validTask())
        .expect(403);
    });

    it('404 sur l’offre d’un autre délégueur', async () => {
      const res = await request(app.getHttpServer())
        .post(tasksUrl())
        .set('Cookie', asOtherDelegator)
        .send(validTask())
        .expect(404);
      expect(res.body.code).toBe('OFFER_NOT_FOUND');
    });

    it('400 : compétences absentes, trop nombreuses ou en double', async () => {
      const none = await request(app.getHttpServer())
        .post(tasksUrl())
        .set('Cookie', asDelegator)
        .send({ ...validTask(), skillIds: [] })
        .expect(400);
      expect(none.body.errors).toContainEqual({
        field: 'skillIds',
        code: 'SKILLS_REQUIRED',
      });

      const nine = Array.from({ length: 9 }, () => crypto.randomUUID());
      const tooMany = await request(app.getHttpServer())
        .post(tasksUrl())
        .set('Cookie', asDelegator)
        .send({ ...validTask(), skillIds: nine })
        .expect(400);
      expect(tooMany.body.errors).toContainEqual({
        field: 'skillIds',
        code: 'SKILLS_TOO_MANY',
      });

      const twice = await request(app.getHttpServer())
        .post(tasksUrl())
        .set('Cookie', asDelegator)
        .send({ ...validTask(), skillIds: [skillIds[0], skillIds[0]] })
        .expect(400);
      expect(twice.body.errors).toContainEqual({
        field: 'skillIds',
        code: 'SKILLS_DUPLICATED',
      });
    });

    it('400 SKILL_NOT_FOUND si une compétence n’existe pas dans le référentiel', async () => {
      const res = await request(app.getHttpServer())
        .post(tasksUrl())
        .set('Cookie', asDelegator)
        .send({ ...validTask(), skillIds: [skillIds[0], crypto.randomUUID()] })
        .expect(400);
      expect(res.body.errors).toEqual([
        { field: 'skillIds', code: 'SKILL_NOT_FOUND' },
      ]);
      const { rowCount } = await pool.query('SELECT 1 FROM offer.tasks');
      expect(rowCount).toBe(0);
    });

    it('400 : niveau inconnu, budget inversé, devise envoyée', async () => {
      const res = await request(app.getHttpServer())
        .post(tasksUrl())
        .set('Cookie', asDelegator)
        .send({
          ...validTask(),
          requiredLevel: 'guru',
          budget: { min: 60000, max: 30000, currency: 'EUR' },
        })
        .expect(400);
      expect(res.body.errors).toEqual(
        expect.arrayContaining([
          { field: 'requiredLevel', code: 'REQUIRED_LEVEL_INVALID' },
          { field: 'budget', code: 'UNKNOWN_FIELD' },
        ]),
      );
      const inverted = await request(app.getHttpServer())
        .post(tasksUrl())
        .set('Cookie', asDelegator)
        .send({ ...validTask(), budget: { min: 60000, max: 30000 } })
        .expect(400);
      expect(inverted.body.errors).toContainEqual({
        field: 'budget',
        code: 'BUDGET_RANGE_INVALID',
      });
    });

    it('409 TASK_NAME_TAKEN si le nom existe déjà dans l’offre', async () => {
      await createTask();
      const res = await request(app.getHttpServer())
        .post(tasksUrl())
        .set('Cookie', asDelegator)
        .send(validTask())
        .expect(409);
      expect(res.body.code).toBe('TASK_NAME_TAKEN');
    });

    it('409 OFFER_TASK_LIMIT_REACHED à la 11e tâche', async () => {
      for (let i = 1; i <= 10; i++) {
        await createTask({ ...validTask(), name: `Tâche numéro ${i}` });
      }
      const res = await request(app.getHttpServer())
        .post(tasksUrl())
        .set('Cookie', asDelegator)
        .send({ ...validTask(), name: 'Tâche numéro 11' })
        .expect(409);
      expect(res.body.code).toBe('OFFER_TASK_LIMIT_REACHED');
    });

    it('avertit sans bloquer si les budgets max dépassent celui de l’offre', async () => {
      // Offre : max 100 000. 60 000 + 60 000 = 120 000.
      await createTask();
      const res = await request(app.getHttpServer())
        .post(tasksUrl())
        .set('Cookie', asDelegator)
        .send({ ...validTask(), name: 'Deuxième tâche du projet' })
        .expect(201);
      expect(res.body.warnings).toEqual(['TASKS_BUDGET_EXCEEDS_OFFER']);
    });
  });

  describe('GET /tasks', () => {
    it('liste les tâches de l’offre dans l’ordre de création', async () => {
      await createTask({ ...validTask(), name: 'Première tâche' });
      await createTask({ ...validTask(), name: 'Seconde tâche' });
      const res = await request(app.getHttpServer())
        .get(tasksUrl())
        .set('Cookie', asDelegator)
        .expect(200);
      expect(res.body.map((t: { name: string }) => t.name)).toEqual([
        'Première tâche',
        'Seconde tâche',
      ]);
    });

    it('404 sur l’offre d’un autre délégueur', async () => {
      await request(app.getHttpServer())
        .get(tasksUrl())
        .set('Cookie', asOtherDelegator)
        .expect(404);
    });

    it('404 sur la tâche d’un autre délégueur', async () => {
      const taskId = await createTask();
      const res = await request(app.getHttpServer())
        .get(`${tasksUrl()}/${taskId}`)
        .set('Cookie', asOtherDelegator)
        .expect(404);
      expect(res.body.code).toBe('TASK_NOT_FOUND');
    });
  });

  describe('PATCH /tasks/:taskId', () => {
    it('200 modifie les champs envoyés et remplace les compétences', async () => {
      const taskId = await createTask();
      const res = await request(app.getHttpServer())
        .patch(`${tasksUrl()}/${taskId}`)
        .set('Cookie', asDelegator)
        .send({
          skillIds: [skillIds[2]],
          requiredLevel: 'expert',
          placesCount: 2,
        })
        .expect(200);
      expect(res.body).toMatchObject({
        name: 'Maquette de la page d’accueil',
        requiredLevel: 'expert',
        placesCount: 2,
        skills: [{ id: skillIds[2], name: 'Rédaction web' }],
      });
    });

    it('409 TASK_NAME_TAKEN si on prend le nom d’une autre tâche', async () => {
      await createTask({ ...validTask(), name: 'Première tâche' });
      const taskId = await createTask({
        ...validTask(),
        name: 'Seconde tâche',
      });
      const res = await request(app.getHttpServer())
        .patch(`${tasksUrl()}/${taskId}`)
        .set('Cookie', asDelegator)
        .send({ name: 'Première tâche' })
        .expect(409);
      expect(res.body.code).toBe('TASK_NAME_TAKEN');
    });

    it('409 TASK_NOT_DRAFT sur une tâche publiée', async () => {
      const taskId = await insertTask(pool, offerId, 'published');
      const res = await request(app.getHttpServer())
        .patch(`${tasksUrl()}/${taskId}`)
        .set('Cookie', asDelegator)
        .send({ placesCount: 3 })
        .expect(409);
      expect(res.body.code).toBe('TASK_NOT_DRAFT');
    });

    it('400 si corps vide', async () => {
      const taskId = await createTask();
      const res = await request(app.getHttpServer())
        .patch(`${tasksUrl()}/${taskId}`)
        .set('Cookie', asDelegator)
        .send({})
        .expect(400);
      expect(res.body.errors[0].code).toBe('NOTHING_TO_UPDATE');
    });
  });

  describe('DELETE /tasks/:taskId', () => {
    it('204 supprime une tâche en brouillon et ses compétences', async () => {
      const taskId = await createTask();
      await request(app.getHttpServer())
        .delete(`${tasksUrl()}/${taskId}`)
        .set('Cookie', asDelegator)
        .expect(204);
      const tasks = await pool.query('SELECT 1 FROM offer.tasks');
      const links = await pool.query('SELECT 1 FROM offer.task_skills');
      expect(tasks.rowCount).toBe(0);
      expect(links.rowCount).toBe(0);
    });

    it('409 TASK_NOT_DRAFT sur une tâche publiée', async () => {
      const taskId = await insertTask(pool, offerId, 'published');
      await request(app.getHttpServer())
        .delete(`${tasksUrl()}/${taskId}`)
        .set('Cookie', asDelegator)
        .expect(409);
    });
  });

  describe('POST /tasks/:taskId/publish', () => {
    it('200 publie la tâche ; l’offre passe « en attente »', async () => {
      const taskId = await createTask();
      const res = await request(app.getHttpServer())
        .post(`${tasksUrl()}/${taskId}/publish`)
        .set('Cookie', asDelegator)
        .expect(200);
      expect(res.body.status).toBe('published');
      const offer = await request(app.getHttpServer())
        .get(`/api/v1/me/offers/${offerId}`)
        .set('Cookie', asDelegator)
        .expect(200);
      expect(offer.body).toMatchObject({
        status: 'pending',
        taskCount: 1,
        skills: ['Design graphique', 'UI/UX design'],
      });
    });

    it('409 TASK_NOT_DRAFT si déjà publiée', async () => {
      const taskId = await createTask();
      await request(app.getHttpServer())
        .post(`${tasksUrl()}/${taskId}/publish`)
        .set('Cookie', asDelegator)
        .expect(200);
      const res = await request(app.getHttpServer())
        .post(`${tasksUrl()}/${taskId}/publish`)
        .set('Cookie', asDelegator)
        .expect(409);
      expect(res.body.code).toBe('TASK_NOT_DRAFT');
    });

    it('409 TASK_DEADLINE_PASSED si la deadline est dépassée depuis la création', async () => {
      const taskId = await createTask();
      // On simule le temps qui passe en reculant la deadline directement en base.
      await pool.query(
        `UPDATE offer.tasks SET deadline = now() - interval '1 hour' WHERE id = $1`,
        [taskId],
      );
      const res = await request(app.getHttpServer())
        .post(`${tasksUrl()}/${taskId}/publish`)
        .set('Cookie', asDelegator)
        .expect(409);
      expect(res.body.code).toBe('TASK_DEADLINE_PASSED');
    });

    it('404 sur la tâche d’un autre délégueur', async () => {
      const taskId = await createTask();
      await request(app.getHttpServer())
        .post(`${tasksUrl()}/${taskId}/publish`)
        .set('Cookie', asOtherDelegator)
        .expect(404);
    });
  });
});
