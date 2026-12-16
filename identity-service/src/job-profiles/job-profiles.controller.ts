// Outils NestJS : routes, paramètres, codes de statut, guards
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
// Décorateurs Swagger
import {
  ApiBody,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { z } from 'zod';
// Briques d'authentification de la tâche 4
import { SESSION_COOKIE } from '../auth/auth.constants.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { SessionAuthGuard } from '../auth/session-auth.guard.js';
// Schéma d'entrée et forme de sortie
import { jobProfileSchema, type JobProfileDto } from './dto/job-profile.dto.js';
import {
  JobProfileResponseDto,
  toJobProfileResponse,
} from './dto/job-profile-response.dto.js';
import { JobProfilesService } from './job-profiles.service.js';

// Schéma JSON du corps, affiché par Swagger
const bodySchema = z.toJSONSchema(jobProfileSchema, { io: 'input' }) as Record<
  string,
  unknown
>;

@ApiTags('job-profiles')
@ApiCookieAuth(SESSION_COOKIE)
@ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
@ApiForbiddenResponse({ description: 'FORBIDDEN_ROLE (collaborators only)' })
// "me" : toujours les profils de l'utilisateur connecté, jamais un identifiant d'utilisateur dans l'URL
@Controller('me/job-profiles')
// Deux vigiles pour TOUTES les routes : connecté (401 sinon), puis collaborateur (403 sinon)
@UseGuards(SessionAuthGuard, RolesGuard)
@Roles('collaborator')
export class JobProfilesController {
  constructor(private readonly service: JobProfilesService) {}

  // GET /api/v1/me/job-profiles : mes profils, du rang 1 au rang 5
  @Get()
  @ApiOkResponse({ type: JobProfileResponseDto, isArray: true })
  async list(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<JobProfileResponseDto[]> {
    const profiles = await this.service.list(user.id);
    return profiles.map(toJobProfileResponse);
  }

  // POST /api/v1/me/job-profiles : ajouter un profil
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiBody({ schema: bodySchema })
  @ApiCreatedResponse({ type: JobProfileResponseDto })
  @ApiConflictResponse({
    description: 'JOB_PROFILE_LIMIT_REACHED or JOB_PROFILE_ALREADY_EXISTS',
  })
  async add(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: jobProfileSchema }) dto: JobProfileDto,
  ): Promise<JobProfileResponseDto> {
    return toJobProfileResponse(await this.service.add(user.id, dto.title));
  }

  // PATCH /api/v1/me/job-profiles/:id : modifier l'intitulé
  @Patch(':id')
  @ApiBody({ schema: bodySchema })
  @ApiOkResponse({ type: JobProfileResponseDto })
  @ApiNotFoundResponse({ description: 'JOB_PROFILE_NOT_FOUND' })
  @ApiConflictResponse({ description: 'JOB_PROFILE_ALREADY_EXISTS' })
  async rename(
    @CurrentUser() user: AuthenticatedUser,
    // ParseUUIDPipe : un identifiant qui n'est pas un UUID est refusé avec 400 avant d'aller plus loin
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: jobProfileSchema }) dto: JobProfileDto,
  ): Promise<JobProfileResponseDto> {
    return toJobProfileResponse(
      await this.service.rename(id, user.id, dto.title),
    );
  }

  // DELETE /api/v1/me/job-profiles/:id : supprimer un profil
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Deleted, remaining ranks renumbered' })
  @ApiNotFoundResponse({ description: 'JOB_PROFILE_NOT_FOUND' })
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.service.remove(id, user.id);
  }
}