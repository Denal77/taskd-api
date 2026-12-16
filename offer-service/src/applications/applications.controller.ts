import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiBody,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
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
import type { Env } from '../config/env.schema.js';
import { applySchema, type ApplyDto } from './dto/application-input.dto.js';
import {
  ApplicationResponseDto,
  toApplicationResponse,
} from './dto/application-response.dto.js';
import type { ApplicationView } from './application.types.js';
import { ApplicationsService } from './applications.service.js';

@ApiTags('applications')
@ApiCookieAuth(SESSION_COOKIE)
@ApiUnauthorizedResponse({ description: 'Not signed in' })
@ApiServiceUnavailableResponse({ description: 'identity-service unreachable' })
// Pas de préfixe commun : les routes sont écrites en entier ci-dessous.
@Controller()
// Réservé aux collaborateurs (US-22, US-18).
@UseGuards(SessionAuthGuard, RolesGuard)
@Roles('collaborator')
export class ApplicationsController {
  private readonly responseHours: number;

  constructor(
    private readonly applications: ApplicationsService,
    config: ConfigService<Env, true>,
  ) {
    this.responseHours = config.get('SELECTION_RESPONSE_HOURS', {
      infer: true,
    });
  }

  // US-22 : postuler à une tâche.
  @Post('tasks/:taskId/applications')
  @ApiBody({
    schema: z.toJSONSchema(applySchema, {
      io: 'input',
      unrepresentable: 'any',
    }) as object,
  })
  @ApiCreatedResponse({ type: ApplicationResponseDto })
  @ApiForbiddenResponse({
    description: 'FORBIDDEN_ROLE, PROFILE_INCOMPLETE or CANNOT_APPLY_OWN_TASK',
  })
  @ApiNotFoundResponse({ description: 'TASK_NOT_FOUND' })
  @ApiConflictResponse({
    description: 'ALREADY_APPLIED, TASK_NOT_OPEN or QUIZ_REQUIRED',
  })
  async apply(
    @CurrentUser() user: AuthenticatedUser,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Body({ schema: applySchema }) dto: ApplyDto,
  ): Promise<ApplicationResponseDto> {
    return this.toResponse(
      await this.applications.apply(user, taskId, dto.motivationMessage),
    );
  }

  // « Mes candidatures » (et « Suivi de tâches » pour répondre à une sélection, US-18).
  @Get('me/applications')
  @ApiOkResponse({ type: ApplicationResponseDto, isArray: true })
  async list(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ApplicationResponseDto[]> {
    return (await this.applications.list(user.id)).map((view) =>
      this.toResponse(view),
    );
  }

  // US-22 : retirer sa candidature.
  @Post('me/applications/:taskId/withdraw')
  @HttpCode(200)
  @ApiOkResponse({ type: ApplicationResponseDto })
  @ApiNotFoundResponse({ description: 'APPLICATION_NOT_FOUND' })
  @ApiConflictResponse({ description: 'APPLICATION_NOT_WITHDRAWABLE' })
  async withdraw(
    @CurrentUser() user: AuthenticatedUser,
    @Param('taskId', ParseUUIDPipe) taskId: string,
  ): Promise<ApplicationResponseDto> {
    return this.toResponse(await this.applications.withdraw(user.id, taskId));
  }

  // US-18 « Accepter » : s'engager sur la tâche au montant convenu.
  @Post('me/applications/:taskId/accept-selection')
  @HttpCode(200)
  @ApiOkResponse({ type: ApplicationResponseDto })
  @ApiNotFoundResponse({ description: 'APPLICATION_NOT_FOUND' })
  @ApiConflictResponse({
    description:
      'APPLICATION_NOT_SELECTED, SELECTION_ALREADY_ANSWERED or SELECTION_EXPIRED',
  })
  async acceptSelection(
    @CurrentUser() user: AuthenticatedUser,
    @Param('taskId', ParseUUIDPipe) taskId: string,
  ): Promise<ApplicationResponseDto> {
    return this.toResponse(
      await this.applications.acceptSelection(user.id, taskId),
    );
  }

  // US-18 « Annuler » : décliner la tâche.
  @Post('me/applications/:taskId/decline-selection')
  @HttpCode(200)
  @ApiOkResponse({ type: ApplicationResponseDto })
  @ApiNotFoundResponse({ description: 'APPLICATION_NOT_FOUND' })
  @ApiConflictResponse({
    description:
      'APPLICATION_NOT_SELECTED, SELECTION_ALREADY_ANSWERED or SELECTION_EXPIRED',
  })
  async declineSelection(
    @CurrentUser() user: AuthenticatedUser,
    @Param('taskId', ParseUUIDPipe) taskId: string,
  ): Promise<ApplicationResponseDto> {
    return this.toResponse(
      await this.applications.declineSelection(user.id, taskId),
    );
  }

  private toResponse(view: ApplicationView): ApplicationResponseDto {
    return toApplicationResponse(view, this.responseHours);
  }
}
