// Types et pipe de validation fournis par NestJS.
import { INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
// Lit les cookies (le cookie de session posé par identity-service).
import cookieParser from 'cookie-parser';
// Lecture de FRONTEND_URL (CORS).
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
// En-têtes de sécurité HTTP (CDC §13.3).
import helmet from 'helmet';
// Même format d'erreur que identity-service.
import { ProblemDetailsFilter } from './problem-details.filter.js';
import { RequestValidationError } from './request-validation.error.js';

// Réglages communs, appelés par main.ts ET par les tests (même recette que identity-service).
export function configureApp(app: INestApplication): void {
  // Les routes /internal (appels entre services) restent hors du préfixe public.
  app.setGlobalPrefix('api/v1', { exclude: ['internal/{*path}'] });
  app.use(helmet());
  // CORS (CDC §13) : seul le front déclaré dans FRONTEND_URL peut appeler l'API depuis un navigateur.
  // credentials: true laisse passer le cookie de session ; le front doit envoyer credentials: 'include'.
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  app.enableCors({
    origin: config.get('FRONTEND_URL', { infer: true }),
    credentials: true,
  });
  app.use(cookieParser());
  app.useGlobalPipes(
    new StandardSchemaValidationPipe({
      exceptionFactory: (issues) => new RequestValidationError(issues),
    }),
  );
  app.useGlobalFilters(new ProblemDetailsFilter());
  app.enableShutdownHooks();
}
