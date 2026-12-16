// Outils NestJS pour écrire un guard
import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
// Reflector : l'outil qui relit les étiquettes posées par les décorateurs
import { Reflector } from '@nestjs/core';
// Type des rôles
import type { Role } from '../users/user.types.js';
// Erreur 403
import { ForbiddenRoleError } from './auth.errors.js';
// Nom de l'étiquette posée par @Roles()
import { ROLES_KEY } from './roles.decorator.js';
// La requête, une fois enrichie par SessionAuthGuard
import type { AuthenticatedRequest } from './session-auth.guard.js';

// Second vigile, placé APRÈS SessionAuthGuard : celui-ci a déjà vérifié QUI tu es,
// le RolesGuard vérifie si tu as le DROIT d'entrer
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    // Lit les rôles demandés par @Roles(), sur la méthode d'abord, sinon sur toute la classe
    const required = this.reflector.getAllAndOverride<Role[] | undefined>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );
    // Pas d'étiquette @Roles : tout utilisateur connecté peut entrer
    if (!required || required.length === 0) return true;
    // Les rôles de l'utilisateur, déposés par SessionAuthGuard
    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    // Il suffit d'avoir UN des rôles demandés
    if (required.some((role) => user.roles.includes(role))) return true;
    // Sinon : 403 FORBIDDEN_ROLE
    throw new ForbiddenRoleError();
  }
}