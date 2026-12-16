// Outils NestJS pour écrire un guard
import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ForbiddenRoleError } from './auth.errors.js';
import type { Role } from './auth.types.js';
import { ROLES_KEY } from './roles.decorator.js';
import type { AuthenticatedRequest } from './session-auth.guard.js';

// Vigile 2 : même code que dans identity-service
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Role[] | undefined>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required || required.length === 0) return true;
    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (required.some((role) => user.roles.includes(role))) return true;
    throw new ForbiddenRoleError();
  }
}
