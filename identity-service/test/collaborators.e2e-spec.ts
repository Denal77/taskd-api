import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
import request from 'supertest';
import { getPool, insertSkill, resetDatabase } from './helpers/database.js';
import { createTestApp } from './helpers/test-app.js';

const SERVICE_TOKEN = 'test-only-internal-token-0123456789-abcdef';

describe('US-46 - Find a collaborator', () => {
  let app: INestApplication;
  let pool: Pool;
  let design: string;
  let web: string;
  let redaction: string;
  let delegatorCookie: string;

  // Crée un compte et renvoie son id et son cookie.
  const signUp = async (
    email: string,
    role: 'delegator' | 'collaborator',
    names: { firstName: string; lastName: string },
  ) => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/users')
      .send({
        ...names,
        profession: 'Pro',
        phoneNumber: '+2290197000000',
        email,
        password: 'Secret123',
        acceptCgu: true,
        role,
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

  // Un collaborateur au profil complété (profil métier + CV avec compétences).
  const completeCollaborator = async (
    email: string,
    names: { firstName: string; lastName: string },
    title: string,
    skillIds: string[],
    biography = 'Freelance sérieux.',
  ) => {
    const user = await signUp(email, 'collaborator', names);
    await request(app.getHttpServer())
      .post('/api/v1/me/job-profiles')
      .set('Cookie', user.cookie)
      .send({ title })
      .expect(201);
    await request(app.getHttpServer())
      .put('/api/v1/me/cv')
      .set('Cookie', user.cookie)
      .send({
        function: title,
        biography,
        experiences: [
          { name: 'Stage', start: '2025-01', end: null, activity: 'Projet' },
        ],
        skills: skillIds.map((skillId) => ({ skillId, function: 'Usage' })),
      })
      .expect(200);
    return user;
  };

  const search = (query = '', cookie = delegatorCookie) =>
    request(app.getHttpServer())
      .get(`/api/v1/collaborators${query}`)
      .set('Cookie', cookie);

  beforeAll(async () => {
    app = await createTestApp();
    pool = getPool(app);
  });

  beforeEach(async () => {
    await resetDatabase(pool);
    design = await insertSkill(pool, 'Design graphique');
    web = await insertSkill(pool, 'Développement web');
    redaction = await insertSkill(pool, 'Rédaction web');
    delegatorCookie = (
      await signUp('ama@example.com', 'delegator', {
        firstName: 'Ama',
        lastName: 'Doe',
      })
    ).cookie;
  });

  afterAll(async () => {
    await app.close();
  });

  it('Given complete collaborators, When a delegator searches, Then only complete and active profiles are returned', async () => {
    await completeCollaborator(
      'ruth@example.com',
      { firstName: 'Ruth', lastName: 'Akpovi' },
      'Designer UI',
      [design],
    );
    // Profil incomplet : pas de CV.
    await signUp('koffi@example.com', 'collaborator', {
      firstName: 'Koffi',
      lastName: 'Mensah',
    });
    // Compte suspendu.
    const suspended = await completeCollaborator(
      'sena@example.com',
      { firstName: 'Sena', lastName: 'Agbo' },
      'Rédactrice',
      [redaction],
    );
    await pool.query(
      'UPDATE identity.users SET is_suspended = true WHERE id = $1',
      [suspended.id],
    );

    const response = await search();

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      page: 1,
      pageSize: 10,
      total: 1,
      hasMore: false,
    });
    expect(response.body.items[0]).toMatchObject({
      firstName: 'Ruth',
      lastName: 'Akpovi',
      title: 'Designer UI',
      skillIds: [design],
      averageRating: null,
      reviewCount: null,
      completedTasks: null,
    });
  });

  it('Given skill filters, When a delegator searches, Then profiles with at least one of the skills are returned, best match first', async () => {
    await completeCollaborator(
      'ruth@example.com',
      { firstName: 'Ruth', lastName: 'Akpovi' },
      'Designer UI',
      [design],
    );
    await completeCollaborator(
      'jean@example.com',
      { firstName: 'Jean', lastName: 'Zinsou' },
      'Développeur',
      [design, web],
    );
    await completeCollaborator(
      'sena@example.com',
      { firstName: 'Sena', lastName: 'Agbo' },
      'Rédactrice',
      [redaction],
    );

    const response = await search(`?skillIds=${design},${web}`);

    expect(
      response.body.items.map((c: { firstName: string }) => c.firstName),
    ).toEqual(['Jean', 'Ruth']);
    expect(response.body.items[0].matchingSkills).toBe(2);
  });

  it('Given a keyword without accents, When a delegator searches, Then names, titles and biographies match without accents', async () => {
    await completeCollaborator(
      'ruth@example.com',
      { firstName: 'Ruth', lastName: 'Akpovi' },
      'Designer UI',
      [design],
      'Spécialiste des maquettes Figma.',
    );
    await completeCollaborator(
      'jean@example.com',
      { firstName: 'Jean', lastName: 'Zinsou' },
      'Développeur',
      [web],
    );

    const byBio = await search('?search=SPECIALISTE');
    const byTitle = await search('?search=developpeur');

    expect(
      byBio.body.items.map((c: { firstName: string }) => c.firstName),
    ).toEqual(['Ruth']);
    expect(
      byTitle.body.items.map((c: { firstName: string }) => c.firstName),
    ).toEqual(['Jean']);
  });

  it('Given a card, When it is returned, Then it never contains the email or the phone number', async () => {
    await completeCollaborator(
      'ruth@example.com',
      { firstName: 'Ruth', lastName: 'Akpovi' },
      'Designer UI',
      [design],
    );

    const response = await search();

    expect(JSON.stringify(response.body)).not.toContain('ruth@example.com');
    expect(response.body.items[0].phoneNumber).toBeUndefined();
  });

  it('Given invalid filters, When a delegator searches, Then the API answers 400', async () => {
    const response = await search('?skillIds=pas-un-uuid&search=a');

    expect(response.status).toBe(400);
    const codes = (response.body.errors as { code: string }[]).map(
      (e) => e.code,
    );
    expect(codes).toEqual(
      expect.arrayContaining(['SKILL_ID_INVALID', 'SEARCH_TOO_SHORT']),
    );
  });

  it('Given a collaborator session, When it searches collaborators, Then the API answers 403', async () => {
    const ruth = await completeCollaborator(
      'ruth@example.com',
      { firstName: 'Ruth', lastName: 'Akpovi' },
      'Designer UI',
      [design],
    );

    const response = await search('', ruth.cookie);

    expect(response.status).toBe(403);
  });

  describe('Internal suggestions for a task', () => {
    const suggest = (body: object, token: string | null = SERVICE_TOKEN) => {
      const call = request(app.getHttpServer())
        .post('/internal/collaborators/suggestions')
        .send(body);
      return token ? call.set('x-service-token', token) : call;
    };

    it('Given the skills of a task, When offer-service asks for suggestions, Then matching profiles are returned without the excluded ones', async () => {
      const ruth = await completeCollaborator(
        'ruth@example.com',
        { firstName: 'Ruth', lastName: 'Akpovi' },
        'Designer UI',
        [design],
      );
      await completeCollaborator(
        'jean@example.com',
        { firstName: 'Jean', lastName: 'Zinsou' },
        'Développeur',
        [design, web],
      );
      await completeCollaborator(
        'sena@example.com',
        { firstName: 'Sena', lastName: 'Agbo' },
        'Rédactrice',
        [redaction],
      );

      const response = await suggest({
        skillIds: [design],
        excludeUserIds: [ruth.id],
      });

      expect(response.status).toBe(200);
      expect(
        response.body.users.map((u: { firstName: string }) => u.firstName),
      ).toEqual(['Jean']);
    });

    it('Given no service token, When suggestions are asked, Then the API answers 401', async () => {
      const response = await suggest({ skillIds: [design] }, null);

      expect(response.status).toBe(401);
    });
  });
});
