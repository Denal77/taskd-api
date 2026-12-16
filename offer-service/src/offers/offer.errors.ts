// Classe mère des erreurs métier
import { DomainError } from '../common/domain-error.js';

// Offre inexistante OU appartenant à un autre délégueur (même réponse, scénario 3)
export class OfferNotFoundError extends DomainError {
  readonly code = 'OFFER_NOT_FOUND';
  readonly httpStatus = 404;
  constructor() {
    super('Offer not found');
  }
}

// Suppression refusée : au moins une tâche de l'offre a été publiée (décision 3A)
export class OfferNotDraftError extends DomainError {
  readonly code = 'OFFER_NOT_DRAFT';
  readonly httpStatus = 409;
  constructor() {
    super('Only a draft offer can be deleted');
  }
}
