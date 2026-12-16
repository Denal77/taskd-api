import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
import request from 'supertest';
import { getPool, resetDatabase } from './helpers/database.js';
import { createTestApp } from './helpers/test-app.js';

function validInput(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    lastName: 'Dosseh',
    firstName: 'David',
    profession: 'Graphiste',
    phoneNumber: '+2290197000000',
    email: 'david@example.com',
    password: 'Secret123',
    acceptCgu: true,
    role: 'delegator',
    ...overrides,
  };
}

describe('US-03 / US-04 - Create an account', () => {
  let app: INestApplication;
  let pool: Pool;

  const register = (body: Record<string, unknown>) =>
    request(app.getHttpServer()).post('/api/v1/users').send(body);

  const fieldErrors = (body: { errors?: { field: string; code: string }[] }) =>
    (body.errors ?? []).map((error) => `${error.field}:${error.code}`);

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

  describe('Nominal case', () => {
    it('Given valid data, When the visitor registers, Then the API answers 201', async () => {
      const response = await register(validInput());

      expect(response.status).toBe(201);
    });

    it('Given valid data, When the visitor registers, Then the response contains no password field', async () => {
      const response = await register(validInput());

      expect(Object.keys(response.body).sort()).toEqual([
        'createdAt',
        'email',
        'firstName',
        'id',
        'lastName',
        'phoneNumber',
        'profession',
        'roles',
      ]);
    });

    it('Given valid data, When the visitor registers, Then the password is stored as an argon2id hash', async () => {
      await register(validInput());

      const { rows } = await pool.query<{ password_hash: string }>(
        'SELECT password_hash FROM identity.users',
      );
      expect(rows[0]?.password_hash).toMatch(/^\$argon2id\$/);
    });

    it('Given an email with uppercase letters and spaces, When the visitor registers, Then the email is stored trimmed and lowercase', async () => {
      await register(validInput({ email: '  David@Example.COM ' }));

      const { rows } = await pool.query<{ email: string }>(
        'SELECT email FROM identity.users',
      );
      expect(rows[0]?.email).toBe('david@example.com');
    });

    it('Given names surrounded by spaces, When the visitor registers, Then the names are stored trimmed', async () => {
      const response = await register(
        validInput({ lastName: '  Dosseh  ', firstName: ' David ' }),
      );

      expect(`${response.body.lastName}|${response.body.firstName}`).toBe(
        'Dosseh|David',
      );
    });
  });

  describe('Email already used', () => {
    it('Given an existing account, When a visitor registers with the same email, Then the API answers 409', async () => {
      await register(validInput());

      const response = await register(validInput());

      expect(response.status).toBe(409);
    });

    it('Given an existing account, When a visitor registers with the same email in uppercase, Then the error code is EMAIL_ALREADY_USED', async () => {
      await register(validInput());

      const response = await register(
        validInput({ email: 'DAVID@example.com' }),
      );

      expect(response.body.code).toBe('EMAIL_ALREADY_USED');
    });

    it('Given an existing account, When a visitor registers with the same email, Then only one account is stored', async () => {
      await register(validInput());

      await register(validInput());

      const { rows } = await pool.query<{ count: string }>(
        'SELECT count(*) AS count FROM identity.users',
      );
      expect(rows[0]?.count).toBe('1');
    });
  });

  describe('Validation', () => {
    it('Given a missing field, When the visitor registers, Then the API answers 400', async () => {
      const { profession: _removed, ...withoutProfession } = validInput();

      const response = await register(withoutProfession);

      expect(response.status).toBe(400);
    });

    it('Given a field containing only spaces, When the visitor registers, Then the field is reported as required', async () => {
      const response = await register(validInput({ firstName: '   ' }));

      expect(fieldErrors(response.body)).toEqual([
        'firstName:FIRST_NAME_REQUIRED',
      ]);
    });

    it('Given CGU not accepted, When the visitor registers, Then the error code is CGU_MUST_BE_ACCEPTED', async () => {
      const response = await register(validInput({ acceptCgu: false }));

      expect(fieldErrors(response.body)).toEqual([
        'acceptCgu:CGU_MUST_BE_ACCEPTED',
      ]);
    });

    it('Given an invalid email, When the visitor registers, Then the error code is EMAIL_INVALID_FORMAT', async () => {
      const response = await register(
        validInput({ email: 'david.example.com' }),
      );

      expect(fieldErrors(response.body)).toEqual([
        'email:EMAIL_INVALID_FORMAT',
      ]);
    });

    it('Given a phone number without international prefix, When the visitor registers, Then the error code is PHONE_NUMBER_INVALID_FORMAT', async () => {
      const response = await register(
        validInput({ phoneNumber: '0197000000' }),
      );

      expect(fieldErrors(response.body)).toEqual([
        'phoneNumber:PHONE_NUMBER_INVALID_FORMAT',
      ]);
    });

    it('Given a password of 7 characters, When the visitor registers, Then the error code is PASSWORD_TOO_SHORT', async () => {
      const response = await register(validInput({ password: 'Abc1234' }));

      expect(fieldErrors(response.body)).toEqual([
        'password:PASSWORD_TOO_SHORT',
      ]);
    });

    it('Given a password without digit, When the visitor registers, Then the error code is PASSWORD_DIGIT_REQUIRED', async () => {
      const response = await register(validInput({ password: 'SecretSecret' }));

      expect(fieldErrors(response.body)).toEqual([
        'password:PASSWORD_DIGIT_REQUIRED',
      ]);
    });

    it('Given a password without letter, When the visitor registers, Then the error code is PASSWORD_LETTER_REQUIRED', async () => {
      const response = await register(validInput({ password: '12345678' }));

      expect(fieldErrors(response.body)).toEqual([
        'password:PASSWORD_LETTER_REQUIRED',
      ]);
    });

    it('Given an unexpected field, When the visitor registers, Then the error code is UNKNOWN_FIELD', async () => {
      const response = await register(validInput({ isSuspended: false }));

      expect(fieldErrors(response.body)).toEqual([':UNKNOWN_FIELD']);
    });

    it('Given a malformed JSON body, When the visitor registers, Then the response hides the parser message', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/users')
        .set('content-type', 'application/json')
        .send('{bad json');

      expect(response.body.title).toBe('Bad Request');
    });

    it('Given invalid data, When the visitor registers, Then no account is stored', async () => {
      await register(validInput({ password: 'short' }));

      const { rows } = await pool.query<{ count: string }>(
        'SELECT count(*) AS count FROM identity.users',
      );
      expect(rows[0]?.count).toBe('0');
    });
  });

  describe('Logged in after registration (task 4)', () => {
    const sessionCookie = (response: request.Response): string =>
      ([] as string[])
        .concat(response.headers['set-cookie'] ?? [])
        .find((cookie) => cookie.startsWith('taskd_session=')) ?? '';

    it('Given valid data, When the visitor registers, Then a HttpOnly session cookie is set', async () => {
      const response = await register(validInput());

      expect(sessionCookie(response)).toMatch(/HttpOnly/);
    });

    it('Given a fresh registration, When the user asks who they are with the cookie, Then the API answers 200', async () => {
      const registration = await register(validInput());

      const response = await request(app.getHttpServer())
        .get('/api/v1/sessions/current')
        .set('Cookie', sessionCookie(registration).split(';')[0] ?? '');

      expect(response.status).toBe(200);
    });

    it('Given an email already used, When the visitor registers, Then no session cookie is set', async () => {
      await register(validInput());

      const response = await register(validInput());

      expect(sessionCookie(response)).toBe('');
    });
  });

  describe('Role at registration (task 4)', () => {
    const countRows = async (table: string) => {
      const { rows } = await pool.query<{ count: string }>(
        `SELECT count(*) AS count FROM identity.${table}`,
      );
      return rows[0]?.count;
    };

    it('Given the delegator role, When the visitor registers, Then the response lists the delegator role', async () => {
      const response = await register(validInput({ role: 'delegator' }));

      expect(response.body.roles).toEqual(['delegator']);
    });

    it('Given the delegator role, When the visitor registers, Then a delegators row is stored', async () => {
      await register(validInput({ role: 'delegator' }));

      expect(await countRows('delegators')).toBe('1');
    });

    it('Given the delegator role, When the visitor registers, Then no collaborators row is stored', async () => {
      await register(validInput({ role: 'delegator' }));

      expect(await countRows('collaborators')).toBe('0');
    });

    it('Given the collaborator role, When the visitor registers, Then the response lists the collaborator role', async () => {
      const response = await register(validInput({ role: 'collaborator' }));

      expect(response.body.roles).toEqual(['collaborator']);
    });

    it('Given the collaborator role, When the visitor registers, Then a collaborators row is stored', async () => {
      await register(validInput({ role: 'collaborator' }));

      expect(await countRows('collaborators')).toBe('1');
    });

    it('Given no role, When the visitor registers, Then the error code is ROLE_REQUIRED', async () => {
      const { role: _removed, ...withoutRole } = validInput();

      const response = await register(withoutRole);

      expect(fieldErrors(response.body)).toEqual(['role:ROLE_REQUIRED']);
    });

    it('Given the admin role, When the visitor registers, Then the error code is ROLE_INVALID', async () => {
      const response = await register(validInput({ role: 'admin' }));

      expect(fieldErrors(response.body)).toEqual(['role:ROLE_INVALID']);
    });

    it('Given both roles at once, When the visitor registers, Then the error code is ROLE_INVALID', async () => {
      const response = await register(
        validInput({ role: ['delegator', 'collaborator'] }),
      );

      expect(fieldErrors(response.body)).toEqual(['role:ROLE_INVALID']);
    });

    it('Given an existing email, When a visitor registers with another role, Then no role row is added', async () => {
      await register(validInput({ role: 'delegator' }));

      await register(validInput({ role: 'collaborator' }));

      expect(await countRows('collaborators')).toBe('0');
    });
  });

  describe('Error format', () => {
    it('Given invalid data, When the visitor registers, Then the response uses the problem+json content type', async () => {
      const response = await register(validInput({ email: 'bad' }));

      expect(response.headers['content-type']).toMatch(
        /^application\/problem\+json/,
      );
    });
  });
});
