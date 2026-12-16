// Outils NestJS.
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import { IDENTITY_TIMEOUT_MS } from './auth.constants.js';
import {
  IdentityUnavailableError,
  UnauthenticatedError,
} from './auth.errors.js';
import type { AuthenticatedUser, Role } from './auth.types.js';

// Ce qu'identity-service dit d'un candidat pour sa carte (US-16, tâche 7).
export interface UserSummary {
  userId: string;
  firstName: string;
  lastName: string;
  title: string | null;
  biographyExcerpt: string | null;
}

// Un collaborateur suggéré pour une tâche (US-46).
export interface SuggestedCollaborator extends UserSummary {
  skillIds: string[];
  matchingSkills: number;
}

// Client HTTP vers identity-service : le SEUL endroit d'offer-service qui l'appelle.
@Injectable()
export class IdentityClient {
  private readonly logger = new Logger(IdentityClient.name);
  private readonly baseUrl: string;
  private readonly serviceToken: string;

  constructor(config: ConfigService<Env, true>) {
    this.baseUrl = config.getOrThrow('IDENTITY_SERVICE_URL', { infer: true });
    this.serviceToken = config.getOrThrow('INTERNAL_SERVICE_TOKEN', {
      infer: true,
    });
  }

  // Demande à identity-service si le jeton de session est valable, avec quels rôles,
  // et si le profil de collaborateur est complété (tâche 6).
  async verifySession(token: string): Promise<AuthenticatedUser> {
    const response = await this.post('/internal/sessions/verify', { token });
    // 401 : session fermée, expirée, falsifiée, compte suspendu.
    if (response.status === 401) throw new UnauthenticatedError();
    this.assertOk(response);
    const body = (await response.json()) as {
      userId: string;
      roles: Role[];
      profileCompleted?: boolean;
    };
    return {
      id: body.userId,
      roles: body.roles,
      // « === true » : si identity-service ne renvoie pas le champ, on considère le profil incomplet.
      profileCompleted: body.profileCompleted === true,
    };
  }

  // Résumés des candidats (nom, titre, extrait), en UN seul appel (tâche 7, décision 2A).
  async getUserSummaries(userIds: string[]): Promise<UserSummary[]> {
    if (userIds.length === 0) return [];
    const response = await this.post('/internal/users/summaries', { userIds });
    this.assertOk(response);
    const body = (await response.json()) as { users: UserSummary[] };
    return body.users;
  }

  // Collaborateurs dont les compétences recoupent celles d'une tâche (US-46).
  async getSuggestions(
    skillIds: string[],
    excludeUserIds: string[],
    limit: number,
  ): Promise<SuggestedCollaborator[]> {
    if (skillIds.length === 0) return [];
    const response = await this.post('/internal/collaborators/suggestions', {
      skillIds,
      excludeUserIds,
      limit,
    });
    this.assertOk(response);
    const body = (await response.json()) as { users: SuggestedCollaborator[] };
    return body.users;
  }

  // Appel POST commun : jeton de service, JSON, délai maximal de 3 s.
  private async post(path: string, payload: unknown): Promise<Response> {
    try {
      // fetch est intégré à Node : pas de bibliothèque à installer.
      return await fetch(new URL(path, this.baseUrl), {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          // Prouve que l'appel vient d'un service TaskD.
          'x-service-token': this.serviceToken,
        },
        body: JSON.stringify(payload),
        // Au-delà de 3 s, on abandonne : un service lent ne doit pas bloquer celui-ci.
        signal: AbortSignal.timeout(IDENTITY_TIMEOUT_MS),
      });
    } catch (error) {
      // Réseau coupé, service arrêté, délai dépassé : 503, détail seulement dans les journaux.
      this.logger.error(`Identity service unreachable: ${String(error)}`);
      throw new IdentityUnavailableError();
    }
  }

  // Toute réponse inattendue : on ne fait pas confiance, 503.
  private assertOk(response: Response): void {
    if (!response.ok) {
      this.logger.error(`Identity service answered ${response.status}`);
      throw new IdentityUnavailableError();
    }
  }
}
