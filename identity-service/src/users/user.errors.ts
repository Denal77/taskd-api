// Classe mère des erreurs métier
import { DomainError } from '../common/domain-error.js';

// Email déjà associé à un compte
export class EmailAlreadyUsedError extends DomainError {
  // Code que le front traduit en « Cet email est déjà associé à un compte »
  readonly code = 'EMAIL_ALREADY_USED';
  // 409 Conflict : la demande entre en conflit avec l'état actuel de la base
  readonly httpStatus = 409;

  constructor() {
    // Message technique en anglais, sans l'email (pas de donnée personnelle dans les journaux)
    super('Email already used');
  }
}