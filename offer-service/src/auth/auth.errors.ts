// Classe mère des erreurs métier
import { DomainError } from '../common/domain-error.js';

// Pas de cookie, ou session refusée par identity-service
export class UnauthenticatedError extends DomainError {
  readonly code = 'UNAUTHENTICATED';
  readonly httpStatus = 401;
  constructor() {
    super('Authentication required');
  }
}

// Connecté, mais pas avec le bon rôle (US-10 : « l'API répond 403 pour tout autre rôle »)
export class ForbiddenRoleError extends DomainError {
  readonly code = 'FORBIDDEN_ROLE';
  readonly httpStatus = 403;
  constructor() {
    super('Forbidden for this role');
  }
}

// identity-service ne répond pas (arrêté, trop lent) : on ne peut pas vérifier la session
export class IdentityUnavailableError extends DomainError {
  readonly code = 'IDENTITY_UNAVAILABLE';
  // 503 : indisponible pour le moment ; ce n'est ni la faute de l'utilisateur ni un bug
  readonly httpStatus = 503;
  constructor() {
    super('Identity service unavailable');
  }
}
