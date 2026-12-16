// Outils NestJS pour écrire un guard
import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
// Type de la requête Express
import type { Request } from 'express';
// Nom du cookie
import { SESSION_COOKIE } from './auth.constants.js';
// La logique de vérification
import { AuthService } from './auth.service.js';
import type { AuthenticatedUser } from './auth.types.js';

// La requête, enrichie de l'utilisateur connecté une fois le guard passé
export interface AuthenticatedRequest extends Request {
  user: AuthenticatedUser;
}

// Le guard est le vigile placé devant une route : il laisse passer ou lève une erreur 401
@Injectable()
export class SessionAuthGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // Récupère la requête HTTP en cours
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    // Lit le cookie (rendu disponible par cookie-parser, voir configure-app.ts)
    const cookies = request.cookies as Record<string, string | undefined>;
    // Vérifie le jeton et la session ; en cas de problème, authenticate lève UnauthenticatedError (401)
    request.user = await this.auth.authenticate(cookies[SESSION_COOKIE]);
    // Tout est bon : la requête continue vers le contrôleur
    return true;
  }
}