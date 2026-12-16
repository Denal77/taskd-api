// Comparaison en temps constant, fournie par Node.
import { timingSafeEqual } from 'node:crypto';
import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { UnauthenticatedError } from '../auth/auth.errors.js';
import type { Env } from '../config/env.schema.js';

// Même en-tête et même jeton que dans identity-service.
export const SERVICE_TOKEN_HEADER = 'x-service-token';

// Vigile des routes /internal : seul un service TaskD (qui connaît le jeton) peut entrer.
@Injectable()
export class ServiceTokenGuard implements CanActivate {
  private readonly expected: Buffer;

  constructor(config: ConfigService<Env, true>) {
    this.expected = Buffer.from(
      config.getOrThrow('INTERNAL_SERVICE_TOKEN', { infer: true }),
    );
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const received = Buffer.from(request.header(SERVICE_TOKEN_HEADER) ?? '');
    // timingSafeEqual exige deux tailles égales, d'où le premier test.
    const ok =
      received.length === this.expected.length &&
      timingSafeEqual(received, this.expected);
    if (!ok) throw new UnauthenticatedError();
    return true;
  }
}
