// Outils de test de NestJS : construisent l'application sans démarrer de vrai serveur
import { Test } from '@nestjs/testing';
// Type de l'application Nest
import type { INestApplication } from '@nestjs/common';
// Supertest envoie de vraies requêtes HTTP à l'application
import request from 'supertest';
// Le même module racine qu'en production
import { AppModule } from '../src/app.module.js';
// Les mêmes réglages qu'en production
import { configureApp } from '../src/common/configure-app.js';

// Le bloc describe porte le nom de la fonctionnalité, en anglais (CDC §9.4)
describe('Health check', () => {
  // L'application testée, partagée par les tests du bloc
  let app: INestApplication;

  // Avant tous les tests : construit et initialise l'application
  beforeAll(async () => {
    // Compile le module racine (connexion à la vraie base PostgreSQL de .env)
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    // Crée l'application à partir du module compilé
    app = moduleRef.createNestApplication();
    // Applique exactement les mêmes réglages que main.ts
    configureApp(app);
    // Initialise l'application (routes, connexions)
    await app.init();
  });

  // Après tous les tests : ferme l'application et la base
  afterAll(async () => {
    await app.close();
  });

  // Intitulé Given / When / Then en anglais, une seule assertion (CDC §9.4)
  it('Given a running database, When GET /api/v1/health is called, Then the API answers 200', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/health');

    expect(response.status).toBe(200);
  });

  it('Given a running database, When GET /api/v1/health is called, Then the body reports status ok', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/health');

    expect(response.body).toEqual({ status: 'ok' });
  });

  it('Given any request, When GET /api/v1/health is called, Then the X-Powered-By header is hidden', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/health');

    expect(response.headers['x-powered-by']).toBeUndefined();
  });
});