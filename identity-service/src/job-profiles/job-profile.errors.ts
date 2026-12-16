// Classe mère des erreurs métier
import { DomainError } from '../common/domain-error.js';

// 6e profil refusé : la limite de 5 est atteinte (US-07)
export class JobProfileLimitReachedError extends DomainError {
  readonly code = 'JOB_PROFILE_LIMIT_REACHED';
  // 409 Conflict : la demande est valide, mais l'état actuel (5 profils) l'empêche
  readonly httpStatus = 409;
  constructor() {
    super('Job profile limit reached');
  }
}

// Même intitulé qu'un profil existant, majuscules ignorées (US-07)
export class JobProfileAlreadyExistsError extends DomainError {
  readonly code = 'JOB_PROFILE_ALREADY_EXISTS';
  readonly httpStatus = 409;
  constructor() {
    super('Job profile already exists');
  }
}

// Profil inexistant OU appartenant à un autre collaborateur
// Même réponse dans les deux cas : on ne révèle pas l'existence des profils des autres
export class JobProfileNotFoundError extends DomainError {
  readonly code = 'JOB_PROFILE_NOT_FOUND';
  readonly httpStatus = 404;
  constructor() {
    super('Job profile not found');
  }
}