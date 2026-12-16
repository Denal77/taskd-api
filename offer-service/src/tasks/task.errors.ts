import { DomainError } from '../common/domain-error.js';

// Tâche inexistante, d'une autre offre, ou d'un autre délégueur.
export class TaskNotFoundError extends DomainError {
  readonly code = 'TASK_NOT_FOUND';
  readonly httpStatus = 404;
  constructor() {
    super('Task not found');
  }
}

// US-11 : le nom est unique au sein de l'offre.
export class TaskNameTakenError extends DomainError {
  readonly code = 'TASK_NAME_TAKEN';
  readonly httpStatus = 409;
  constructor() {
    super('A task with this name already exists in this offer');
  }
}

// US-10 : 10 tâches au plus par offre.
export class OfferTaskLimitError extends DomainError {
  readonly code = 'OFFER_TASK_LIMIT_REACHED';
  readonly httpStatus = 409;
  constructor() {
    super('This offer already has the maximum number of tasks');
  }
}

// Décision 2A : modification, suppression et publication seulement en brouillon.
export class TaskNotDraftError extends DomainError {
  readonly code = 'TASK_NOT_DRAFT';
  readonly httpStatus = 409;
  constructor() {
    super('Only a draft task can be changed');
  }
}

// Règle 2 : on ne publie pas une tâche dont la deadline est passée.
export class TaskDeadlinePassedError extends DomainError {
  readonly code = 'TASK_DEADLINE_PASSED';
  readonly httpStatus = 409;
  constructor() {
    super('The task deadline is no longer in the future');
  }
}
