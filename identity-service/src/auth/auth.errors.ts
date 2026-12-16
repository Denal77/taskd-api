// Classe mère des erreurs métier
import { DomainError } from '../common/domain-error.js';

// Identifiant inconnu OU mot de passe faux : même erreur pour les deux
export class InvalidCredentialsError extends DomainError {
  readonly code = 'INVALID_CREDENTIALS';
  // 401 : l'identité n'a pas pu être prouvée.
  readonly httpStatus = 401;
  constructor() {
    super('Invalid credentials');
  }
}

// 5 échecs consécutifs en 15 minutes : compte bloqué 15 minutes
export class AccountLockedError extends DomainError {
  readonly code = 'ACCOUNT_LOCKED';
  // 423 Locked : la ressource (le compte) est verrouillée pour le moment
  readonly httpStatus = 423;
  constructor() {
    super('Account temporarily locked');
  }
}

// Compte suspendu par un administrateur
export class AccountSuspendedError extends DomainError {
  readonly code = 'ACCOUNT_SUSPENDED';
  // 403 : on sait qui tu es, mais tu n'as pas le droit d'entrer
  readonly httpStatus = 403;
  constructor() {
    super('Account suspended');
  }
}

// Pas de cookie, jeton falsifié ou expiré, session fermée
export class UnauthenticatedError extends DomainError {
  readonly code = 'UNAUTHENTICATED';
  readonly httpStatus = 401;
  constructor() {
    super('Authentication required');
  }
}

// Connecté, mais pas avec le bon rôle (US-06 : « l'API correspondante répond 403 »).
export class ForbiddenRoleError extends DomainError {
  readonly code = 'FORBIDDEN_ROLE';
  // 403 Forbidden : on sait qui tu es, mais cette route est réservée à l'autre rôle.
  readonly httpStatus = 403;
  constructor() {
    super('Forbidden for this role');
  }
}