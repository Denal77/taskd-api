// Outils NestJS : routes HTTP, injection et erreur 503 prédéfinie
import {
  Controller,
  Get,
  Inject,
  ServiceUnavailableException,
} from '@nestjs/common';
// Décorateurs Swagger : ils documentent la route dans /api/docs
import {
  ApiOkResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
// Type du pool de connexions PostgreSQL
import type { Pool } from 'pg';
// Jeton qui permet de demander le pool à Nest
import { PG_POOL } from '../database/database.module.js';

// Range la route dans la rubrique "health" de Swagger
@ApiTags('health')
// Toutes les routes de ce contrôleur commencent par /health (donc /api/v1/health)
@Controller('health')
export class HealthController {
  // Nest injecte le pool : le contrôleur ne le crée pas lui-même
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  // Répond aux requêtes GET /api/v1/health
  @Get()
  // Documente la réponse 200 dans Swagger
  @ApiOkResponse({
    description: 'Service and database are up',
    schema: { example: { status: 'ok' } },
  })
  // Documente la réponse 503 dans Swagger
  @ApiServiceUnavailableResponse({ description: 'Database is unreachable' })
  async check(): Promise<{ status: 'ok' }> {
    try {
      // Requête la plus simple possible : si elle répond, la base est joignable
      await this.pool.query('SELECT 1');
      // Réponse renvoyée en JSON avec le code 200
      return { status: 'ok' };
    } catch {
      // Base injoignable : code 503, message générique, aucun détail technique
      throw new ServiceUnavailableException('Service unavailable');
    }
  }
}
