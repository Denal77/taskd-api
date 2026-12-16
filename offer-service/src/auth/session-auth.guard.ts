// Outils NestJS pour écrire un guard
import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { SESSION_COOKIE } from './auth.constants.js';
import { UnauthenticatedError } from './auth.errors.js';
import type { AuthenticatedUser } from './auth.types.js';
import { IdentityClient } from './identity.client.js';

// La requête, enrichie de l'utilisateur connecté une fois le guard passé
export interface AuthenticatedRequest extends Request {
  user: AuthenticatedUser;
}

// Vigile 1 d'offer-service : il ne vérifie rien lui-même, il demande à identity-service
@Injectable()
export class SessionAuthGuard implements CanActivate {
  constructor(private readonly identity: IdentityClient) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const cookies = request.cookies as Record<string, string | undefined>;
    const token = cookies[SESSION_COOKIE];
    // Pas de cookie : inutile de déranger identity-service.
    if (!token) throw new UnauthenticatedError();
    request.user = await this.identity.verifySession(token);
    return true;
  }
}
