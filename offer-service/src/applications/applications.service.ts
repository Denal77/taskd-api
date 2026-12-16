import { Inject, Injectable } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { IdentityClient } from '../auth/identity.client.js';
import { PG_POOL } from '../database/database.module.js';
import { isUniqueViolation, withTransaction } from '../database/transaction.js';
import { SelectionExpiryService } from '../selections/selection-expiry.service.js';
import type { TaskStatus } from '../tasks/task.types.js';
import {
  AlreadyAppliedError,
  ApplicationNotFoundError,
  ApplicationNotWithdrawableError,
  CannotApplyOwnTaskError,
  OpenTaskNotFoundError,
  ProfileIncompleteError,
  QuizRequiredError,
  SelectionExpiredError,
  TaskNotOpenError,
} from './application.errors.js';
import {
  OPEN_TASK_STATUSES,
  type Application,
  type ApplicationView,
} from './application.types.js';
import { ApplicationsRepository } from './applications.repository.js';
import {
  ApplicationNotSelectedError,
  SelectionAlreadyAnsweredError,
} from './candidate.errors.js';
import { CandidatesRepository } from './candidates.repository.js';

// Clé primaire (collaborateur, tâche) de la migration 003 : une candidature par tâche.
const APPLICATION_PK = 'pk_applications';

// Les règles côté collaborateur : postuler (US-22) et répondre à une sélection (US-18).
// [À VÉRIFIER] Les notifications attendent le service de communication.
@Injectable()
export class ApplicationsService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    private readonly applications: ApplicationsRepository,
    private readonly candidates: CandidatesRepository,
    private readonly expiry: SelectionExpiryService,
    private readonly identity: IdentityClient,
  ) {}

  // Postuler à une tâche.
  async apply(
    user: AuthenticatedUser,
    taskId: string,
    motivationMessage: string | null,
  ): Promise<ApplicationView> {
    // 1. Profil complété (calculé par identity-service, décision 2B).
    if (!user.profileCompleted) throw new ProfileIncompleteError();

    let created: Application;
    try {
      created = await withTransaction(this.pool, async (client) => {
        // Une sélection expirée libère une place : la tâche peut redevenir ouverte (US-18).
        await this.expiry.expire({ taskId }, client);
        const task = await this.applications.lockTask(client, taskId);
        // 2. Inexistante, en brouillon ou annulée : introuvable (US-21).
        if (!task || task.status === 'draft' || task.status === 'cancelled') {
          throw new OpenTaskNotFoundError();
        }
        // 3. Pas sur sa propre tâche.
        if (task.delegatorId === user.id) throw new CannotApplyOwnTaskError();
        // 4. Encore ouverte, et deadline pas dépassée.
        const isOpen = (OPEN_TASK_STATUSES as readonly string[]).includes(
          task.status,
        );
        if (!isOpen || task.deadline.getTime() <= Date.now()) {
          throw new TaskNotOpenError();
        }
        // 5. Avec quiz : la candidature passera par le quiz (lot 2).
        if (task.hasQuiz) throw new QuizRequiredError();
        // 6. Enregistrement ; la clé primaire refuse un second essai.
        await this.applications.insert(
          client,
          user.id,
          taskId,
          motivationMessage,
        );
        return this.reload(client, user.id, taskId);
      });
    } catch (error) {
      if (isUniqueViolation(error, APPLICATION_PK))
        throw new AlreadyAppliedError();
      throw error;
    }
    return (await this.withDelegators([created]))[0]!;
  }

  // « Mes candidatures », avec le nom du délégueur.
  async list(collaboratorId: string): Promise<ApplicationView[]> {
    await this.expiry.expire({ collaboratorId });
    return this.withDelegators(
      await this.applications.listForCollaborator(collaboratorId),
    );
  }

  // Retirer sa candidature tant qu'elle n'a pas été retenue (US-22).
  async withdraw(
    collaboratorId: string,
    taskId: string,
  ): Promise<ApplicationView> {
    const withdrawn = await this.applications.withdraw(collaboratorId, taskId);
    const application = await this.applications.find(
      this.pool,
      collaboratorId,
      taskId,
    );
    if (!application) throw new ApplicationNotFoundError();
    if (!withdrawn) throw new ApplicationNotWithdrawableError();
    return (await this.withDelegators([application]))[0]!;
  }

  // US-18 « Accepter » : le collaborateur s'engage ; le montant est figé (US-29).
  async acceptSelection(
    collaboratorId: string,
    taskId: string,
  ): Promise<ApplicationView> {
    // Expiration validée AVANT la transaction : si la réponse est refusée (SELECTION_EXPIRED),
    // l'annulation de la transaction ne doit pas annuler aussi l'expiration.
    await this.expiry.expire({ taskId });
    const application = await withTransaction(this.pool, async (client) => {
      await this.lockPendingSelection(client, collaboratorId, taskId);
      await this.applications.confirmSelection(client, collaboratorId, taskId);
      return this.reload(client, collaboratorId, taskId);
    });
    return (await this.withDelegators([application]))[0]!;
  }

  // US-18 « Annuler » : le collaborateur décline ; la place se libère.
  async declineSelection(
    collaboratorId: string,
    taskId: string,
  ): Promise<ApplicationView> {
    // Expiration validée AVANT la transaction : si la réponse est refusée (SELECTION_EXPIRED),
    // l'annulation de la transaction ne doit pas annuler aussi l'expiration.
    await this.expiry.expire({ taskId });
    const application = await withTransaction(this.pool, async (client) => {
      const taskStatus = await this.lockPendingSelection(
        client,
        collaboratorId,
        taskId,
      );
      await this.applications.declineSelection(client, collaboratorId, taskId);
      // La tâche revient « En sélection » (US-18).
      if (taskStatus === 'assigned') {
        await this.candidates.setTaskStatus(client, taskId, 'selecting');
      }
      return this.reload(client, collaboratorId, taskId);
    });
    return (await this.withDelegators([application]))[0]!;
  }

  // ---------- Outils internes ----------

  // Verrouille la tâche PUIS la candidature (même ordre que côté délégueur : pas d'interblocage),
  // applique l'expiration, et vérifie qu'une réponse est encore possible. Renvoie le statut de la tâche.
  private async lockPendingSelection(
    client: PoolClient,
    collaboratorId: string,
    taskId: string,
  ): Promise<TaskStatus> {
    if (!(await this.candidates.findTask(client, taskId, true))) {
      throw new ApplicationNotFoundError();
    }
    await this.expiry.expire({ taskId }, client);
    const task = await this.candidates.findTask(client, taskId, true);
    const application = await this.candidates.findApplication(
      client,
      taskId,
      collaboratorId,
      true,
    );
    // Seul le collaborateur concerné : sans candidature sur cette tâche, rien à répondre.
    if (!task || !application) throw new ApplicationNotFoundError();
    if (application.status === 'expired') throw new SelectionExpiredError();
    if (application.status !== 'selected')
      throw new ApplicationNotSelectedError();
    if (application.respondedAt) throw new SelectionAlreadyAnsweredError();
    return task.status;
  }

  private async reload(
    client: PoolClient,
    collaboratorId: string,
    taskId: string,
  ): Promise<Application> {
    const application = await this.applications.find(
      client,
      collaboratorId,
      taskId,
    );
    if (!application) throw new ApplicationNotFoundError();
    return application;
  }

  // Ajoute le nom des délégueurs, en UN seul appel à identity-service.
  private async withDelegators(
    applications: Application[],
  ): Promise<ApplicationView[]> {
    const ids = [...new Set(applications.map((a) => a.task.delegatorId))];
    const summaries = await this.identity.getUserSummaries(ids);
    const byId = new Map(summaries.map((s) => [s.userId, s]));
    return applications.map((application) => {
      const summary = byId.get(application.task.delegatorId);
      return {
        application,
        delegator: summary
          ? { firstName: summary.firstName, lastName: summary.lastName }
          : null,
      };
    });
  }
}
