import { Inject, Injectable } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';
import { RequestValidationError } from '../common/request-validation.error.js';
import { PG_POOL } from '../database/database.module.js';
import { isUniqueViolation, withTransaction } from '../database/transaction.js';
import { OfferNotFoundError } from '../offers/offer.errors.js';
import { FileStorage } from '../storage/file-storage.js';
import { SelectionExpiryService } from '../selections/selection-expiry.service.js';
import type {
  CreateTaskDto,
  UpdateTaskDto,
  ValidateStep1Dto,
} from './dto/task-input.dto.js';
import {
  OfferTaskLimitError,
  TaskDeadlinePassedError,
  TaskNameTakenError,
  TaskNotDraftError,
  TaskNotFoundError,
} from './task.errors.js';
import {
  MAX_TASKS_PER_OFFER,
  TASKS_BUDGET_EXCEEDS_OFFER,
  type Task,
  type TaskChanges,
  type TaskWithWarnings,
} from './task.types.js';
import { TasksRepository } from './tasks.repository.js';

// Nom de la contrainte d'unicité du nom dans la migration 003.
const TASK_NAME_CONSTRAINT = 'uq_tasks_offer_name';

// Les règles métier des tâches (US-11, US-13, règles 2, 3 et 9 du §6).
@Injectable()
export class TasksService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    private readonly tasks: TasksRepository,
    private readonly storage: FileStorage,
    private readonly expiry: SelectionExpiryService,
  ) {}

  // Étape 1 : vérifie sans écrire. Le format est déjà contrôlé par Zod, reste l'unicité du nom.
  async validateStep1(
    delegatorId: string,
    offerId: string,
    dto: ValidateStep1Dto,
  ): Promise<void> {
    if (!(await this.tasks.offerExists(delegatorId, offerId))) {
      throw new OfferNotFoundError();
    }
    if (await this.tasks.nameExists(this.pool, offerId, dto.name)) {
      throw new TaskNameTakenError();
    }
  }

  // Crée la tâche en brouillon (étapes 1 et 3 réunies, décision A).
  async create(
    delegatorId: string,
    offerId: string,
    dto: CreateTaskDto,
  ): Promise<TaskWithWarnings> {
    return this.mapNameConflict(() =>
      withTransaction(this.pool, async (client) => {
        const offer = await this.tasks.lockOwnedOffer(
          client,
          delegatorId,
          offerId,
        );
        if (!offer) throw new OfferNotFoundError();
        // US-10 : 10 tâches au plus.
        if (
          (await this.tasks.countTasks(client, offerId)) >= MAX_TASKS_PER_OFFER
        ) {
          throw new OfferTaskLimitError();
        }
        await this.assertSkillsExist(client, dto.skillIds);
        const taskId = await this.tasks.insert(client, offerId, {
          name: dto.name,
          description: dto.description,
          deadline: dto.deadline,
          requiredLevel: dto.requiredLevel,
          minBudget: dto.budget.min,
          maxBudget: dto.budget.max,
          placesCount: dto.placesCount,
          skillIds: dto.skillIds,
        });
        await this.tasks.replaceSkills(client, taskId, dto.skillIds);
        return this.withWarnings(
          client,
          delegatorId,
          offerId,
          taskId,
          offer.maxBudget,
        );
      }),
    );
  }

  // Les tâches d'une offre.
  async list(delegatorId: string, offerId: string): Promise<Task[]> {
    if (!(await this.tasks.offerExists(delegatorId, offerId))) {
      throw new OfferNotFoundError();
    }
    // Sélections sans réponse dans le délai : expirées avant de lire les statuts (US-18).
    await this.expiry.expire({ delegatorId });
    return this.tasks.list(delegatorId, offerId);
  }

  // Une tâche.
  async get(
    delegatorId: string,
    offerId: string,
    taskId: string,
  ): Promise<Task> {
    await this.expiry.expire({ delegatorId });
    const task = await this.tasks.find(this.pool, delegatorId, offerId, taskId);
    if (!task) throw new TaskNotFoundError();
    return task;
  }

  // Modifie une tâche en brouillon (décision 2A).
  async update(
    delegatorId: string,
    offerId: string,
    taskId: string,
    dto: UpdateTaskDto,
  ): Promise<TaskWithWarnings> {
    return this.mapNameConflict(() =>
      withTransaction(this.pool, async (client) => {
        const offer = await this.lockDraftTask(
          client,
          delegatorId,
          offerId,
          taskId,
        );
        if (dto.skillIds) await this.assertSkillsExist(client, dto.skillIds);
        const changes: TaskChanges = {
          name: dto.name,
          description: dto.description,
          deadline: dto.deadline,
          requiredLevel: dto.requiredLevel,
          minBudget: dto.budget?.min,
          maxBudget: dto.budget?.max,
          placesCount: dto.placesCount,
        };
        await this.tasks.update(client, taskId, changes);
        if (dto.skillIds)
          await this.tasks.replaceSkills(client, taskId, dto.skillIds);
        return this.withWarnings(
          client,
          delegatorId,
          offerId,
          taskId,
          offer.maxBudget,
        );
      }),
    );
  }

  // Supprime une tâche en brouillon (décision 2A).
  async remove(
    delegatorId: string,
    offerId: string,
    taskId: string,
  ): Promise<void> {
    const paths = await withTransaction(this.pool, async (client) => {
      await this.lockDraftTask(client, delegatorId, offerId, taskId);
      return this.tasks.delete(client, taskId);
    });
    // US-12 : les pièces jointes quittent aussi le stockage, APRÈS la validation en base.
    await Promise.all(paths.map((path) => this.storage.remove(path)));
  }

  // Publie une tâche en brouillon (« Terminer » de l'assistant, règle 2).
  async publish(
    delegatorId: string,
    offerId: string,
    taskId: string,
  ): Promise<Task> {
    return withTransaction(this.pool, async (client) => {
      await this.lockDraftTask(client, delegatorId, offerId, taskId, (task) => {
        // Règle 2 : la deadline doit encore être dans le futur au moment de publier.
        if (task.deadline.getTime() <= Date.now())
          throw new TaskDeadlinePassedError();
        // Règle 2 : au moins une compétence (toujours vrai via l'API, vérifié par prudence).
        if (task.skillCount === 0) {
          throw new RequestValidationError([
            { message: 'SKILLS_REQUIRED', path: ['skillIds'] },
          ]);
        }
      });
      await this.tasks.publish(client, taskId);
      const task = await this.tasks.find(client, delegatorId, offerId, taskId);
      if (!task) throw new TaskNotFoundError();
      return task;
    });
  }

  // ---------- Outils internes ----------

  // Verrouille l'offre puis la tâche, et refuse si la tâche n'est pas en brouillon.
  // Public : les pièces jointes (5c) appliquent la même règle (décision 2A).
  async lockDraftTask(
    client: PoolClient,
    delegatorId: string,
    offerId: string,
    taskId: string,
    extraCheck?: (task: { deadline: Date; skillCount: number }) => void,
  ): Promise<{ maxBudget: number }> {
    // Toujours l'offre d'abord, puis la tâche : le même ordre partout évite les interblocages.
    const offer = await this.tasks.lockOwnedOffer(client, delegatorId, offerId);
    if (!offer) throw new TaskNotFoundError();
    const task = await this.tasks.lockTask(client, offerId, taskId);
    if (!task) throw new TaskNotFoundError();
    if (task.status !== 'draft') throw new TaskNotDraftError();
    extraCheck?.(task);
    return offer;
  }

  // Refuse un identifiant de compétence absent du référentiel (400 sur le champ skillIds).
  private async assertSkillsExist(
    client: PoolClient,
    skillIds: string[],
  ): Promise<void> {
    if (
      (await this.tasks.countExistingSkills(client, skillIds)) !==
      skillIds.length
    ) {
      throw new RequestValidationError([
        { message: 'SKILL_NOT_FOUND', path: ['skillIds'] },
      ]);
    }
  }

  // Relit la tâche et ajoute l'avertissement de la règle 3 si besoin.
  private async withWarnings(
    client: PoolClient,
    delegatorId: string,
    offerId: string,
    taskId: string,
    offerMaxBudget: number,
  ): Promise<TaskWithWarnings> {
    const task = await this.tasks.find(client, delegatorId, offerId, taskId);
    if (!task) throw new TaskNotFoundError();
    const warnings: string[] = [];
    // US-13 : avertir sans bloquer si les tâches dépassent le budget de l'offre.
    if ((await this.tasks.sumMaxBudgets(client, offerId)) > offerMaxBudget) {
      warnings.push(TASKS_BUDGET_EXCEEDS_OFFER);
    }
    return { task, warnings };
  }

  // Traduit la violation de la contrainte d'unicité du nom en 409 TASK_NAME_TAKEN.
  private async mapNameConflict<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (isUniqueViolation(error, TASK_NAME_CONSTRAINT))
        throw new TaskNameTakenError();
      throw error;
    }
  }
}
