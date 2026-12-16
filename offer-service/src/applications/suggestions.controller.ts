import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiProperty,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { SESSION_COOKIE } from '../auth/auth.constants.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { SuggestedCollaborator } from '../auth/identity.client.js';
import { Roles } from '../auth/roles.decorator.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { SessionAuthGuard } from '../auth/session-auth.guard.js';
import { SuggestionsService } from './suggestions.service.js';

// Une suggestion (même carte que la recherche de postulants d'identity-service).
export class SuggestionDto {
  @ApiProperty({ format: 'uuid' }) userId!: string;
  @ApiProperty() firstName!: string;
  @ApiProperty() lastName!: string;
  @ApiProperty({ nullable: true, type: String }) title!: string | null;
  @ApiProperty({ nullable: true, type: String }) biographyExcerpt!:
    string | null;
  @ApiProperty({ type: String, isArray: true, format: 'uuid' })
  skillIds!: string[];
  @ApiProperty({ example: 1 }) matchingSkills!: number;
}

function toSuggestion(s: SuggestedCollaborator): SuggestionDto {
  return {
    userId: s.userId,
    firstName: s.firstName,
    lastName: s.lastName,
    title: s.title,
    biographyExcerpt: s.biographyExcerpt,
    skillIds: s.skillIds,
    matchingSkills: s.matchingSkills,
  };
}

@ApiTags('candidates')
@ApiCookieAuth(SESSION_COOKIE)
@ApiUnauthorizedResponse({ description: 'Not signed in' })
@ApiForbiddenResponse({ description: 'FORBIDDEN_ROLE or NOT_OFFER_OWNER' })
@ApiNotFoundResponse({ description: 'TASK_NOT_FOUND' })
@ApiServiceUnavailableResponse({ description: 'identity-service unreachable' })
// GET /api/v1/tasks/:taskId/suggestions (US-46).
@Controller('tasks/:taskId/suggestions')
@UseGuards(SessionAuthGuard, RolesGuard)
@Roles('delegator')
export class SuggestionsController {
  constructor(private readonly suggestions: SuggestionsService) {}

  @Get()
  @ApiOkResponse({ type: SuggestionDto, isArray: true })
  @ApiConflictResponse({ description: 'TASK_NOT_OPEN (task not published)' })
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Param('taskId', ParseUUIDPipe) taskId: string,
  ): Promise<SuggestionDto[]> {
    return (await this.suggestions.forTask(user.id, taskId)).map(toSuggestion);
  }
}
