import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
import request from 'supertest';
import { getPool, resetDatabase } from './helpers/database.js';
import { createTestApp } from './helpers/test-app.js';

const account = (email: string, role: 'delegator' | 'collaborator') => ({
  lastName: 'Dosseh',
  firstName: 'David',
  profession: 'Graphiste',
  phoneNumber: '+2290197000000',
  email,
  password: 'Secret123',
  acceptCgu: true,
  role,
});

describe('US-07 - Declare job profiles', () => {
  let app: INestApplication;
  let pool: Pool;
  let collaborator: string;

  const signUp = async (email: string, role: 'delegator' | 'collaborator') => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/users')
      .send(account(email, role));
    const cookie = ([] as string[])
      .concat(response.headers['set-cookie'] ?? [])
      .find((value) => value.startsWith('taskd_session='));
    return (cookie ?? '').split(';')[0] ?? '';
  };

  const add = (cookie: string, title: unknown) =>
    request(app.getHttpServer())
      .post('/api/v1/me/job-profiles')
      .set('Cookie', cookie)
      .send({ title });

  const list = (cookie: string) =>
    request(app.getHttpServer())
      .get('/api/v1/me/job-profiles')
      .set('Cookie', cookie);

  const titlesAndRanks = async (cookie: string) =>
    ((await list(cookie)).body as { title: string; rank: number }[]).map(
      (profile) => `${profile.rank}:${profile.title}`,
    );

  beforeAll(async () => {
    app = await createTestApp();
    pool = getPool(app);
  });

  beforeEach(async () => {
    await resetDatabase(pool);
    collaborator = await signUp('collab@example.com', 'collaborator');
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Add', () => {
    it('Given a collaborator, When they add a job profile, Then the API answers 201', async () => {
      const response = await add(collaborator, 'Développeur web');

      expect(response.status).toBe(201);
    });

    it('Given a collaborator, When they add their first job profile, Then it gets rank 1', async () => {
      const response = await add(collaborator, 'Développeur web');

      expect(response.body.rank).toBe(1);
    });

    it('Given a title surrounded by spaces, When it is added, Then it is stored trimmed', async () => {
      const response = await add(collaborator, '  Graphiste  ');

      expect(response.body.title).toBe('Graphiste');
    });

    it('Given three profiles added in order, When the list is read, Then they are numbered in that order', async () => {
      await add(collaborator, 'Développeur web');
      await add(collaborator, 'Graphiste');
      await add(collaborator, 'Rédacteur');

      expect(await titlesAndRanks(collaborator)).toEqual([
        '1:Développeur web',
        '2:Graphiste',
        '3:Rédacteur',
      ]);
    });

    it('Given a title of 2 characters, When it is added, Then the error code is TITLE_TOO_SHORT', async () => {
      const response = await add(collaborator, 'AB');

      expect(response.body.errors).toEqual([
        { field: 'title', code: 'TITLE_TOO_SHORT' },
      ]);
    });

    it('Given a title of 81 characters, When it is added, Then the error code is TITLE_TOO_LONG', async () => {
      const response = await add(collaborator, 'A'.repeat(81));

      expect(response.body.errors).toEqual([
        { field: 'title', code: 'TITLE_TOO_LONG' },
      ]);
    });

    it('Given an existing profile, When the same title is added in another case, Then the error code is JOB_PROFILE_ALREADY_EXISTS', async () => {
      await add(collaborator, 'Développeur web');

      const response = await add(collaborator, 'DÉVELOPPEUR WEB');

      expect(response.body.code).toBe('JOB_PROFILE_ALREADY_EXISTS');
    });

    it('Given 5 profiles, When a 6th is added, Then the error code is JOB_PROFILE_LIMIT_REACHED', async () => {
      for (const title of [
        'Profil 1',
        'Profil 2',
        'Profil 3',
        'Profil 4',
        'Profil 5',
      ]) {
        await add(collaborator, title);
      }

      const response = await add(collaborator, 'Profil 6');

      expect(response.body.code).toBe('JOB_PROFILE_LIMIT_REACHED');
    });

    it('Given 4 profiles, When two profiles are added at the same time, Then only 5 profiles are stored', async () => {
      for (const title of ['Profil 1', 'Profil 2', 'Profil 3', 'Profil 4']) {
        await add(collaborator, title);
      }

      await Promise.all([
        add(collaborator, 'Profil 5'),
        add(collaborator, 'Profil 6'),
      ]);

      expect((await list(collaborator)).body).toHaveLength(5);
    });
  });

  describe('Rename and delete', () => {
    it('Given an existing profile, When it is renamed, Then the new title is returned', async () => {
      const created = await add(collaborator, 'Développeur web');

      const response = await request(app.getHttpServer())
        .patch(`/api/v1/me/job-profiles/${created.body.id}`)
        .set('Cookie', collaborator)
        .send({ title: 'Développeur fullstack' });

      expect(response.body.title).toBe('Développeur fullstack');
    });

    it('Given three profiles, When the first is deleted, Then the remaining ones are renumbered from 1', async () => {
      const first = await add(collaborator, 'Développeur web');
      await add(collaborator, 'Graphiste');
      await add(collaborator, 'Rédacteur');

      await request(app.getHttpServer())
        .delete(`/api/v1/me/job-profiles/${first.body.id}`)
        .set('Cookie', collaborator);

      expect(await titlesAndRanks(collaborator)).toEqual([
        '1:Graphiste',
        '2:Rédacteur',
      ]);
    });

    it('Given an existing profile, When it is deleted, Then the API answers 204', async () => {
      const created = await add(collaborator, 'Développeur web');

      const response = await request(app.getHttpServer())
        .delete(`/api/v1/me/job-profiles/${created.body.id}`)
        .set('Cookie', collaborator);

      expect(response.status).toBe(204);
    });

    it('Given an identifier that is not a UUID, When a profile is deleted, Then the API answers 400', async () => {
      const response = await request(app.getHttpServer())
        .delete('/api/v1/me/job-profiles/not-a-uuid')
        .set('Cookie', collaborator);

      expect(response.status).toBe(400);
    });
  });

  describe('Access control', () => {
    it('Given another collaborator profile, When someone tries to rename it, Then the API answers 404', async () => {
      const created = await add(collaborator, 'Développeur web');
      const intruder = await signUp('intruder@example.com', 'collaborator');

      const response = await request(app.getHttpServer())
        .patch(`/api/v1/me/job-profiles/${created.body.id}`)
        .set('Cookie', intruder)
        .send({ title: 'Piraté' });

      expect(response.status).toBe(404);
    });

    it('Given another collaborator profile, When someone tries to delete it, Then the profile still exists', async () => {
      const created = await add(collaborator, 'Développeur web');
      const intruder = await signUp('intruder@example.com', 'collaborator');

      await request(app.getHttpServer())
        .delete(`/api/v1/me/job-profiles/${created.body.id}`)
        .set('Cookie', intruder);

      expect((await list(collaborator)).body).toHaveLength(1);
    });

    it('Given a delegator, When they add a job profile, Then the error code is FORBIDDEN_ROLE', async () => {
      const delegator = await signUp('delegator@example.com', 'delegator');

      const response = await add(delegator, 'Développeur web');

      expect(response.body.code).toBe('FORBIDDEN_ROLE');
    });

    it('Given no session, When a visitor lists job profiles, Then the API answers 401', async () => {
      const response = await request(app.getHttpServer()).get(
        '/api/v1/me/job-profiles',
      );

      expect(response.status).toBe(401);
    });
  });
});
