// Outils NestJS.
import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
// Cache la route dans Swagger : elle ne fait pas partie de l'API publique.
import { ApiExcludeController } from '@nestjs/swagger';
import { z } from 'zod';
import { ServiceTokenGuard } from './service-token.guard.js';
import {
  UserSummariesRepository,
  type UserSummary,
} from './user-summaries.repository.js';

// Corps : la liste des identifiants voulus (1 à 100, sans doublon).
const summariesSchema = z.strictObject(
  {
    userIds: z
      .array(z.uuid({ error: 'USER_ID_INVALID' }), {
        error: 'USER_IDS_REQUIRED',
      })
      .min(1, { error: 'USER_IDS_REQUIRED' })
      // Limite technique : une page de candidats ne dépasse jamais 100 personnes.
      .max(100, { error: 'USER_IDS_TOO_MANY' }),
  },
  { error: 'UNKNOWN_FIELD' },
);
type SummariesDto = z.output<typeof summariesSchema>;

@ApiExcludeController()
// Route finale : POST /internal/users/summaries (hors du préfixe /api/v1).
@Controller('internal/users')
@UseGuards(ServiceTokenGuard)
export class InternalUsersController {
  constructor(private readonly summaries: UserSummariesRepository) {}

  // 200 + { users: [...] } ; un identifiant inconnu est simplement absent de la liste.
  @Post('summaries')
  @HttpCode(HttpStatus.OK)
  async find(
    @Body({ schema: summariesSchema }) dto: SummariesDto,
  ): Promise<{ users: UserSummary[] }> {
    // new Set : retire les doublons avant d'interroger la base.
    return { users: await this.summaries.findMany([...new Set(dto.userIds)]) };
  }
}
