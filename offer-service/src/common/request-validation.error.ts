// Exception HTTP de base fournie par NestJS
import { BadRequestException } from '@nestjs/common';

// Forme d'un problème de validation selon le standard "Standard Schema" (utilisé par Zod et Nest)
interface ValidationIssue {
  // Message défini dans le schéma : chez nous, c'est un code comme "PASSWORD_TOO_SHORT"
  readonly message: string;
  // Chemin du champ en faute, par exemple ["phoneNumber"]
  readonly path?:
    ReadonlyArray<PropertyKey | { readonly key: PropertyKey }> | undefined;
}

// Une erreur sur un champ : quel champ, et quel code d'erreur
export interface FieldError {
  // Nom du champ en faute, par exemple "phoneNumber"
  field: string;
  // Code d'erreur, par exemple "PHONE_NUMBER_INVALID_FORMAT"
  code: string;
}

// Erreur levée quand le corps de la requête ne respecte pas le schéma Zod (réponse 400)
export class RequestValidationError extends BadRequestException {
  // Liste des champs en faute, que le front affiche sous chaque champ (US-03)
  readonly errors: FieldError[];

  constructor(issues: readonly ValidationIssue[]) {
    // Message générique, sans détail technique
    super('Request validation failed');
    // Transforme chaque problème Zod en { field, code }
    this.errors = issues.map((issue) => ({
      // Le chemin du champ : ["phoneNumber"] devient "phoneNumber". Chaîne vide = objet entier
      field: (issue.path ?? [])
        .map((part) =>
          typeof part === 'object' ? String(part.key) : String(part),
        )
        .join('.'),
      // Le message défini dans le schéma sert de code (voir create-user.dto.ts)
      code: issue.message,
    }));
  }
}
