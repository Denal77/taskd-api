// Liste officielle des intitulés HTTP de Node ("Not Found", "Bad Request"...)
import { STATUS_CODES } from 'node:http';
// Outils NestJS pour intercepter les exceptions
import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
// Types Express pour lire la requête et écrire la réponse
import type { Request, Response } from 'express';
// Nos erreurs métier
import { DomainError } from './domain-error.js';
// Nos erreurs de validation
import { RequestValidationError } from './request-validation.error.js';

// Forme commune de TOUTES les erreurs de l'API
interface ProblemDetails {
  // Adresse qui identifie le type d'erreur
  type: string;
  // Résumé court, en anglais (le texte français est côté front)
  title: string;
  // Code HTTP, répété dans le corps
  status: number;
  // Code stable que le front traduit, par exemple EMAIL_ALREADY_USED
  code: string;
  // Route appelée
  instance: string;
  // Champs en faute (seulement pour une erreur de validation)
  errors?: { field: string; code: string }[];
}

// @Catch() sans argument : ce filtre attrape TOUTES les exceptions
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  // Journal du service : les détails techniques vont ici, jamais dans la réponse
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    // Passe en mode HTTP pour accéder à la requête et à la réponse
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    // Construit le corps d'erreur selon le type d'exception
    // originalUrl : l'adresse complète appelée, préfixe /api/v1 compris
    const problem = this.toProblem(exception, request.originalUrl);
    // Envoie la réponse avec le bon code et le type de contenu officiel de la RFC 9457
    response
      .status(problem.status)
      .type('application/problem+json')
      .json(problem);
  }

  private toProblem(exception: unknown, instance: string): ProblemDetails {
    // Cas 1 : règle métier non respectée (ex. email déjà utilisé)
    if (exception instanceof DomainError) {
      return this.build(
        exception.httpStatus,
        exception.code,
        exception.message,
        instance,
      );
    }
    // Cas 2 : corps de requête invalide, avec la liste des champs
    if (exception instanceof RequestValidationError) {
      return {
        ...this.build(
          400,
          'VALIDATION_FAILED',
          'Request validation failed',
          instance,
        ),
        errors: exception.errors,
      };
    }
    // Cas 3 : exception HTTP de Nest (404 route inconnue, 503 base indisponible...)
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      // Titre générique ("Bad Request") : le message d'origine peut contenir des détails techniques
      // (ex. erreur du lecteur JSON), qu'on ne renvoie jamais au client (scénario d'intrusion 14)
      return this.build(
        status,
        HttpStatus[status] ?? 'HTTP_ERROR',
        STATUS_CODES[status] ?? 'Error',
        instance,
      );
    }
    // Cas 4 : bug imprévu. On journalise le détail, on renvoie un message générique (scénario 14)
    this.logger.error(
      exception instanceof Error ? exception.stack : String(exception),
    );
    return this.build(
      500,
      'INTERNAL_SERVER_ERROR',
      'Internal server error',
      instance,
    );
  }

  // Assemble un corps d'erreur standard
  private build(
    status: number,
    code: string,
    title: string,
    instance: string,
  ): ProblemDetails {
    return {
      // "EMAIL_ALREADY_USED" devient ".../errors/email-already-used"
      type: `https://taskd.example/errors/${code.toLowerCase().replaceAll('_', '-')}`,
      title,
      status,
      code,
      instance,
    };
  }
}
