// Décorateurs et interface de cycle de vie fournis par NestJS
import { Global, Inject, Module, OnApplicationShutdown } from '@nestjs/common';
// Service qui donne accès aux variables d'environnement validées
import { ConfigService } from '@nestjs/config';
// Pool : réserve de connexions PostgreSQL réutilisables, fournie par le driver pg
import { Pool } from 'pg';
// Type de nos variables d'environnement
import type { Env } from '../config/env.schema.js';

// Jeton d'injection : une étiquette unique pour demander "le pool" à Nest
export const PG_POOL = Symbol('PG_POOL');

// @Global : le module est disponible partout sans devoir l'importer dans chaque module
@Global()
// @Module : déclare ce que le module fabrique (providers) et ce qu'il partage (exports)
@Module({
  providers: [
    {
      // Quand une classe demande PG_POOL...
      provide: PG_POOL,
      // ...Nest lui injecte d'abord le ConfigService...
      inject: [ConfigService],
      // ...puis appelle cette fabrique, qui crée UN seul pool pour toute l'application
      useFactory: (config: ConfigService<Env, true>) =>
        new Pool({
          // Adresse de connexion lue dans .env ; getOrThrow plante si elle manque
          connectionString: config.getOrThrow('DATABASE_URL', { infer: true }),
          // Au plus 10 connexions ouvertes en même temps
          max: 10,
          // Abandonne une tentative de connexion après 5 s (base injoignable)
          connectionTimeoutMillis: 5_000,
        }),
    },
  ],
  // Rend PG_POOL disponible pour les autres modules (repositories, health...)
  exports: [PG_POOL],
})
// OnApplicationShutdown : Nest appelle onApplicationShutdown quand l'application s'arrête
export class DatabaseModule implements OnApplicationShutdown {
  // Le module reçoit lui-même le pool pour pouvoir le fermer proprement
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  // Ferme toutes les connexions à l'arrêt (sinon les tests ne se terminent jamais)
  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}