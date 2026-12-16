import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Pool, PoolClient } from 'pg';
import type { Env } from '../config/env.schema.js';
import { PG_POOL } from '../database/database.module.js';

type Queryable = Pick<Pool | PoolClient, 'query'>;

// Sur quoi appliquer l'expiration (un seul filtre à la fois, ou aucun pour tout traiter).
export interface ExpiryScope {
  taskId?: string;
  collaboratorId?: string;
  delegatorId?: string;
}

// Règle 8 et US-18 : sans réponse du collaborateur dans le délai, la sélection est annulée.
// Décision A : expiration « à la lecture ». Avant chaque opération qui touche une sélection,
// on fait passer les sélections dépassées à « expired » et on libère leur place.
// [À VÉRIFIER] La notification des deux parties attend le service de communication.
@Injectable()
export class SelectionExpiryService {
  private readonly hours: number;

  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    config: ConfigService<Env, true>,
  ) {
    this.hours = config.get('SELECTION_RESPONSE_HOURS', { infer: true });
  }

  // Renvoie le nombre de sélections expirées. Rejouable sans risque : une sélection
  // déjà expirée n'est plus « selected », elle n'est donc jamais traitée deux fois.
  async expire(
    scope: ExpiryScope = {},
    q: Queryable = this.pool,
  ): Promise<number> {
    const { rows } = await q.query<{ expired: number }>(
      `WITH expired AS (
         UPDATE offer.applications a
         SET status = 'expired'
         WHERE a.status = 'selected'
           AND a.responded_at IS NULL
           AND a.decided_at < now() - make_interval(hours => $1)
           AND ($2::uuid IS NULL OR a.task_id = $2)
           AND ($3::uuid IS NULL OR a.collaborator_id = $3)
           AND ($4::uuid IS NULL OR a.task_id IN (
                 SELECT t.id FROM offer.tasks t
                 JOIN offer.offers o ON o.id = t.offer_id
                 WHERE o.delegator_id = $4))
         RETURNING a.task_id
       ),
       -- La place se libère : une tâche « Attribuée » revient « En sélection » (US-18).
       reopened AS (
         UPDATE offer.tasks t
         SET status = 'selecting'
         WHERE t.id IN (SELECT task_id FROM expired) AND t.status = 'assigned'
         RETURNING t.id
       )
       SELECT (SELECT count(*) FROM expired)::int AS expired`,
      [
        this.hours,
        scope.taskId ?? null,
        scope.collaboratorId ?? null,
        scope.delegatorId ?? null,
      ],
    );
    return rows[0].expired;
  }
}
