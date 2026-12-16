import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
import request from 'supertest';
import { getPool, insertSkill, resetDatabase } from './helpers/database.js';
import { createTestApp } from './helpers/test-app.js';

const SERVICE_TOKEN = 'test-only-internal-token-0123456789-abcdef';

describe('Internal API - user summaries for candidate cards', () => {
  let app: INestApplication;
  let pool: Pool;

  const summaries = (
    userIds: unknown,
    serviceToken: string | null = SERVICE_TOKEN,
  ) => {
    const call = request(app.getHttpServer())
      .post('/internal/users/summaries')
      .send({ userIds });
    return serviceToken ? call.set('x-service-token', serviceToken) : call;
  };

  // Crée un collaborateur, renvoie son id et son cookie.
  const signUpCollaborator = async (email: string) => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/users')
      .send({
        lastName: 'Akpovi',
        firstName: 'Ruth',
        profession: 'Développeuse',
        phoneNumber: '+2290197000001',
        email,
        password: 'Secret123',
        acceptCgu: true,
        role: 'collaborator',
      })
      .expect(201);
    const cookie = ([] as string[])
      .concat(response.headers['set-cookie'] ?? [])
      .find((value) => value.startsWith('taskd_session='));
    return {
      id: (response.body as { id: string }).id,
      cookie: (cookie ?? '').split(';')[0]!,
    };
  };

  beforeAll(async () => {
    app = await createTestApp();
    pool = getPool(app);
  });

  beforeEach(async () => {
    await resetDatabase(pool);
  });

  afterAll(async () => {
    await app.close();
  });

  it('Given a collaborator with a job profile and a CV, When a service asks for their summary, Then name, title and biography excerpt are returned', async () => {
    const ruth = await signUpCollaborator('ruth@example.com');
    await request(app.getHttpServer())
      .post('/api/v1/me/job-profiles')
      .set('Cookie', ruth.cookie)
      .send({ title: 'Designer UI' })
      .expect(201);
    await request(app.getHttpServer())
      .put('/api/v1/me/cv')
      .set('Cookie', ruth.cookie)
      .send({
        function: 'Designer',
        biography: 'b'.repeat(300),
        experiences: [
          { name: 'Stage', start: '2025-01', end: null, activity: 'Design' },
        ],
        skills: [
          {
            skillId: await insertSkill(pool, 'Design graphique'),
            function: 'UI',
          },
        ],
      })
      .expect(200);

    const response = await summaries([ruth.id]);

    expect(response.status).toBe(200);
    expect(response.body.users).toEqual([
      {
        userId: ruth.id,
        firstName: 'Ruth',
        lastName: 'Akpovi',
        title: 'Designer UI',
        biographyExcerpt: 'b'.repeat(200),
      },
    ]);
  });

  it('Given a collaborator without profile, When a service asks for their summary, Then title and excerpt are null', async () => {
    const ruth = await signUpCollaborator('ruth@example.com');

    const response = await summaries([ruth.id]);

    expect(response.body.users[0]).toMatchObject({
      title: null,
      biographyExcerpt: null,
    });
  });

  it('Given a summary, When it is returned, Then it never contains the email or the phone number', async () => {
    const ruth = await signUpCollaborator('ruth@example.com');

    const response = await summaries([ruth.id]);

    expect(Object.keys(response.body.users[0]).sort()).toEqual([
      'biographyExcerpt',
      'firstName',
      'lastName',
      'title',
      'userId',
    ]);
  });

  it('Given an unknown id, When a service asks for it, Then it is simply absent', async () => {
    const response = await summaries(['11111111-1111-4111-8111-111111111111']);

    expect(response.status).toBe(200);
    expect(response.body.users).toEqual([]);
  });

  it('Given no service token, When a caller asks for summaries, Then the API answers 401', async () => {
    const response = await summaries(
      ['11111111-1111-4111-8111-111111111111'],
      null,
    );

    expect(response.status).toBe(401);
  });

  it('Given more than 100 ids, When a service asks for them, Then the API answers 400', async () => {
    const ids = Array.from({ length: 101 }, () => crypto.randomUUID());

    const response = await summaries(ids);

    expect(response.status).toBe(400);
  });
});
