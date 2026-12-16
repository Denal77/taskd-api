import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from './helpers/test-app.js';

// CDC §13 : « CORS limité au domaine du front ». FRONTEND_URL vaut http://localhost:5173 par défaut.
describe('CORS', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('Given the declared front, When the browser asks before a login, Then it is allowed with cookies', async () => {
    const response = await request(app.getHttpServer())
      .options('/api/v1/sessions')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'POST');

    expect(response.headers['access-control-allow-origin']).toBe(
      'http://localhost:5173',
    );
    expect(response.headers['access-control-allow-credentials']).toBe('true');
  });

  it('Given another site, When the browser asks, Then it is not allowed', async () => {
    const response = await request(app.getHttpServer())
      .options('/api/v1/sessions')
      .set('Origin', 'https://pirate.example')
      .set('Access-Control-Request-Method', 'POST');

    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });
});
