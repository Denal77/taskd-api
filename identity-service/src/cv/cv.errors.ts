// Classe mère des erreurs métier
import { DomainError } from '../common/domain-error.js';

// Le collaborateur n'a pas encore enregistré de CV
export class CvNotFoundError extends DomainError {
  readonly code = 'CV_NOT_FOUND';
  readonly httpStatus = 404;
  constructor() {
    super('CV not found');
  }
}