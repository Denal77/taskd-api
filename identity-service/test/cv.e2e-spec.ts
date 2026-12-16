import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
import request from 'supertest';
import { currentMonth } from '../src/cv/dto/save-cv.dto.js';
import { getPool, insertSkill, resetDatabase } from './helpers/database.js';

// Compétences du référentiel, recréées avant chaque test.
let skillIds: string[] = [];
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

const nextMonth = () => {
  const date = new Date();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + 1);
  return currentMonth(date);
};

const validCv = (overrides: Record<string, unknown> = {}) => ({
  skills: [
    { skillId: skillIds[0], function: 'Maquettes Figma' },
    { skillId: skillIds[1], function: 'API NestJS' },
  ],
  function: 'Développeur fullstack',
  biography: 'Développeur passionné par les API.',
  experiences: [
    {
      name: 'Projet école',
      start: '2024-01',
      end: '2024-06',
      activity: 'Site vitrine',
    },
    {
      name: 'Stage API',
      start: '2025-01',
      end: null,
      activity: 'Backend NestJS',
    },
  ],
  ...overrides,
});

describe('US-08 - Create a CV', () => {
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

  const save = (cookie: string, body: unknown) =>
    request(app.getHttpServer())
      .put('/api/v1/me/cv')
      .set('Cookie', cookie)
      .send(body);

  const read = (cookie: string) =>
    request(app.getHttpServer()).get('/api/v1/me/cv').set('Cookie', cookie);

  const completion = (cookie: string) =>
    request(app.getHttpServer())
      .get('/api/v1/me/profile-completion')
      .set('Cookie', cookie);

  const fieldErrors = (body: { errors?: { field: string; code: string }[] }) =>
    (body.errors ?? []).map((error) => `${error.field}:${error.code}`);

  beforeAll(async () => {
    app = await createTestApp();
    pool = getPool(app);
  });

  beforeEach(async () => {
    await resetDatabase(pool);
    skillIds = [
      await insertSkill(pool, 'Design graphique'),
      await insertSkill(pool, 'Développement web'),
    ];
    collaborator = await signUp('collab@example.com', 'collaborator');
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Skills (US-08)', () => {
    it('Given two skills, When the CV is saved, Then they are returned with their function', async () => {
      const response = await save(collaborator, validCv());

      expect(response.status).toBe(200);
      expect(response.body.skills).toEqual(
        expect.arrayContaining([
          { skillId: skillIds[0], function: 'Maquettes Figma' },
          { skillId: skillIds[1], function: 'API NestJS' },
        ]),
      );
    });

    it('Given a new list, When the CV is saved again, Then the skills are replaced', async () => {
      await save(collaborator, validCv());

      const response = await save(
        collaborator,
        validCv({ skills: [{ skillId: skillIds[1], function: 'Backend' }] }),
      );

      expect(response.body.skills).toEqual([
        { skillId: skillIds[1], function: 'Backend' },
      ]);
    });

    it('Given no skill, When the CV is saved, Then the error code is SKILLS_REQUIRED', async () => {
      const response = await save(collaborator, validCv({ skills: [] }));

      expect(response.status).toBe(400);
      expect(fieldErrors(response.body)).toContain('skills:SKILLS_REQUIRED');
    });

    it('Given the same skill twice, When the CV is saved, Then the error code is SKILLS_DUPLICATED', async () => {
      const response = await save(
        collaborator,
        validCv({
          skills: [
            { skillId: skillIds[0], function: 'A' },
            { skillId: skillIds[0], function: 'B' },
          ],
        }),
      );

      expect(fieldErrors(response.body)).toContain('skills:SKILLS_DUPLICATED');
    });

    it('Given a skill without function, When the CV is saved, Then the error code is SKILL_FUNCTION_REQUIRED', async () => {
      const response = await save(
        collaborator,
        validCv({ skills: [{ skillId: skillIds[0], function: '  ' }] }),
      );

      expect(fieldErrors(response.body)).toContain(
        'skills.0.function:SKILL_FUNCTION_REQUIRED',
      );
    });

    it('Given a skill outside the referential, When the CV is saved, Then the error code is SKILL_NOT_FOUND and nothing is saved', async () => {
      const response = await save(
        collaborator,
        validCv({
          skills: [
            { skillId: '11111111-1111-4111-8111-111111111111', function: 'X' },
          ],
        }),
      );

      expect(response.status).toBe(400);
      expect(fieldErrors(response.body)).toEqual(['skills:SKILL_NOT_FOUND']);
      const cv = await read(collaborator);
      expect(cv.status).toBe(404);
    });
  });

  describe('Save and read', () => {
    it('Given a valid CV, When the collaborator saves it, Then the API answers 200', async () => {
      const response = await save(collaborator, validCv());

      expect(response.status).toBe(200);
    });

    it('Given no CV yet, When the collaborator reads it, Then the error code is CV_NOT_FOUND', async () => {
      const response = await read(collaborator);

      expect(response.body.code).toBe('CV_NOT_FOUND');
    });

    it('Given a saved CV, When the collaborator reads it, Then the experiences are sorted from most recent', async () => {
      await save(collaborator, validCv());

      const response = await read(collaborator);

      expect(
        response.body.experiences.map((e: { name: string }) => e.name),
      ).toEqual(['Stage API', 'Projet école']);
    });

    it('Given an experience without end date, When the CV is read, Then it is marked as ongoing', async () => {
      await save(collaborator, validCv());

      const response = await read(collaborator);

      expect(response.body.experiences[0].ongoing).toBe(true);
    });

    it('Given a saved CV, When it is saved again with one experience, Then only that experience remains', async () => {
      await save(collaborator, validCv());

      await save(
        collaborator,
        validCv({ experiences: [{ name: 'Freelance', start: '2023-05' }] }),
      );

      expect((await read(collaborator)).body.experiences).toHaveLength(1);
    });

    it('Given a saved CV, When it is saved again, Then the collaborator still has a single CV', async () => {
      await save(collaborator, validCv());

      await save(collaborator, validCv({ function: 'Lead développeur' }));

      const { rows } = await pool.query<{ count: string }>(
        'SELECT count(*) AS count FROM identity.cvs',
      );
      expect(rows[0]?.count).toBe('1');
    });

    it('Given an empty biography, When the CV is saved, Then the biography is stored as null', async () => {
      const response = await save(collaborator, validCv({ biography: '   ' }));

      expect(response.body.biography).toBeNull();
    });
  });

  describe('Validation', () => {
    it('Given no experience, When the CV is saved, Then the error code is EXPERIENCES_REQUIRED', async () => {
      const response = await save(collaborator, validCv({ experiences: [] }));

      expect(fieldErrors(response.body)).toEqual([
        'experiences:EXPERIENCES_REQUIRED',
      ]);
    });

    it('Given a biography of 2001 characters, When the CV is saved, Then the error code is BIOGRAPHY_TOO_LONG', async () => {
      const response = await save(
        collaborator,
        validCv({ biography: 'a'.repeat(2001) }),
      );

      expect(fieldErrors(response.body)).toEqual([
        'biography:BIOGRAPHY_TOO_LONG',
      ]);
    });

    it('Given an end date before the start date, When the CV is saved, Then the error code is END_BEFORE_START', async () => {
      const response = await save(
        collaborator,
        validCv({
          experiences: [{ name: 'Stage', start: '2025-05', end: '2025-04' }],
        }),
      );

      expect(fieldErrors(response.body)).toEqual([
        'experiences.0.end:END_BEFORE_START',
      ]);
    });

    it('Given a start date in the future, When the CV is saved, Then the error code is DATE_IN_FUTURE', async () => {
      const response = await save(
        collaborator,
        validCv({ experiences: [{ name: 'Stage', start: nextMonth() }] }),
      );

      expect(fieldErrors(response.body)).toEqual([
        'experiences.0.start:DATE_IN_FUTURE',
      ]);
    });

    it('Given an experience starting this month, When the CV is saved, Then the API answers 200', async () => {
      const response = await save(
        collaborator,
        validCv({ experiences: [{ name: 'Stage', start: currentMonth() }] }),
      );

      expect(response.status).toBe(200);
    });

    it('Given a month in a wrong format, When the CV is saved, Then the error code is MONTH_INVALID_FORMAT', async () => {
      const response = await save(
        collaborator,
        validCv({ experiences: [{ name: 'Stage', start: '03/2025' }] }),
      );

      expect(fieldErrors(response.body)).toEqual([
        'experiences.0.start:MONTH_INVALID_FORMAT',
      ]);
    });

    it('Given an experience without name, When the CV is saved, Then the error code is EXPERIENCE_NAME_REQUIRED', async () => {
      const response = await save(
        collaborator,
        validCv({ experiences: [{ name: '  ', start: '2025-01' }] }),
      );

      expect(fieldErrors(response.body)).toEqual([
        'experiences.0.name:EXPERIENCE_NAME_REQUIRED',
      ]);
    });

    it('Given an invalid CV after a valid one, When it is saved, Then the previous CV is unchanged', async () => {
      await save(collaborator, validCv());

      await save(collaborator, validCv({ function: '' }));

      expect((await read(collaborator)).body.function).toBe(
        'Développeur fullstack',
      );
    });
  });

  describe('Profile completion', () => {
    it('Given a new collaborator, When the completion is read, Then the profile is not complete', async () => {
      const response = await completion(collaborator);

      expect(response.body).toEqual({
        hasJobProfile: false,
        hasCv: false,
        complete: false,
      });
    });

    it('Given a CV but no job profile, When the completion is read, Then the profile is not complete', async () => {
      await save(collaborator, validCv());

      const response = await completion(collaborator);

      expect(response.body.complete).toBe(false);
    });

    it('Given a job profile and a CV, When the completion is read, Then the profile is complete', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/me/job-profiles')
        .set('Cookie', collaborator)
        .send({ title: 'Développeur web' });
      await save(collaborator, validCv());

      const response = await completion(collaborator);

      expect(response.body.complete).toBe(true);
    });
  });

  describe('Access control', () => {
    it('Given a delegator, When they save a CV, Then the error code is FORBIDDEN_ROLE', async () => {
      const delegator = await signUp('delegator@example.com', 'delegator');

      const response = await save(delegator, validCv());

      expect(response.body.code).toBe('FORBIDDEN_ROLE');
    });

    it('Given two collaborators, When the second reads their CV, Then they do not see the first one', async () => {
      await save(collaborator, validCv());
      const other = await signUp('other@example.com', 'collaborator');

      const response = await read(other);

      expect(response.status).toBe(404);
    });

    it('Given no session, When a visitor reads a CV, Then the API answers 401', async () => {
      const response = await request(app.getHttpServer()).get('/api/v1/me/cv');

      expect(response.status).toBe(401);
    });
  });
});
