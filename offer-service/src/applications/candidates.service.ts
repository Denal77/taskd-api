import { Inject, Injectable } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';
import { IdentityClient, type UserSummary } from '../auth/identity.client.js';
import { RequestValidationError } from '../common/request-validation.error.js';
import { PG_POOL } from '../database/database.module.js';
import { withTransaction } from '../database/transaction.js';
import { SelectionExpiryService } from '../selections/selection-expiry.service.js';
import { TaskDeadlinePassedError } from '../tasks/task.errors.js';
import type { TaskStatus } from '../tasks/task.types.js';
import {
  ApplicationNotFoundError,
  OpenTaskNotFoundError,
  TaskNotOpenError,
} from './application.errors.js';
import {
  ApplicationNotPendingError,
  ApplicationNotSelectedError,
  NotOfferOwnerError,
  SelectionAlreadyAnsweredError,
  TaskFullError,
} from './candidate.errors.js';
import {
  CandidatesRepository,
  type CandidateApplication,
  type TaskForDecision,
} from './candidates.repository.js';

// Une candidature + le résumé du candidat (null si identity-service ne le connaît pas).
export interface Candidate {
  application: CandidateApplication;
  candidate: UserSummary | null;
}

// Résultat d'une décision : la candidature et le nouveau statut de la tâche.
export interface DecisionResult extends Candidate {
  taskStatus: TaskStatus;
}

// Règles du délégueur sur les candidatures (US-16, US-17, US-29).
// [À VÉRIFIER] Notification du candidat (in-app et email) : attend le service de communication.
@Injectable()
export class CandidatesService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    private readonly candidates: CandidatesRepository,
    private readonly identity: IdentityClient,
    private readonly expiry: SelectionExpiryService,
  ) {}

  // US-16 : les candidats d'une tâche, avec leur carte.
  async list(
    delegatorId: string,
    taskId: string,
    includeRejected: boolean,
  ): Promise<Candidate[]> {
    this.assertOwner(
      await this.candidates.findTask(this.pool, taskId, false),
      delegatorId,
    );
    // Les sélections sans réponse dans le délai deviennent « expirées » (US-18, décision A).
    await this.expiry.expire({ taskId });
    const applications = await this.candidates.list(taskId, includeRejected);
    // UN seul appel à identity-service pour toute la liste.
    const summaries = await this.identity.getUserSummaries(
      applications.map((application) => application.collaboratorId),
    );
    const byId = new Map(summaries.map((summary) => [summary.userId, summary]));
    return applications.map((application) => ({
      application,
      candidate: byId.get(application.collaboratorId) ?? null,
    }));
  }

  // US-17 et US-29 : « Accepter » avec le montant convenu.
  async accept(
    delegatorId: string,
    taskId: string,
    collaboratorId: string,
    agreedAmount: number,
  ): Promise<DecisionResult> {
    const result = await withTransaction(this.pool, async (client) => {
      // Verrou sur la tâche : les acceptations de cette tâche passent une par une.
      const task = this.assertOwner(
        await this.lockFreshTask(client, taskId),
        delegatorId,
      );
      // Tâche pleine : « Accepter » désactivé (US-17).
      if (task.status === 'assigned') throw new TaskFullError();
      if (task.status !== 'published' && task.status !== 'selecting') {
        throw new TaskNotOpenError();
      }
      if (task.deadline.getTime() <= Date.now())
        throw new TaskDeadlinePassedError();

      const application = await this.pendingApplication(
        client,
        taskId,
        collaboratorId,
      );
      if (application.status !== 'sent') throw new ApplicationNotPendingError();

      // US-29 : un entier entre le budget min et le budget max de la tâche, bornes incluses.
      if (agreedAmount < task.minBudget || agreedAmount > task.maxBudget) {
        throw new RequestValidationError([
          { message: 'AGREED_AMOUNT_OUT_OF_RANGE', path: ['agreedAmount'] },
        ]);
      }

      // Contrôle des places, DANS la transaction verrouillée.
      const selected = await this.candidates.countSelected(client, taskId);
      if (selected >= task.placesCount) throw new TaskFullError();

      await this.candidates.select(
        client,
        taskId,
        collaboratorId,
        agreedAmount,
      );
      // Dernière place prise : « Attribuée » ; sinon « En sélection ».
      const taskStatus: TaskStatus =
        selected + 1 >= task.placesCount ? 'assigned' : 'selecting';
      await this.candidates.setTaskStatus(client, taskId, taskStatus);
      return {
        taskStatus,
        application: await this.reload(client, taskId, collaboratorId),
      };
    });
    return this.withSummary(result.application, result.taskStatus);
  }

  // US-17 : « Refuser », avec un motif facultatif.
  async reject(
    delegatorId: string,
    taskId: string,
    collaboratorId: string,
    reason: string | null,
  ): Promise<DecisionResult> {
    const result = await withTransaction(this.pool, async (client) => {
      const task = this.assertOwner(
        await this.lockFreshTask(client, taskId),
        delegatorId,
      );
      const application = await this.pendingApplication(
        client,
        taskId,
        collaboratorId,
      );
      // Une candidature retenue s'annule avec « annuler la sélection », pas avec « Refuser ».
      if (application.status !== 'sent') throw new ApplicationNotPendingError();
      await this.candidates.reject(client, taskId, collaboratorId, reason);
      return {
        taskStatus: task.status,
        application: await this.reload(client, taskId, collaboratorId),
      };
    });
    return this.withSummary(result.application, result.taskStatus);
  }

  // US-29 : annuler une sélection tant que le collaborateur n'a pas répondu (pour corriger le montant).
  async cancelSelection(
    delegatorId: string,
    taskId: string,
    collaboratorId: string,
  ): Promise<DecisionResult> {
    const result = await withTransaction(this.pool, async (client) => {
      const task = this.assertOwner(
        await this.lockFreshTask(client, taskId),
        delegatorId,
      );
      const application = await this.pendingApplication(
        client,
        taskId,
        collaboratorId,
      );
      if (application.status !== 'selected')
        throw new ApplicationNotSelectedError();
      if (application.respondedAt) throw new SelectionAlreadyAnsweredError();
      await this.candidates.cancelSelection(client, taskId, collaboratorId);
      // Une place se libère : la tâche revient « En sélection ».
      const taskStatus: TaskStatus =
        task.status === 'assigned' ? 'selecting' : task.status;
      await this.candidates.setTaskStatus(client, taskId, taskStatus);
      return {
        taskStatus,
        application: await this.reload(client, taskId, collaboratorId),
      };
    });
    return this.withSummary(result.application, result.taskStatus);
  }

  // ---------- Outils internes ----------

  // Verrouille la tâche, applique l'expiration des sélections (US-18), puis relit la tâche.
  // Ordre fixe : tâche d'abord, candidatures ensuite (comme côté collaborateur).
  private async lockFreshTask(
    client: PoolClient,
    taskId: string,
  ): Promise<TaskForDecision | null> {
    if (!(await this.candidates.findTask(client, taskId, true))) return null;
    await this.expiry.expire({ taskId }, client);
    return this.candidates.findTask(client, taskId, true);
  }

  // 404 si la tâche n'existe pas ; 403 si elle n'est pas à ce délégueur (décision 3A).
  private assertOwner(
    task: TaskForDecision | null,
    delegatorId: string,
  ): TaskForDecision {
    if (!task) throw new OpenTaskNotFoundError();
    if (task.delegatorId !== delegatorId) throw new NotOfferOwnerError();
    return task;
  }

  // La candidature, verrouillée ; un retrait compte comme « déjà décidée ».
  private async pendingApplication(
    client: PoolClient,
    taskId: string,
    collaboratorId: string,
  ): Promise<CandidateApplication> {
    const application = await this.candidates.findApplication(
      client,
      taskId,
      collaboratorId,
      true,
    );
    if (!application) throw new ApplicationNotFoundError();
    return application;
  }

  private async reload(
    client: PoolClient,
    taskId: string,
    collaboratorId: string,
  ): Promise<CandidateApplication> {
    const application = await this.candidates.findApplication(
      client,
      taskId,
      collaboratorId,
      false,
    );
    if (!application) throw new ApplicationNotFoundError();
    return application;
  }

  // Ajoute la carte du candidat APRÈS la transaction (on n'appelle jamais le réseau verrou tenu).
  private async withSummary(
    application: CandidateApplication,
    taskStatus: TaskStatus,
  ): Promise<DecisionResult> {
    const [candidate] = await this.identity.getUserSummaries([
      application.collaboratorId,
    ]);
    return { application, candidate: candidate ?? null, taskStatus };
  }
}
