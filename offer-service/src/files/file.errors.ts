import { DomainError } from '../common/domain-error.js';

export class FileNotFoundError extends DomainError {
  readonly code = 'FILE_NOT_FOUND';
  readonly httpStatus = 404;
  constructor() {
    super('File not found');
  }
}

// Aucun fichier dans le champ « file » du formulaire.
export class FileRequiredError extends DomainError {
  readonly code = 'FILE_REQUIRED';
  readonly httpStatus = 400;
  constructor() {
    super('A file is required');
  }
}

// Le contenu réel n'est pas un format accepté, ou ne correspond pas à l'extension.
export class FileTypeNotAllowedError extends DomainError {
  readonly code = 'FILE_TYPE_NOT_ALLOWED';
  readonly httpStatus = 415;
  constructor() {
    super('Only jpg, png, pdf, docx, ppt and pptx files are accepted');
  }
}

// Plus de 30 Mo.
export class FileTooLargeError extends DomainError {
  readonly code = 'FILE_TOO_LARGE';
  readonly httpStatus = 413;
  constructor() {
    super('The file exceeds 30 MB');
  }
}

// Les pièces jointes de la tâche dépasseraient 100 Mo au total.
export class TaskFilesTooLargeError extends DomainError {
  readonly code = 'TASK_FILES_TOO_LARGE';
  readonly httpStatus = 413;
  constructor() {
    super('The attachments of this task would exceed 100 MB');
  }
}

// Déjà 10 pièces jointes.
export class TaskFileLimitError extends DomainError {
  readonly code = 'TASK_FILE_LIMIT_REACHED';
  readonly httpStatus = 409;
  constructor() {
    super('This task already has the maximum number of attachments');
  }
}

// Lien de téléchargement faux, modifié ou expiré.
export class InvalidDownloadLinkError extends DomainError {
  readonly code = 'DOWNLOAD_LINK_INVALID';
  readonly httpStatus = 403;
  constructor() {
    super('This download link is invalid or has expired');
  }
}
