import { Inject, Injectable } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';
import { PG_POOL } from '../database/database.module.js';
import type { TaskStatus } from '../tasks/task.types.js';
import type { ApplicationStatus } from './application.types.js';

type Queryable = Pick<Pool | PoolClient, 'query'>;

// Une candidature vue par le délégueur (les données d'identité viennent d'identity-service).
export interface CandidateApplication {
  collaboratorId: string;
  status: ApplicationStatus;
  motivationMessage: string | null;
  appliedAt: Date;
  decidedAt: Date | null;
  agreedAmount: number | null;
  rejectionReason: string | null;
  respondedAt: Date | null;
}

// Ce qu'il faut savoir de la tâche pour décider.
export interface TaskForDecision {
  delegatorId: string;
  status: TaskStatus;
  deadline: Date;
  minBudget: number;
  maxBudget: number;
  placesCount: number;
}

interface ApplicationRow {
  collaborator_id: string;
  status: ApplicationStatus;
  motivation_message: string | null;
  applied_at: Date;
  decided_at: Date | null;
  // bigint arrive en texte avec pg.
  agreed_amount: string | null;
  rejection_reason: string | null;
  responded_at: Date | null;
}

const COLUMNS = `collaborator_id, status, motivation_message, applied_at, decided_at,
  agreed_amount, rejection_reason, responded_at`;

// Côté délégueur : lire et décider des candidatures (US-16, US-17, US-29).
@Injectable()
export class CandidatesRepository {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  // La tâche et son propriétaire. Avec un client en transaction, elle est verrouillée (FOR UPDATE) :
  // deux « Accepter » simultanés sur la même tâche passent l'un APRÈS l'autre (US-17).
  async findTask(
    q: Queryable,
    taskId: string,
    lock: boolean,
  ): Promise<TaskForDecision | null> {
    const { rows } = await q.query<{
      delegator_id: string;
      status: TaskStatus;
      deadline: Date;
      min_budget: string;
      max_budget: string;
      places_count: number;
    }>(
      `SELECT o.delegator_id, t.status, t.deadline, t.min_budget, t.max_budget, t.places_count
       FROM offer.tasks t
       JOIN offer.offers o ON o.id = t.offer_id
       WHERE t.id = $1
       ${lock ? 'FOR UPDATE OF t' : ''}`,
      [taskId],
    );
    const row = rows[0];
    return row
      ? {
          delegatorId: row.delegator_id,
          status: row.status,
          deadline: row.deadline,
          minBudget: Number(row.min_budget),
          maxBudget: Number(row.max_budget),
          placesCount: row.places_count,
        }
      : null;
  }

  // Les candidatures d'une tâche : sans les retraits, et sans les refus sauf demande (US-16).
  // [À VÉRIFIER] Tri par score de quiz : pas encore de quiz (lot 2), donc par date de candidature.
  async list(
    taskId: string,
    includeRejected: boolean,
  ): Promise<CandidateApplication[]> {
    const { rows } = await this.pool.query<ApplicationRow>(
      `SELECT ${COLUMNS}
       FROM offer.applications
       WHERE task_id = $1
         AND status <> 'withdrawn'
         AND ($2::boolean OR status <> 'rejected')
       ORDER BY applied_at, collaborator_id`,
      [taskId, includeRejected],
    );
    return rows.map(toApplication);
  }

  // Une candidature, verrouillée si on est en transaction.
  async findApplication(
    q: Queryable,
    taskId: string,
    collaboratorId: string,
    lock: boolean,
  ): Promise<CandidateApplication | null> {
    const { rows } = await q.query<ApplicationRow>(
      `SELECT ${COLUMNS} FROM offer.applications
       WHERE task_id = $1 AND collaborator_id = $2
       ${lock ? 'FOR UPDATE' : ''}`,
      [taskId, collaboratorId],
    );
    return rows[0] ? toApplication(rows[0]) : null;
  }

  // Nombre de candidats retenus (places occupées).
  async countSelected(client: PoolClient, taskId: string): Promise<number> {
    const { rows } = await client.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM offer.applications
       WHERE task_id = $1 AND status = 'selected'`,
      [taskId],
    );
    return rows[0].n;
  }

  // « Accepter » : retenue, avec le montant convenu (US-17, US-29).
  async select(
    client: PoolClient,
    taskId: string,
    collaboratorId: string,
    agreedAmount: number,
  ): Promise<void> {
    await client.query(
      `UPDATE offer.applications
       SET status = 'selected', decided_at = now(), agreed_amount = $3
       WHERE task_id = $1 AND collaborator_id = $2`,
      [taskId, collaboratorId, agreedAmount],
    );
  }

  // « Refuser » : refusée, avec un motif facultatif (US-17).
  async reject(
    client: PoolClient,
    taskId: string,
    collaboratorId: string,
    reason: string | null,
  ): Promise<void> {
    await client.query(
      `UPDATE offer.applications
       SET status = 'rejected', decided_at = now(), rejection_reason = $3
       WHERE task_id = $1 AND collaborator_id = $2`,
      [taskId, collaboratorId, reason],
    );
  }

  // Annuler une sélection : la candidature redevient « envoyée », sans montant (US-29).
  async cancelSelection(
    client: PoolClient,
    taskId: string,
    collaboratorId: string,
  ): Promise<void> {
    await client.query(
      `UPDATE offer.applications
       SET status = 'sent', decided_at = NULL, agreed_amount = NULL
       WHERE task_id = $1 AND collaborator_id = $2`,
      [taskId, collaboratorId],
    );
  }

  async setTaskStatus(
    client: PoolClient,
    taskId: string,
    status: TaskStatus,
  ): Promise<void> {
    await client.query('UPDATE offer.tasks SET status = $2 WHERE id = $1', [
      taskId,
      status,
    ]);
  }
}

function toApplication(row: ApplicationRow): CandidateApplication {
  return {
    collaboratorId: row.collaborator_id,
    status: row.status,
    motivationMessage: row.motivation_message,
    appliedAt: row.applied_at,
    decidedAt: row.decided_at,
    agreedAmount: row.agreed_amount === null ? null : Number(row.agreed_amount),
    rejectionReason: row.rejection_reason,
    respondedAt: row.responded_at,
  };
}
