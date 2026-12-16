// Outil NestJS qui colle une étiquette (une "métadonnée") sur une route
import { SetMetadata } from '@nestjs/common';
// Type des rôles.
import type { Role } from '../users/user.types.js';

// Nom de l'étiquette, lu ensuite par le RolesGuard
export const ROLES_KEY = 'roles';

// @Roles('delegator') au-dessus d'une route : seuls les délégueurs y entrent (CDC §13.3 :
// « chaque route déclare le ou les rôles autorisés »).
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);