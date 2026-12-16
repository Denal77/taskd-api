// Fabrique qui crée l'application NestJS.
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { configureApp } from './common/configure-app.js';
import type { Env } from './config/env.schema.js';
import { SESSION_COOKIE } from './auth/auth.constants.js';

// Démarrage d'offer-service
async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  const config = app.get<ConfigService<Env, true>>(ConfigService);

  // Swagger uniquement hors production
  if (config.get('NODE_ENV', { infer: true }) !== 'production') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('offer-service')
      .setVersion('1.0')
      // Le même cookie de session que identity-service
      .addCookieAuth(SESSION_COOKIE)
      .build();
    SwaggerModule.setup(
      'api/docs',
      app,
      SwaggerModule.createDocument(app, swaggerConfig),
    );
  }

  await app.listen(config.get('PORT', { infer: true }));
}

await bootstrap();
