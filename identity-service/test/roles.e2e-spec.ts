import { Controller, Get, UseGuards } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { AuthModule } from '../src/auth/auth.module.js';
import { Roles } from '../src/auth/roles.decorator.js';
import { RolesGuard } from '../src/auth/roles.guard.js';
import { SessionAuthGuard } from '../src/auth/session-auth.guard.js';
import { configureApp } from '../src/common/configure-app.js';
import { getPool, resetDatabase } from './helpers/database.js';

@Controller('test-roles')
@UseGuards(SessionAuthGuard, RolesGuard)
class RolesProbeController {
  @Get('delegator-only')
  @Roles('delegator')
  delegatorOnly() {
    return { ok: true };
  }

  @Get('collaborator-only')
  @Roles('collaborator')
  collaboratorOnly() {
    return { ok: true };
  }

  @Get('any-role')
  anyRole() {
    return { ok: true };
  }
}

const accountWithRole = (email: string, role: string) => ({
  lastName: 'Dosseh',
  firstName: 'David',
  profession: 'Graphiste',
  phoneNumber: '+2290197000000',
  email,
  password: 'Secret123',
  acceptCgu: true,
  role,
});

describe('US-06 - Access restricted by role', () => {
  let app: INestApplication;
  let pool: Pool;
  let delegatorCookie: string;
  let collaboratorCookie: string;

  const loginAs = async (email: string, role: string) => {
    await request(app.getHttpServer())
      .post('/api/v1/users')
      .send(accountWithRole(email, role));
    const response = await request(app.getHttpServer())
      .post('/api/v1/sessions')
      .send({ identifier: email, password: 'Secret123' });
    const cookies = ([] as string[]).concat(
      response.headers['set-cookie'] ?? [],
    );
    return (cookies.find((c) => c.startsWith('taskd_session=')) ?? '').split(
      ';',
    )[0]!;
  };

  const get = (path: string, cookie?: string) => {
    const call = request(app.getHttpServer()).get(`/api/v1/test-roles/${path}`);
    return cookie ? call.set('Cookie', cookie) : call;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule, AuthModule],
      controllers: [RolesProbeController],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    pool = getPool(app);
    await resetDatabase(pool);
    delegatorCookie = await loginAs('delegator@example.com', 'delegator');
    collaboratorCookie = await loginAs(
      'collaborator@example.com',
      'collaborator',
    );
  });

  afterAll(async () => {
    await app.close();
  });

  it('Given a delegator, When they open a delegator-only route, Then the API answers 200', async () => {
    const response = await get('delegator-only', delegatorCookie);

    expect(response.status).toBe(200);
  });

  it('Given a collaborator, When they open a delegator-only route, Then the API answers 403', async () => {
    const response = await get('delegator-only', collaboratorCookie);

    expect(response.status).toBe(403);
  });

  it('Given a collaborator, When they open a delegator-only route, Then the error code is FORBIDDEN_ROLE', async () => {
    const response = await get('delegator-only', collaboratorCookie);

    expect(response.body.code).toBe('FORBIDDEN_ROLE');
  });

  it('Given a delegator, When they open a collaborator-only route, Then the API answers 403', async () => {
    const response = await get('collaborator-only', delegatorCookie);

    expect(response.status).toBe(403);
  });

  it('Given a collaborator, When they open a collaborator-only route, Then the API answers 200', async () => {
    const response = await get('collaborator-only', collaboratorCookie);

    expect(response.status).toBe(200);
  });

  it('Given a collaborator, When they open a route without role restriction, Then the API answers 200', async () => {
    const response = await get('any-role', collaboratorCookie);

    expect(response.status).toBe(200);
  });

  it('Given no session, When a visitor opens a delegator-only route, Then the API answers 401 and not 403', async () => {
    const response = await get('delegator-only');

    expect(response.status).toBe(401);
  });

  it('Given a delegator whose role row is removed, When they open a delegator-only route, Then the API answers 403 immediately', async () => {
    await pool.query(
      `DELETE FROM identity.delegators d USING identity.users u
       WHERE d.user_id = u.id AND u.email = 'delegator@example.com'`,
    );

    const response = await get('delegator-only', delegatorCookie);

    expect(response.status).toBe(403);
  });
});
