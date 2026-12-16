// Décorateur qui déclare un module NestJS.
import { Module } from '@nestjs/common';
// Module officiel qui lit le fichier .env.
import { ConfigModule } from '@nestjs/config';
// Notre fonction de validation Zod des variables d'environnement.
import { validateEnv } from './config/env.schema.js';
// Module qui fournit le pool PostgreSQL.
import { DatabaseModule } from './database/database.module.js';
// Module de la route /health.
import { HealthModule } from './health/health.module.js';
// Module des comptes utilisateurs (tâche 2).
import { UsersModule } from './users/users.module.js';
// Module de connexion et des sessions (tâche 3).
import { AuthModule } from './auth/auth.module.js';
// Profils métier du collaborateur (tâche 8a).
import { JobProfilesModule } from './job-profiles/job-profiles.module.js';
// CV du collaborateur et complétion du profil (tâche 8b).
import { CvModule } from './cv/cv.module.js';
// API interne pour les autres services (tâche 5a).
import { InternalModule } from './internal/internal.module.js';
// Recherche de postulants (US-46).
import { CollaboratorsModule } from './collaborators/collaborators.module.js';

// Module racine : il assemble tous les autres.
@Module({
  imports: [
    // Lit .env (ou .env.test pendant les tests : Vitest met NODE_ENV à "test"), valide avec Zod.
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
      envFilePath: process.env.NODE_ENV === 'test' ? '.env.test' : '.env',
    }),
    // Connexion à PostgreSQL.
    DatabaseModule,
    // Route GET /api/v1/health.
    HealthModule,
    // Route POST /api/v1/users.
    UsersModule,
    // Routes /api/v1/sessions.
    AuthModule,
    // Routes /api/v1/me/job-profiles.
    JobProfilesModule,
    // Routes /api/v1/me/cv et /api/v1/me/profile-completion.
    CvModule,
    // Route GET /api/v1/collaborators (recherche de postulants, US-46).
    CollaboratorsModule,
    // Routes /internal/... (réservées aux services).
    InternalModule,
  ],
})
export class AppModule {}
