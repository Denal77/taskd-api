import { DomainError } from '../common/domain-error.js';

// US-16 et US-17 : seul le propriétaire de l'offre voit et décide (décision 3A : 403, comme le cahier).
export class NotOfferOwnerError extends DomainError {
  readonly code = 'NOT_OFFER_OWNER';
  readonly httpStatus = 403;
  constructor() {
    super('Only the owner of the offer can manage its candidates');
  }
}

// Accepter ou refuser : seulement une candidature « envoyée ».
// Une candidature refusée ne peut plus être acceptée (US-17).
export class ApplicationNotPendingError extends DomainError {
  readonly code = 'APPLICATION_NOT_PENDING';
  readonly httpStatus = 409;
  constructor() {
    super('This application has already been decided or withdrawn');
  }
}

// US-17 : toutes les places de la tâche sont déjà attribuées.
export class TaskFullError extends DomainError {
  readonly code = 'TASK_FULL';
  readonly httpStatus = 409;
  constructor() {
    super('All places of this task are already taken');
  }
}

// Annuler une sélection : seulement une candidature « retenue ».
export class ApplicationNotSelectedError extends DomainError {
  readonly code = 'APPLICATION_NOT_SELECTED';
  readonly httpStatus = 409;
  constructor() {
    super('This application is not selected');
  }
}

// US-29 : la sélection ne s'annule plus une fois que le collaborateur a répondu.
export class SelectionAlreadyAnsweredError extends DomainError {
  readonly code = 'SELECTION_ALREADY_ANSWERED';
  readonly httpStatus = 409;
  constructor() {
    super('The collaborator has already answered this selection');
  }
}
