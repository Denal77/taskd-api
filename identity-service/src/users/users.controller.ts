// Outils NestJS : routes, corps de requête, code de statut.
import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Res,
} from '@nestjs/common';
// Type de la réponse Express : on y écrit le cookie de session.
import type { Response } from 'express';
// Décorateurs Swagger.
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiTags,
} from '@nestjs/swagger';
// Zod sait produire un schéma JSON, que Swagger affiche.
import { z } from 'zod';
// Schéma et type du corps reçu.
import { createUserSchema, type CreateUserDto } from './dto/create-user.dto.js';
// Forme de la réponse et convertisseur.
import { toUserResponse, UserResponseDto } from './dto/user-response.dto.js';
// Règles métier.
import { UsersService } from './users.service.js';
// Ouverture de session et cookie (tâche 4 : connecté dès l'inscription).
import { AuthService } from '../auth/auth.service.js';
import { setSessionCookie } from '../auth/session-cookie.js';

@ApiTags('users')
// Route de base : /api/v1/users (un nom au pluriel, pas un verbe : ressource 04 §2.2).
@Controller('users')
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly auth: AuthService,
  ) {}

  // POST /api/v1/users : créer un compte.
  @Post()
  // 201 Created : une ressource a été créée.
  @HttpCode(HttpStatus.CREATED)
  // Swagger affiche le schéma Zod converti en JSON Schema (mode "input" : avant transformation).
  @ApiBody({
    schema: z.toJSONSchema(createUserSchema, { io: 'input' }) as Record<
      string,
      unknown
    >,
  })
  @ApiCreatedResponse({
    type: UserResponseDto,
    description: 'Account created, user logged in (session cookie set)',
  })
  @ApiBadRequestResponse({
    description:
      'Validation failed (code VALIDATION_FAILED, field list in errors)',
  })
  @ApiConflictResponse({
    description: 'Email already used (code EMAIL_ALREADY_USED)',
  })
  // { schema } : le pipe global valide le corps avec Zod AVANT d'entrer dans la méthode.
  async create(
    @Body({ schema: createUserSchema }) dto: CreateUserDto,
    // passthrough : on écrit le cookie, et Nest envoie quand même la valeur retournée.
    @Res({ passthrough: true }) response: Response,
  ): Promise<UserResponseDto> {
    // 1. Crée le compte et son rôle (une transaction).
    const user = await this.usersService.register(dto);
    // 2. US-03 / US-04 : « l'utilisateur est connecté » dès l'inscription.
    setSessionCookie(response, await this.auth.startSession(user.id));
    // 3. Réponse publique, sans hash ni jeton.
    return toUserResponse(user);
  }
}
