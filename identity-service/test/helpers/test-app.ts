// Outils de test NestJS
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
// Le module racine et les réglages communs, exactement comme en production
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/common/configure-app.js';

// Construit l'application complète pour un fichier de test
export async function createTestApp(): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();
  return app;
}