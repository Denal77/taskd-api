// Fabrique qui crée l'application NestJS.
import { NestFactory } from '@nestjs/core';
// Accès aux variables d'environnement validées.
import { ConfigService } from '@nestjs/config';
// Outils qui génèrent la documentation Swagger.
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
// Module racine.
import { AppModule } from './app.module.js';
// Réglages communs (préfixe, sécurité, validation).
import { configureApp } from './common/configure-app.js';
// Type de nos variables d'environnement.
import type { Env } from './config/env.schema.js';

// Fonction de démarrage du service.
async function bootstrap(): Promise<void> {
  // Crée l'application à partir du module racine.
  const app = await NestFactory.create(AppModule);
  // Applique les réglages communs.
  configureApp(app);

  // Récupère les variables validées par Zod.
  const config = app.get<ConfigService<Env, true>>(ConfigService);

  // Swagger UI uniquement hors production (CDC §11.3 et §13.3).
  if (config.get('NODE_ENV', { infer: true }) !== 'production') {
    // Décrit le service : titre, version, authentification par jeton.
    const swaggerConfig = new DocumentBuilder()
      .setTitle('identity-service')
      .setVersion('1.0')
      // Déclare l'authentification par cookie de session (tâche 3).
      .addCookieAuth('taskd_session')
      .build();
    // Génère la spécification OpenAPI et la sert sur /api/docs.
    SwaggerModule.setup(
      'api/docs',
      app,
      SwaggerModule.createDocument(app, swaggerConfig),
    );
  }

  // Démarre le serveur HTTP sur le port validé.
  await app.listen(config.get('PORT', { infer: true }));
}

// Lance le démarrage (await en haut du fichier : possible car le projet est en ESM).
await bootstrap();
