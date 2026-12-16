import { Inject, Injectable } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';
import { PG_POOL } from '../database/database.module.js';
import type { TaskStatus } from '../tasks/task.types.js';
import type { Application, ApplicationStatus } from './application.types.js';

type Queryable = Pick<Pool | PoolClient, 'query'>;

interface ApplicationRow {
  task_id: string;
  collaborator_id: string;
  motivation_message: string | null;
  status: ApplicationStatus;
  applied_at: Date;
  withdrawn_at: Date | null;
  decided_at: Date | null;
  // bigint arrive en texte avec pg.
  agreed_amount: string | null;
  responded_at: Date | null;
  delegator_id: string;
  task_name: string;
  task_deadline: Date;
  offer_id: string;
  offer_name: string;
}

// Une candidature + le nom et la deadline de la tâche + le nom de l'offre.
const SELECT_APPLICATIONS = `
  SELECT a.task_id, a.collaborator_id, a.motivation_message, a.status,
         a.applied_at, a.withdrawn_at, a.decided_at, a.agreed_amount, a.responded_at,
         t.name AS task_name, t.deadline AS task_deadline,
         o.id AS offer_id, o.name AS offer_name, o.delegator_id
  FROM offer.applications a
  JOIN offer.tasks t ON t.id = a.task_id
  JOIN offer.offers o ON o.id = t.offer_id
  WHERE a.collaborator_id = $1
`;

// Ce qu'il faut savoir d'une tâche pour décider si l'on peut y postuler.
export interface TaskForApplication {
  status: TaskStatus;
  deadline: Date;
  delegatorId: string;
  hasQuiz: boolean;
}

// Seul endroit qui parle SQL à offer.applications.
@Injectable()
export class ApplicationsRepository {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  // Lit la tâche et la verrouille en lecture partagée (FOR SHARE) :
  // personne ne peut changer son statut (annulation...) pendant qu'on postule.
  async lockTask(
    client: PoolClient,
    taskId: string,
  ): Promise<TaskForApplication | null> {
    const { rows } = await client.query<{
      status: TaskStatus;
      deadline: Date;
      delegator_id: string;
      has_quiz: boolean;
    }>(
      `SELECT t.status, t.deadline, o.delegator_id,
              EXISTS (SELECT 1 FROM offer.quizzes q WHERE q.task_id = t.id) AS has_quiz
       FROM offer.tasks t
       JOIN offer.offers o ON o.id = t.offer_id
       WHERE t.id = $1
       FOR SHARE OF t`,
      [taskId],
    );
    const row = rows[0];
    return row
      ? {
          status: row.status,
          deadline: row.deadline,
          delegatorId: row.delegator_id,
          hasQuiz: row.has_quiz,
        }
      : null;
  }

  // Enregistre la candidature (statut « sent » par défaut dans la migration).
  async insert(
    client: PoolClient,
    collaboratorId: string,
    taskId: string,
    motivationMessage: string | null,
  ): Promise<void> {
    await client.query(
      `INSERT INTO offer.applications (collaborator_id, task_id, motivation_message)
       VALUES ($1, $2, $3)`,
      [collaboratorId, taskId, motivationMessage],
    );
  }

  // Une candidature de ce collaborateur, ou null.
  async find(
    q: Queryable,
    collaboratorId: string,
    taskId: string,
  ): Promise<Application | null> {
    const { rows } = await q.query<ApplicationRow>(
      `${SELECT_APPLICATIONS} AND a.task_id = $2`,
      [collaboratorId, taskId],
    );
    return rows[0] ? toApplication(rows[0]) : null;
  }

  // « Mes candidatures », de la plus récente à la plus ancienne.
  async listForCollaborator(collaboratorId: string): Promise<Application[]> {
    const { rows } = await this.pool.query<ApplicationRow>(
      `${SELECT_APPLICATIONS} ORDER BY a.applied_at DESC, a.task_id`,
      [collaboratorId],
    );
    return rows.map(toApplication);
  }

  // Retire la candidature SI elle est encore « envoyée ». Renvoie false sinon.
  // La condition est dans le WHERE : pas de course possible avec une décision du délégueur.
  async withdraw(collaboratorId: string, taskId: string): Promise<boolean> {
    const { rowCount } = await this.pool.query(
      `UPDATE offer.applications
       SET status = 'withdrawn', withdrawn_at = now()
       WHERE collaborator_id = $1 AND task_id = $2 AND status = 'sent'`,
      [collaboratorId, taskId],
    );
    return rowCount === 1;
  }
  // US-18 « Accepter » : le collaborateur confirme ; le montant est figé (US-29).
  async confirmSelection(
    client: PoolClient,
    collaboratorId: string,
    taskId: string,
  ): Promise<void> {
    await client.query(
      `UPDATE offer.applications SET responded_at = now()
       WHERE collaborator_id = $1 AND task_id = $2`,
      [collaboratorId, taskId],
    );
  }

  // US-18 « Annuler » : le collaborateur décline ; la candidature passe à « déclinée ».
  async declineSelection(
    client: PoolClient,
    collaboratorId: string,
    taskId: string,
  ): Promise<void> {
    await client.query(
      `UPDATE offer.applications SET status = 'declined', responded_at = now()
       WHERE collaborator_id = $1 AND task_id = $2`,
      [collaboratorId, taskId],
    );
  }
}

function toApplication(row: ApplicationRow): Application {
  return {
    taskId: row.task_id,
    collaboratorId: row.collaborator_id,
    motivationMessage: row.motivation_message,
    status: row.status,
    appliedAt: row.applied_at,
    withdrawnAt: row.withdrawn_at,
    decidedAt: row.decided_at,
    agreedAmount: row.agreed_amount === null ? null : Number(row.agreed_amount),
    respondedAt: row.responded_at,
    task: {
      name: row.task_name,
      deadline: row.task_deadline,
      offerId: row.offer_id,
      offerName: row.offer_name,
      delegatorId: row.delegator_id,
    },
  };
}
