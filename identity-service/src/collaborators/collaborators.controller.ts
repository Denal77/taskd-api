import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { SESSION_COOKIE } from '../auth/auth.constants.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { SessionAuthGuard } from '../auth/session-auth.guard.js';
import { CollaboratorsRepository } from './collaborators.repository.js';
import {
  CollaboratorPageDto,
  toCollaboratorCard,
} from './dto/collaborator-card.dto.js';
import {
  COLLABORATORS_PAGE_SIZE,
  searchCollaboratorsQuerySchema,
  type SearchCollaboratorsQuery,
} from './dto/search-collaborators.dto.js';

@ApiTags('collaborators')
@ApiCookieAuth(SESSION_COOKIE)
@ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
@ApiForbiddenResponse({ description: 'FORBIDDEN_ROLE (delegators only)' })
// GET /api/v1/collaborators : « Trouver un postulant » (US-46).
@Controller('collaborators')
@UseGuards(SessionAuthGuard, RolesGuard)
@Roles('delegator')
export class CollaboratorsController {
  constructor(private readonly collaborators: CollaboratorsRepository) {}

  @Get()
  @ApiQuery({
    name: 'skillIds',
    required: false,
    description: 'Identifiants séparés par des virgules',
  })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiOkResponse({ type: CollaboratorPageDto })
  @ApiBadRequestResponse({ description: 'VALIDATION_FAILED' })
  async search(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: searchCollaboratorsQuerySchema })
    query: SearchCollaboratorsQuery,
  ): Promise<CollaboratorPageDto> {
    const { items, total } = await this.collaborators.search({
      skillIds: query.skillIds,
      search: query.search,
      // Un compte à double rôle ne se trouve pas lui-même.
      excludeUserIds: [user.id],
      limit: COLLABORATORS_PAGE_SIZE,
      offset: (query.page - 1) * COLLABORATORS_PAGE_SIZE,
    });
    return {
      items: items.map(toCollaboratorCard),
      page: query.page,
      pageSize: COLLABORATORS_PAGE_SIZE,
      total,
      hasMore: query.page * COLLABORATORS_PAGE_SIZE < total,
    };
  }
}
