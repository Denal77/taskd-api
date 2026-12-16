import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
import request from 'supertest';
import { getPool, resetDatabase } from './helpers/database.js';
import { createTestApp } from './helpers/test-app.js';

const account = {
  lastName: 'Dosseh',
  firstName: 'David',
  profession: 'Graphiste',
  phoneNumber: '+2290197000000',
  email: 'david@example.com',
  password: 'Secret123',
  acceptCgu: true,
  role: 'delegator',
};

describe('US-05 - Log in and log out', () => {
  let app: INestApplication;
  let pool: Pool;

  const login = (identifier: string, password: string) =>
    request(app.getHttpServer())
      .post('/api/v1/sessions')
      .send({ identifier, password });

  const sessionCookie = (response: request.Response): string =>
    ([] as string[])
      .concat(response.headers['set-cookie'] ?? [])
      .find((cookie) => cookie.startsWith('taskd_session=')) ?? '';

  const cookieValue = (cookie: string) => cookie.split(';')[0] ?? '';

  const whoAmI = (cookie: string) =>
    request(app.getHttpServer())
      .get('/api/v1/sessions/current')
      .set('Cookie', cookieValue(cookie));

  const failLogin = async (times: number) => {
    for (let i = 0; i < times; i += 1) {
      await login(account.email, 'WrongPassword1');
    }
  };

  beforeAll(async () => {
    app = await createTestApp();
    pool = getPool(app);
  });

  beforeEach(async () => {
    await resetDatabase(pool);
    await request(app.getHttpServer()).post('/api/v1/users').send(account);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Successful login', () => {
    it('Given valid credentials, When the user logs in, Then the API answers 201', async () => {
      const response = await login(account.email, account.password);

      expect(response.status).toBe(201);
    });

    it('Given an email in uppercase, When the user logs in, Then the login succeeds', async () => {
      const response = await login('DAVID@Example.com', account.password);

      expect(response.status).toBe(201);
    });

    it('Given a username, When the user logs in with it, Then the login succeeds', async () => {
      await pool.query("UPDATE identity.users SET username = 'david229'");

      const response = await login('david229', account.password);

      expect(response.status).toBe(201);
    });

    it('Given valid credentials, When the user logs in, Then the session cookie is HttpOnly, Secure and SameSite=Lax', async () => {
      const response = await login(account.email, account.password);

      expect(sessionCookie(response)).toMatch(
        /HttpOnly.*Secure.*SameSite=Lax|HttpOnly.*SameSite=Lax.*Secure|Secure.*HttpOnly.*SameSite=Lax/,
      );
    });

    it('Given valid credentials, When the user logs in, Then the token is not in the response body', async () => {
      const response = await login(account.email, account.password);

      expect(JSON.stringify(response.body)).not.toContain(
        cookieValue(sessionCookie(response)).split('=')[1],
      );
    });

    it('Given a session cookie, When the user asks who they are, Then the API returns their email', async () => {
      const cookie = sessionCookie(
        await login(account.email, account.password),
      );

      const response = await whoAmI(cookie);

      expect(response.body.email).toBe(account.email);
    });

    it('Given a delegator session, When the user asks who they are, Then the API returns their role', async () => {
      const cookie = sessionCookie(
        await login(account.email, account.password),
      );

      const response = await whoAmI(cookie);

      expect(response.body.roles).toEqual(['delegator']);
    });
  });

  describe('Wrong credentials', () => {
    it('Given a wrong password, When the user logs in, Then the error code is INVALID_CREDENTIALS', async () => {
      const response = await login(account.email, 'WrongPassword1');

      expect(response.body.code).toBe('INVALID_CREDENTIALS');
    });

    it('Given an unknown email, When the user logs in, Then the error code is INVALID_CREDENTIALS', async () => {
      const response = await login('nobody@example.com', account.password);

      expect(response.body.code).toBe('INVALID_CREDENTIALS');
    });

    it('Given an unknown email, When the user logs in, Then the API answers 401', async () => {
      const response = await login('nobody@example.com', account.password);

      expect(response.status).toBe(401);
    });

    it('Given a wrong password, When the user logs in, Then no cookie is set', async () => {
      const response = await login(account.email, 'WrongPassword1');

      expect(sessionCookie(response)).toBe('');
    });
  });

  describe('Account lock', () => {
    it('Given 4 failures, When the user logs in with the right password, Then the login succeeds', async () => {
      await failLogin(4);

      const response = await login(account.email, account.password);

      expect(response.status).toBe(201);
    });

    it('Given 5 failures in 15 minutes, When the user logs in with the right password, Then the error code is ACCOUNT_LOCKED', async () => {
      await failLogin(5);

      const response = await login(account.email, account.password);

      expect(response.body.code).toBe('ACCOUNT_LOCKED');
    });

    it('Given 5 failures 16 minutes ago, When the user logs in with the right password, Then the login succeeds', async () => {
      await failLogin(5);
      await pool.query(
        "UPDATE identity.login_attempts SET attempted_at = attempted_at - interval '16 minutes'",
      );

      const response = await login(account.email, account.password);

      expect(response.status).toBe(201);
    });

    it('Given 4 failures then a success then 1 failure, When the user logs in, Then the account is not locked', async () => {
      await failLogin(4);
      await login(account.email, account.password);
      await failLogin(1);

      const response = await login(account.email, account.password);

      expect(response.status).toBe(201);
    });
  });

  describe('Suspended account', () => {
    it('Given a suspended account, When the user logs in with the right password, Then the error code is ACCOUNT_SUSPENDED', async () => {
      await pool.query('UPDATE identity.users SET is_suspended = true');

      const response = await login(account.email, account.password);

      expect(response.body.code).toBe('ACCOUNT_SUSPENDED');
    });

    it('Given an open session, When the account gets suspended, Then the session is refused', async () => {
      const cookie = sessionCookie(
        await login(account.email, account.password),
      );
      await pool.query('UPDATE identity.users SET is_suspended = true');

      const response = await whoAmI(cookie);

      expect(response.status).toBe(401);
    });
  });

  describe('Protected route and tokens', () => {
    it('Given no cookie, When the user asks who they are, Then the API answers 401', async () => {
      const response = await request(app.getHttpServer()).get(
        '/api/v1/sessions/current',
      );

      expect(response.status).toBe(401);
    });

    it('Given a token with a modified signature, When the user asks who they are, Then the API answers 401', async () => {
      const cookie = cookieValue(
        sessionCookie(await login(account.email, account.password)),
      );
      const tampered = `${cookie.slice(0, -2)}${cookie.endsWith('AA') ? 'BB' : 'AA'}`;

      const response = await whoAmI(tampered);

      expect(response.status).toBe(401);
    });

    it('Given an unsigned token, When the user asks who they are, Then the API answers 401', async () => {
      const header = Buffer.from('{"alg":"none","typ":"JWT"}').toString(
        'base64url',
      );
      const body = Buffer.from('{"sub":"x","sid":"y"}').toString('base64url');

      const response = await whoAmI(`taskd_session=${header}.${body}.`);

      expect(response.status).toBe(401);
    });

    it('Given a session inactive for 8 days, When the user asks who they are, Then the API answers 401', async () => {
      const cookie = sessionCookie(
        await login(account.email, account.password),
      );
      await pool.query(
        "UPDATE identity.sessions SET last_activity_at = now() - interval '8 days'",
      );

      const response = await whoAmI(cookie);

      expect(response.status).toBe(401);
    });
  });

  describe('Logout', () => {
    it('Given an open session, When the user logs out, Then the API answers 204', async () => {
      const cookie = sessionCookie(
        await login(account.email, account.password),
      );

      const response = await request(app.getHttpServer())
        .delete('/api/v1/sessions/current')
        .set('Cookie', cookieValue(cookie));

      expect(response.status).toBe(204);
    });

    it('Given a logged out session, When the old token is reused, Then the API answers 401', async () => {
      const cookie = sessionCookie(
        await login(account.email, account.password),
      );
      await request(app.getHttpServer())
        .delete('/api/v1/sessions/current')
        .set('Cookie', cookieValue(cookie));

      const response = await whoAmI(cookie);

      expect(response.status).toBe(401);
    });
  });
});
