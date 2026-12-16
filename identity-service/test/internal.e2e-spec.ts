import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
import request from 'supertest';
import { getPool, insertSkill, resetDatabase } from './helpers/database.js';
import { createTestApp } from './helpers/test-app.js';

const SERVICE_TOKEN = 'test-only-internal-token-0123456789-abcdef';

describe('Internal API - verify a session for another service', () => {
  let app: INestApplication;
  let pool: Pool;
  let sessionToken: string;

  const verify = (token: string, serviceToken: string | undefined) => {
    const call = request(app.getHttpServer())
      .post('/internal/sessions/verify')
      .send({ token });
    return serviceToken ? call.set('x-service-token', serviceToken) : call;
  };

  // Crée un compte collaborateur et renvoie son jeton de session.
  const signUpCollaborator = async (): Promise<string> => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/users')
      .send({
        lastName: 'Akpovi',
        firstName: 'Ruth',
        profession: 'Développeuse',
        phoneNumber: '+2290197000001',
        email: 'ruth@example.com',
        password: 'Secret123',
        acceptCgu: true,
        role: 'collaborator',
      });
    const cookie = ([] as string[])
      .concat(response.headers['set-cookie'] ?? [])
      .find((value) => value.startsWith('taskd_session='));
    return (cookie ?? '').split(';')[0]!.replace('taskd_session=', '');
  };

  beforeAll(async () => {
    app = await createTestApp();
    pool = getPool(app);
  });

  beforeEach(async () => {
    await resetDatabase(pool);
    const response = await request(app.getHttpServer())
      .post('/api/v1/users')
      .send({
        lastName: 'Dosseh',
        firstName: 'David',
        profession: 'Graphiste',
        phoneNumber: '+2290197000000',
        email: 'david@example.com',
        password: 'Secret123',
        acceptCgu: true,
        role: 'delegator',
      });
    const cookie = ([] as string[])
      .concat(response.headers['set-cookie'] ?? [])
      .find((value) => value.startsWith('taskd_session='));
    sessionToken = (cookie ?? '').split(';')[0]!.replace('taskd_session=', '');
  });

  afterAll(async () => {
    await app.close();
  });

  it('Given a valid session and service token, When a service verifies it, Then the API answers 200', async () => {
    const response = await verify(sessionToken, SERVICE_TOKEN);

    expect(response.status).toBe(200);
  });

  it('Given a valid session and service token, When a service verifies it, Then the roles are returned', async () => {
    const response = await verify(sessionToken, SERVICE_TOKEN);

    expect(response.body.roles).toEqual(['delegator']);
  });

  it('Given no service token, When a caller verifies a session, Then the API answers 401', async () => {
    const response = await verify(sessionToken, undefined);

    expect(response.status).toBe(401);
  });

  it('Given a wrong service token, When a caller verifies a session, Then the API answers 401', async () => {
    const response = await verify(
      sessionToken,
      'wrong-token-wrong-token-wrong-token-xx',
    );

    expect(response.status).toBe(401);
  });

  it('Given a logged out session, When a service verifies it, Then the API answers 401', async () => {
    await request(app.getHttpServer())
      .delete('/api/v1/sessions/current')
      .set('Cookie', `taskd_session=${sessionToken}`);

    const response = await verify(sessionToken, SERVICE_TOKEN);

    expect(response.status).toBe(401);
  });

  it('Given a delegator, When a service verifies the session, Then profileCompleted is false', async () => {
    const response = await verify(sessionToken, SERVICE_TOKEN);

    expect(response.body.profileCompleted).toBe(false);
  });

  it('Given a collaborator without job profile nor CV, When a service verifies the session, Then profileCompleted is false', async () => {
    const token = await signUpCollaborator();

    const response = await verify(token, SERVICE_TOKEN);

    expect(response.body).toMatchObject({
      roles: ['collaborator'],
      profileCompleted: false,
    });
  });

  it('Given a collaborator with a job profile and a CV, When a service verifies the session, Then profileCompleted is true', async () => {
    const token = await signUpCollaborator();
    const cookie = `taskd_session=${token}`;
    await request(app.getHttpServer())
      .post('/api/v1/me/job-profiles')
      .set('Cookie', cookie)
      .send({ title: 'Développeur web' })
      .expect(201);
    await request(app.getHttpServer())
      .put('/api/v1/me/cv')
      .set('Cookie', cookie)
      .send({
        function: 'Développeur fullstack',
        biography: 'Développeur passionné par les API.',
        skills: [
          {
            skillId: await insertSkill(pool, 'Développement web'),
            function: 'API',
          },
        ],
        experiences: [
          {
            name: 'Stage API',
            start: '2025-01',
            end: null,
            activity: 'Backend NestJS',
          },
        ],
      })
      .expect(200);

    const response = await verify(token, SERVICE_TOKEN);

    expect(response.body.profileCompleted).toBe(true);
  });

  it('Given the internal route, When it is called under the public prefix, Then the API answers 404', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/internal/sessions/verify')
      .set('x-service-token', SERVICE_TOKEN)
      .send({ token: sessionToken });

    expect(response.status).toBe(404);
  });
});
