// Outil NestJS pour créer son propre décorateur de paramètre
import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { AuthenticatedRequest } from './session-auth.guard.js';
import type { AuthenticatedUser } from './auth.types.js';

// @CurrentUser() dans un contrôleur donne l'utilisateur déposé par le guard
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().user,
);
