import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { z } from 'zod';
import {
  CollaboratorsRepository,
  type CollaboratorCard,
} from '../collaborators/collaborators.repository.js';
import { ServiceTokenGuard } from './service-token.guard.js';

// Corps : les compétences de la tâche, les personnes à écarter (délégueur, candidats déjà là).
const suggestionsSchema = z.strictObject(
  {
    skillIds: z.array(z.uuid()).min(1).max(8),
    excludeUserIds: z.array(z.uuid()).max(500).default([]),
    limit: z.number().int().min(1).max(50).default(10),
  },
  { error: 'UNKNOWN_FIELD' },
);
type SuggestionsDto = z.output<typeof suggestionsSchema>;

@ApiExcludeController()
// POST /internal/collaborators/suggestions : appelée par offer-service (US-46).
@Controller('internal/collaborators')
@UseGuards(ServiceTokenGuard)
export class InternalCollaboratorsController {
  constructor(private readonly collaborators: CollaboratorsRepository) {}

  // Collaborateurs dont les compétences recoupent au moins une compétence de la tâche.
  @Post('suggestions')
  @HttpCode(HttpStatus.OK)
  async suggestions(
    @Body({ schema: suggestionsSchema }) dto: SuggestionsDto,
  ): Promise<{ users: CollaboratorCard[] }> {
    const { items } = await this.collaborators.search({
      skillIds: dto.skillIds,
      excludeUserIds: dto.excludeUserIds,
      limit: dto.limit,
      offset: 0,
    });
    return { users: items };
  }
}
