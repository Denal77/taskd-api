// Outils de test NestJS
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
// Le module racine et les réglages communs, exactement comme en production
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/common/configure-app.js';
import { IdentityClient } from '../../src/auth/identity.client.js';
import { FakeIdentityClient } from './fake-identity.client.js';

// Construit l'application complète, avec un FAUX identity-service
// Les tests d'offer-service ne dépendent pas d'un second service démarré à côté
export async function createTestApp(
  identity: FakeIdentityClient = new FakeIdentityClient(),
): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  })
    // overrideProvider : « quand quelqu'un demande IdentityClient, donne-lui ce faux »
    .overrideProvider(IdentityClient)
    .useValue(identity)
    .compile();
  const app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();
  return app;
}
