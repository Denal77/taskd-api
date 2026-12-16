// Types et pipe de validation fournis par NestJS.
import { INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
// Middleware qui lit les cookies de la requête et les range dans request.cookies (tâche 3).
import cookieParser from 'cookie-parser';
// Lecture de FRONTEND_URL (CORS).
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
// Middleware qui ajoute les en-têtes de sécurité HTTP (CDC §13.3, En-têtes).
import helmet from 'helmet';
// Filtre qui donne la même forme à toutes les erreurs (tâche 2).
import { ProblemDetailsFilter } from './problem-details.filter.js';
// Erreur de validation qui liste les champs en faute (tâche 2).
import { RequestValidationError } from './request-validation.error.js';

// Réglages communs, appelés par main.ts ET par les tests : une seule source de vérité.
export function configureApp(app: INestApplication): void {
  // Toutes les routes commencent par /api/v1 (version de l'API dans le préfixe).
  // Les routes /internal/... (appels entre services, tâche 5a) restent HORS de /api/v1 :
  // elles ne sont pas une API publique et la future passerelle ne les exposera pas.
  app.setGlobalPrefix('api/v1', { exclude: ['internal/{*path}'] });
  // Ajoute HSTS, X-Content-Type-Options, interdiction d'affichage en iframe, etc.
  app.use(helmet());
  // CORS (CDC §13) : seul le front déclaré dans FRONTEND_URL peut appeler l'API depuis un navigateur.
  // credentials: true laisse passer le cookie de session ; le front doit envoyer credentials: 'include'.
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  app.enableCors({
    origin: config.get('FRONTEND_URL', { infer: true }),
    credentials: true,
  });
  // Lit les cookies : sans lui, le guard ne trouverait jamais le jeton de session.
  app.use(cookieParser());
  // Valide chaque entrée qui déclare un schéma Zod ; en cas d'échec, lève notre RequestValidationError.
  app.useGlobalPipes(
    new StandardSchemaValidationPipe({
      exceptionFactory: (issues) => new RequestValidationError(issues),
    }),
  );
  // Transforme toute exception en réponse au format "problem details" (tâche 2).
  app.useGlobalFilters(new ProblemDetailsFilter());
  // Permet à Nest de fermer proprement la base quand le processus s'arrête (Ctrl+C, Docker).
  app.enableShutdownHooks();
}
