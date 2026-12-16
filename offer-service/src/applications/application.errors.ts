import { DomainError } from '../common/domain-error.js';

// US-22 : seul un collaborateur au profil complété peut postuler.
// Le front renvoie alors vers la complétion du profil.
export class ProfileIncompleteError extends DomainError {
  readonly code = 'PROFILE_INCOMPLETE';
  readonly httpStatus = 403;
  constructor() {
    super('Complete your profile before applying');
  }
}

// US-22 : impossible de postuler à une tâche dont on est le délégueur.
export class CannotApplyOwnTaskError extends DomainError {
  readonly code = 'CANNOT_APPLY_OWN_TASK';
  readonly httpStatus = 403;
  constructor() {
    super('You cannot apply to your own task');
  }
}

// Tâche inexistante, en brouillon ou annulée (US-21 : « introuvable »).
export class OpenTaskNotFoundError extends DomainError {
  readonly code = 'TASK_NOT_FOUND';
  readonly httpStatus = 404;
  constructor() {
    super('Task not found');
  }
}

// US-22 : tâche clôturée, complète, ou deadline dépassée.
export class TaskNotOpenError extends DomainError {
  readonly code = 'TASK_NOT_OPEN';
  readonly httpStatus = 409;
  constructor() {
    super('This task no longer accepts applications');
  }
}

// Règle 5 : sur une tâche avec quiz, la candidature passe par le quiz (lot 2).
export class QuizRequiredError extends DomainError {
  readonly code = 'QUIZ_REQUIRED';
  readonly httpStatus = 409;
  constructor() {
    super('This task requires passing its quiz to apply');
  }
}

// US-22 : une seule candidature par tâche, même après un retrait (RG-24).
export class AlreadyAppliedError extends DomainError {
  readonly code = 'ALREADY_APPLIED';
  readonly httpStatus = 409;
  constructor() {
    super('You have already applied to this task');
  }
}

export class ApplicationNotFoundError extends DomainError {
  readonly code = 'APPLICATION_NOT_FOUND';
  readonly httpStatus = 404;
  constructor() {
    super('Application not found');
  }
}

// US-22 : on ne retire qu'une candidature encore « envoyée » (pas retenue, pas refusée).
export class ApplicationNotWithdrawableError extends DomainError {
  readonly code = 'APPLICATION_NOT_WITHDRAWABLE';
  readonly httpStatus = 409;
  constructor() {
    super('This application can no longer be withdrawn');
  }
}

// US-18 : le délai de réponse est dépassé, la sélection a été annulée par le système.
export class SelectionExpiredError extends DomainError {
  readonly code = 'SELECTION_EXPIRED';
  readonly httpStatus = 409;
  constructor() {
    super('The response time for this selection has expired');
  }
}
