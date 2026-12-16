// Comparaison en temps constant, fournie par Node.
import { timingSafeEqual } from 'node:crypto';
// Outils NestJS pour écrire un guard.
import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import type { Env } from '../config/env.schema.js';
// Même erreur 401 que pour un utilisateur non connecté.
import { UnauthenticatedError } from '../auth/auth.errors.js';

// Nom de l'en-tête HTTP qui porte le jeton de service.
export const SERVICE_TOKEN_HEADER = 'x-service-token';

// Vigile des routes /internal : seul un autre service TaskD (qui connaît le jeton) peut entrer.
@Injectable()
export class ServiceTokenGuard implements CanActivate {
  // Le jeton attendu, lu une fois dans .env (validé par Zod).
  private readonly expected: Buffer;

  constructor(config: ConfigService<Env, true>) {
    this.expected = Buffer.from(
      config.getOrThrow('INTERNAL_SERVICE_TOKEN', { infer: true }),
    );
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    // Le jeton reçu, ou une chaîne vide s'il est absent.
    const received = Buffer.from(request.header(SERVICE_TOKEN_HEADER) ?? '');
    // timingSafeEqual prend toujours le même temps : impossible de deviner le jeton caractère par caractère
    // en mesurant les temps de réponse. Il exige deux tailles égales, d'où le premier test.
    const ok =
      received.length === this.expected.length &&
      timingSafeEqual(received, this.expected);
    if (!ok) throw new UnauthenticatedError();
    return true;
  }
}
