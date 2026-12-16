import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiQuery,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { SESSION_COOKIE } from '../auth/auth.constants.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { SessionAuthGuard } from '../auth/session-auth.guard.js';
import { DownloadLinkResponseDto } from '../files/dto/file-response.dto.js';
import { BrowseService } from './browse.service.js';
import {
  BROWSE_PAGE_SIZE,
  browseQuerySchema,
  type BrowseQuery,
} from './dto/browse-query.dto.js';
import {
  PublicTaskDetailDto,
  PublicTaskPageDto,
  toPublicTaskCard,
} from './dto/public-task.dto.js';

@ApiTags('browse')
@ApiCookieAuth(SESSION_COOKIE)
@ApiUnauthorizedResponse({ description: 'Not signed in' })
@ApiForbiddenResponse({ description: 'FORBIDDEN_ROLE (collaborators only)' })
@ApiServiceUnavailableResponse({ description: 'identity-service unreachable' })
// /api/v1/tasks : les tâches ouvertes vues par les collaborateurs (US-20, US-21).
@Controller('tasks')
@UseGuards(SessionAuthGuard, RolesGuard)
@Roles('collaborator')
export class BrowseController {
  constructor(private readonly browse: BrowseService) {}

  // US-20 : parcourir et filtrer.
  @Get()
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({
    name: 'skillIds',
    required: false,
    description: 'Identifiants séparés par des virgules',
  })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiOkResponse({ type: PublicTaskPageDto })
  @ApiBadRequestResponse({ description: 'VALIDATION_FAILED' })
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: browseQuerySchema }) query: BrowseQuery,
  ): Promise<PublicTaskPageDto> {
    const result = await this.browse.list(user.id, query);
    return {
      items: result.items.map(toPublicTaskCard),
      page: result.page,
      pageSize: BROWSE_PAGE_SIZE,
      total: result.total,
      hasMore: result.hasMore,
    };
  }

  // US-21 : le détail d'une tâche.
  @Get(':taskId')
  @ApiOkResponse({ type: PublicTaskDetailDto })
  @ApiNotFoundResponse({
    description: 'TASK_NOT_FOUND (inexistante, brouillon ou annulée)',
  })
  async detail(
    @CurrentUser() user: AuthenticatedUser,
    @Param('taskId', ParseUUIDPipe) taskId: string,
  ): Promise<PublicTaskDetailDto> {
    const detail = await this.browse.detail(user.id, taskId);
    // Object.assign : la carte, complétée des pièces jointes, du quiz et de « peut postuler ».
    return Object.assign(toPublicTaskCard(detail), {
      files: detail.files.map((f) => ({
        id: f.id,
        name: f.name,
        type: f.type,
        size: f.size,
      })),
      quiz: detail.quiz,
      canApply: detail.canApply,
    });
  }

  // US-21 : lien signé de 15 minutes pour télécharger une pièce jointe.
  @Get(':taskId/files/:fileId/link')
  @ApiOkResponse({ type: DownloadLinkResponseDto })
  @ApiNotFoundResponse({ description: 'TASK_NOT_FOUND or FILE_NOT_FOUND' })
  async fileLink(
    @CurrentUser() user: AuthenticatedUser,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Param('fileId', ParseUUIDPipe) fileId: string,
  ): Promise<DownloadLinkResponseDto> {
    return this.browse.fileLink(user.id, taskId, fileId);
  }
}
