import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiQuery,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { z } from 'zod';
import { SESSION_COOKIE } from '../auth/auth.constants.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { SessionAuthGuard } from '../auth/session-auth.guard.js';
import { CandidatesService } from './candidates.service.js';
import {
  acceptSchema,
  listCandidatesQuerySchema,
  rejectSchema,
  type AcceptDto,
  type ListCandidatesQuery,
  type RejectDto,
} from './dto/candidate-input.dto.js';
import {
  CandidateResponseDto,
  DecisionResponseDto,
  toCandidateResponse,
  toDecisionResponse,
} from './dto/candidate-response.dto.js';

const jsonSchema = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as object;

@ApiTags('candidates')
@ApiCookieAuth(SESSION_COOKIE)
@ApiUnauthorizedResponse({ description: 'Not signed in' })
@ApiForbiddenResponse({ description: 'FORBIDDEN_ROLE or NOT_OFFER_OWNER' })
@ApiNotFoundResponse({ description: 'TASK_NOT_FOUND or APPLICATION_NOT_FOUND' })
@ApiServiceUnavailableResponse({ description: 'identity-service unreachable' })
// /api/v1/tasks/:taskId/applications : même ressource que « Postuler », vue du délégueur.
@Controller('tasks/:taskId/applications')
@UseGuards(SessionAuthGuard, RolesGuard)
@Roles('delegator')
export class CandidatesController {
  constructor(private readonly candidates: CandidatesService) {}

  // US-16 : les candidats d'une tâche.
  @Get()
  @ApiQuery({
    name: 'includeRejected',
    required: false,
    enum: ['true', 'false'],
  })
  @ApiOkResponse({ type: CandidateResponseDto, isArray: true })
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Query({ schema: listCandidatesQuerySchema }) query: ListCandidatesQuery,
  ): Promise<CandidateResponseDto[]> {
    return (
      await this.candidates.list(user.id, taskId, query.includeRejected)
    ).map(toCandidateResponse);
  }

  // US-17 : « Accepter » avec le montant convenu (US-29).
  @Post(':collaboratorId/accept')
  @HttpCode(200)
  @ApiBody({ schema: jsonSchema(acceptSchema) })
  @ApiOkResponse({ type: DecisionResponseDto })
  @ApiBadRequestResponse({ description: 'AGREED_AMOUNT_OUT_OF_RANGE' })
  @ApiConflictResponse({
    description:
      'TASK_FULL, TASK_NOT_OPEN, TASK_DEADLINE_PASSED or APPLICATION_NOT_PENDING',
  })
  async accept(
    @CurrentUser() user: AuthenticatedUser,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Param('collaboratorId', ParseUUIDPipe) collaboratorId: string,
    @Body({ schema: acceptSchema }) dto: AcceptDto,
  ): Promise<DecisionResponseDto> {
    return toDecisionResponse(
      await this.candidates.accept(
        user.id,
        taskId,
        collaboratorId,
        dto.agreedAmount,
      ),
    );
  }

  // US-17 : « Refuser », motif facultatif.
  @Post(':collaboratorId/reject')
  @HttpCode(200)
  @ApiBody({ schema: jsonSchema(rejectSchema) })
  @ApiOkResponse({ type: DecisionResponseDto })
  @ApiConflictResponse({ description: 'APPLICATION_NOT_PENDING' })
  async reject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Param('collaboratorId', ParseUUIDPipe) collaboratorId: string,
    @Body({ schema: rejectSchema }) dto: RejectDto,
  ): Promise<DecisionResponseDto> {
    return toDecisionResponse(
      await this.candidates.reject(user.id, taskId, collaboratorId, dto.reason),
    );
  }

  // US-29 : annuler la sélection pour corriger le montant.
  @Post(':collaboratorId/cancel-selection')
  @HttpCode(200)
  @ApiOkResponse({ type: DecisionResponseDto })
  @ApiConflictResponse({
    description: 'APPLICATION_NOT_SELECTED or SELECTION_ALREADY_ANSWERED',
  })
  async cancelSelection(
    @CurrentUser() user: AuthenticatedUser,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Param('collaboratorId', ParseUUIDPipe) collaboratorId: string,
  ): Promise<DecisionResponseDto> {
    return toDecisionResponse(
      await this.candidates.cancelSelection(user.id, taskId, collaboratorId),
    );
  }
}
