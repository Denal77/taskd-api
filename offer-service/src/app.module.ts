import { Module } from '@nestjs/common';
// Lit et valide les variables d'environnement.
import { ConfigModule } from '@nestjs/config';
import { ApplicationsModule } from './applications/applications.module.js';
import { AuthModule } from './auth/auth.module.js';
import { BrowseModule } from './browse/browse.module.js';
import { validateEnv } from './config/env.schema.js';
import { DatabaseModule } from './database/database.module.js';
import { FilesModule } from './files/files.module.js';
import { HealthModule } from './health/health.module.js';
import { InternalModule } from './internal/internal.module.js';
import { OffersModule } from './offers/offers.module.js';
import { SkillsModule } from './skills/skills.module.js';
import { StorageModule } from './storage/storage.module.js';
import { TasksModule } from './tasks/tasks.module.js';

// Module racine d'offer-service.
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // En test, on lit .env.test (base jetable), sinon .env.
      envFilePath: process.env.NODE_ENV === 'test' ? '.env.test' : '.env',
      validate: validateEnv,
    }),
    DatabaseModule,
    StorageModule,
    HealthModule,
    AuthModule,
    OffersModule,
    SkillsModule,
    TasksModule,
    FilesModule,
    ApplicationsModule,
    BrowseModule,
    InternalModule,
  ],
})
export class AppModule {}
