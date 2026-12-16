// Outils NestJS : routes, corps, code de statut, réponse, guards
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
// Décorateurs Swagger
import {
  ApiBody,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
// Types Express : on écrit le cookie dans la réponse
import type { Response } from 'express';
import { z } from 'zod';
// Forme de la réponse publique d'un utilisateur (tâche 2)
import {
  toUserResponse,
  UserResponseDto,
} from '../users/dto/user-response.dto.js';
import { SESSION_COOKIE } from './auth.constants.js';
import { AuthService } from './auth.service.js';
import type { AuthenticatedUser } from './auth.types.js';
import { CurrentUser } from './current-user.decorator.js';
import { loginSchema, type LoginDto } from './dto/login.dto.js';
import { SessionAuthGuard } from './session-auth.guard.js';
// Écriture et effacement du cookie de session (partagés avec l'inscription)
import { clearSessionCookie, setSessionCookie } from './session-cookie.js';

@ApiTags('sessions')
// Se connecter = créer une session ; se déconnecter = la supprimer (des noms, pas des verbes)
@Controller('sessions')
export class SessionsController {
  constructor(private readonly auth: AuthService) {}

  // POST /api/v1/sessions : se connecter
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiBody({
    schema: z.toJSONSchema(loginSchema, { io: 'input' }) as Record<
      string,
      unknown
    >,
  })
  @ApiCreatedResponse({
    type: UserResponseDto,
    description: 'Logged in, session cookie set',
  })
  @ApiUnauthorizedResponse({ description: 'INVALID_CREDENTIALS' })
  @ApiForbiddenResponse({ description: 'ACCOUNT_SUSPENDED' })
  @ApiResponse({ status: 423, description: 'ACCOUNT_LOCKED' })
  async login(
    @Body({ schema: loginSchema }) dto: LoginDto,
    // passthrough : on écrit le cookie, et Nest envoie quand même la valeur retournée
    @Res({ passthrough: true }) response: Response,
  ): Promise<UserResponseDto> {
    const { token, user } = await this.auth.login(dto);
    // Dépose le JWT dans le cookie HttpOnly (voir session-cookie.ts)
    setSessionCookie(response, token);
    // Le jeton n'apparaît JAMAIS dans le corps : seulement dans le cookie HttpOnly
    return toUserResponse(user);
  }

  // GET /api/v1/sessions/current : qui suis-je ? (sert à vérifier qu'on est connecté)
  @Get('current')
  @UseGuards(SessionAuthGuard)
  @ApiCookieAuth(SESSION_COOKIE)
  @ApiOkResponse({ type: UserResponseDto })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  async current(
    @CurrentUser() current: AuthenticatedUser,
  ): Promise<UserResponseDto> {
    return toUserResponse(await this.auth.getCurrentUser(current.id));
  }

  // DELETE /api/v1/sessions/current : se déconnecter
  @Delete('current')
  @UseGuards(SessionAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth(SESSION_COOKIE)
  @ApiNoContentResponse({ description: 'Logged out, session invalidated' })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  async logout(
    @CurrentUser() current: AuthenticatedUser,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    // 1. Ferme la session en base : le JWT ne marchera plus, même s'il a été copié
    await this.auth.logout(current.sessionId);
    // 2. Demande au navigateur d'effacer le cookie
    clearSessionCookie(response);
  }
}