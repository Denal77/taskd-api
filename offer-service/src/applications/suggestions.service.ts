import { Inject, Injectable } from '@nestjs/common';
import type { Pool } from 'pg';
import {
  IdentityClient,
  type SuggestedCollaborator,
} from '../auth/identity.client.js';
import { PG_POOL } from '../database/database.module.js';
import {
  OpenTaskNotFoundError,
  TaskNotOpenError,
} from './application.errors.js';
import { OPEN_TASK_STATUSES } from './application.types.js';
import { NotOfferOwnerError } from './candidate.errors.js';
import { CandidatesRepository } from './candidates.repository.js';

// US-46 : 10 suggestions au plus. [À VÉRIFIER] Le cahier ne fixe pas ce nombre.
export const SUGGESTIONS_LIMIT = 10;

// « Depuis une tâche publiée, la plateforme suggère les collaborateurs dont les compétences
// recoupent au moins une compétence de la tâche » (US-46).
@Injectable()
export class SuggestionsService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    private readonly candidates: CandidatesRepository,
    private readonly identity: IdentityClient,
  ) {}

  async forTask(
    delegatorId: string,
    taskId: string,
  ): Promise<SuggestedCollaborator[]> {
    const task = await this.candidates.findTask(this.pool, taskId, false);
    if (!task) throw new OpenTaskNotFoundError();
    // Même règle que la liste des candidats : 403 pour un autre délégueur (décision 3A, tâche 7).
    if (task.delegatorId !== delegatorId) throw new NotOfferOwnerError();
    if (!(OPEN_TASK_STATUSES as readonly string[]).includes(task.status)) {
      throw new TaskNotOpenError();
    }
    // Les compétences de la tâche, et les personnes à écarter : le délégueur et les candidats déjà là.
    const { rows } = await this.pool.query<{
      skill_ids: string[];
      applicant_ids: string[];
    }>(
      `SELECT
         ARRAY(SELECT skill_id::text FROM offer.task_skills WHERE task_id = $1) AS skill_ids,
         ARRAY(SELECT collaborator_id::text FROM offer.applications WHERE task_id = $1) AS applicant_ids`,
      [taskId],
    );
    const { skill_ids: skillIds, applicant_ids: applicantIds } = rows[0]!;
    // Un seul appel à identity-service (qui possède les CV et leurs compétences).
    return this.identity.getSuggestions(
      skillIds,
      [delegatorId, ...applicantIds],
      SUGGESTIONS_LIMIT,
    );
  }
}
