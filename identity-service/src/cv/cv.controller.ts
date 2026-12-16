// Outils NestJS : routes, corps, guards
import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
// Décorateurs Swagger
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { z } from 'zod';
// Briques d'authentification
import { SESSION_COOKIE } from '../auth/auth.constants.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { SessionAuthGuard } from '../auth/session-auth.guard.js';
// Schéma d'entrée et formes de sortie
import {
  CvResponseDto,
  ProfileCompletionResponseDto,
  toCvResponse,
  toProfileCompletionResponse,
} from './dto/cv-response.dto.js';
import { saveCvSchema, type SaveCvDto } from './dto/save-cv.dto.js';
import { CvService } from './cv.service.js';

@ApiTags('cv')
@ApiCookieAuth(SESSION_COOKIE)
@ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
@ApiForbiddenResponse({ description: 'FORBIDDEN_ROLE (collaborators only)' })
// Toujours MON CV : l'identité vient de la session, jamais de l'URL
@Controller('me')
@UseGuards(SessionAuthGuard, RolesGuard)
@Roles('collaborator')
export class CvController {
  constructor(private readonly service: CvService) {}

  // GET /api/v1/me/cv : lire mon CV
  @Get('cv')
  @ApiOkResponse({ type: CvResponseDto })
  @ApiNotFoundResponse({ description: 'CV_NOT_FOUND' })
  async get(@CurrentUser() user: AuthenticatedUser): Promise<CvResponseDto> {
    return toCvResponse(await this.service.get(user.id));
  }

  // PUT /api/v1/me/cv : enregistrer TOUT mon CV (créer ou remplacer)
  // PUT et pas POST : envoyer deux fois le même CV donne le même résultat (idempotent)
  @Put('cv')
  @ApiBody({
    schema: z.toJSONSchema(saveCvSchema, {
      io: 'input',
      // Les règles écrites en code (superRefine) ne se traduisent pas en JSON Schema : on les ignore ici
      unrepresentable: 'any',
    }) as Record<string, unknown>,
  })
  @ApiOkResponse({ type: CvResponseDto })
  @ApiBadRequestResponse({
    description: 'VALIDATION_FAILED (DATE_IN_FUTURE, END_BEFORE_START, ...)',
  })
  async save(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: saveCvSchema }) dto: SaveCvDto,
  ): Promise<CvResponseDto> {
    return toCvResponse(await this.service.save(user.id, dto));
  }

  // GET /api/v1/me/profile-completion : mon profil est-il complété ? (bandeau « Profil incomplet »)
  @Get('profile-completion')
  @ApiOkResponse({ type: ProfileCompletionResponseDto })
  async completion(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ProfileCompletionResponseDto> {
    return toProfileCompletionResponse(await this.service.completion(user.id));
  }
}