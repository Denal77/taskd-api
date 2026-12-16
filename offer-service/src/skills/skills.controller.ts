import { Controller, Get, UseGuards } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOkResponse,
  ApiProperty,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { SESSION_COOKIE } from '../auth/auth.constants.js';
import { SessionAuthGuard } from '../auth/session-auth.guard.js';
import { SkillsRepository } from './skills.repository.js';

// Une compétence, pour Swagger.
export class SkillResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ example: 'Développement web' }) name!: string;
}

@ApiTags('skills')
@ApiCookieAuth(SESSION_COOKIE)
@ApiUnauthorizedResponse({ description: 'Not signed in' })
// GET /api/v1/skills : les tags proposés à l'étape 3 (US-13).
@Controller('skills')
// Tout utilisateur connecté, délégueur ou collaborateur (le CV en aura aussi besoin).
@UseGuards(SessionAuthGuard)
export class SkillsController {
  constructor(private readonly skills: SkillsRepository) {}

  @Get()
  @ApiOkResponse({ type: SkillResponseDto, isArray: true })
  async list(): Promise<SkillResponseDto[]> {
    return this.skills.findAll();
  }
}
