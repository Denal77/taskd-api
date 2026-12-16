import { Inject, Injectable } from '@nestjs/common';
import type { Pool } from 'pg';
import type { ApplicationStatus } from '../applications/application.types.js';
import { PG_POOL } from '../database/database.module.js';
import type {
  RequiredLevel,
  TaskSkill,
  TaskStatus,
} from '../tasks/task.types.js';

// Recherche sans accents (même règle que « Mes offres », US-15). [À VÉRIFIER] extension unaccent.
const ACCENTS = 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿ';
const PLAIN = 'aaaaaaceeeeiiiinooooouuuuyy';

// Longueur de la « description tronquée » d'une carte (US-20). [À VÉRIFIER]
const EXCERPT_LENGTH = 200;

// Une tâche telle qu'un collaborateur la voit (carte US-20 et détail US-21).
export interface PublicTask {
  id: string;
  name: string;
  description: string;
  deadline: Date;
  status: TaskStatus;
  requiredLevel: RequiredLevel;
  currency: string;
  minBudget: number;
  maxBudget: number;
  placesCount: number;
  placesLeft: number;
  skills: TaskSkill[];
  offerId: string;
  offerName: string;
  delegatorId: string;
  // Statut de MA candidature, ou null (« Candidature envoyée », US-20).
  myApplicationStatus: ApplicationStatus | null;
  createdAt: Date;
}

interface PublicTaskRow {
  id: string;
  name: string;
  description: string;
  deadline: Date;
  status: TaskStatus;
  required_level: RequiredLevel;
  currency: string;
  min_budget: string;
  max_budget: string;
  places_count: number;
  places_left: number;
  skills: TaskSkill[];
  offer_id: string;
  offer_name: string;
  delegator_id: string;
  my_status: ApplicationStatus | null;
  created_at: Date;
}

// Colonnes communes. $1 = le collaborateur connecté.
// places_left = places - candidats retenus (règle 9 : le compteur diminue à chaque attribution).
const SELECT_PUBLIC = (descriptionSql: string) => `
  SELECT t.id, t.name, ${descriptionSql} AS description, t.deadline, t.status,
         t.required_level, o.currency, t.min_budget, t.max_budget, t.places_count,
         (t.places_count - (SELECT count(*) FROM offer.applications a
                            WHERE a.task_id = t.id AND a.status = 'selected'))::int AS places_left,
         COALESCE((
           SELECT json_agg(json_build_object('id', s.id, 'name', s.name) ORDER BY s.name)
           FROM offer.task_skills ts JOIN offer.skills s ON s.id = ts.skill_id
           WHERE ts.task_id = t.id
         ), '[]'::json) AS skills,
         o.id AS offer_id, o.name AS offer_name, o.delegator_id,
         (SELECT a.status FROM offer.applications a
          WHERE a.task_id = t.id AND a.collaborator_id = $1) AS my_status,
         t.created_at
  FROM offer.tasks t
  JOIN offer.offers o ON o.id = t.offer_id
`;

export interface BrowseFilters {
  skillIds: string[];
  search?: string;
  limit: number;
  offset: number;
}

// Lecture publique des tâches pour les collaborateurs (US-20, US-21).
@Injectable()
export class BrowseRepository {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  // US-20 : seulement les tâches publiées (ou en sélection), non annulées, à la deadline future,
  // avec au moins une place libre, et pas celles du collaborateur lui-même (compte à double rôle).
  async listOpen(
    collaboratorId: string,
    filters: BrowseFilters,
  ): Promise<{ items: PublicTask[]; total: number }> {
    const params: unknown[] = [
      collaboratorId,
      filters.skillIds,
      filters.search ? filters.search.replace(/[\\%_]/g, '\\$&') : null,
    ];
    const pattern = `'%' || translate(lower($3), '${ACCENTS}', '${PLAIN}') || '%'`;
    const filtered = `
      SELECT * FROM (${SELECT_PUBLIC(`left(t.description, ${EXCERPT_LENGTH})`)}
        WHERE t.status IN ('published', 'selecting')
          AND t.deadline > now()
          AND o.delegator_id <> $1
          -- Filtres de compétence : au moins UNE des compétences choisies (US-20).
          AND (cardinality($2::uuid[]) = 0 OR EXISTS (
                SELECT 1 FROM offer.task_skills ts
                WHERE ts.task_id = t.id AND ts.skill_id = ANY($2::uuid[])))
          -- Mot-clé : titre, description et compétences, sans accents ni majuscules (US-20).
          AND ($3::text IS NULL OR translate(lower(concat_ws(' ', t.name, t.description,
                (SELECT string_agg(s.name, ' ') FROM offer.task_skills ts
                 JOIN offer.skills s ON s.id = ts.skill_id WHERE ts.task_id = t.id)
              )), '${ACCENTS}', '${PLAIN}') LIKE ${pattern} ESCAPE '\\')
      ) x
      WHERE x.places_left > 0`;
    const count = await this.pool.query<{ total: number }>(
      `SELECT count(*)::int AS total FROM (${filtered}) f`,
      params,
    );
    const { rows } = await this.pool.query<PublicTaskRow>(
      // US-20 : de la plus récente à la plus ancienne. [À VÉRIFIER] date de création de la tâche.
      `${filtered} ORDER BY x.created_at DESC, x.id DESC LIMIT $4 OFFSET $5`,
      [...params, filters.limit, filters.offset],
    );
    return { items: rows.map(toPublicTask), total: count.rows[0]!.total };
  }

  // US-21 : une tâche visible (ni brouillon, ni annulée), description complète.
  async findVisible(
    collaboratorId: string,
    taskId: string,
  ): Promise<PublicTask | null> {
    const { rows } = await this.pool.query<PublicTaskRow>(
      `${SELECT_PUBLIC('t.description')}
       WHERE t.id = $2 AND t.status NOT IN ('draft', 'cancelled')`,
      [collaboratorId, taskId],
    );
    return rows[0] ? toPublicTask(rows[0]) : null;
  }

  // US-21 : la tâche a-t-elle un quiz, et combien de questions ?
  async quizInfo(
    taskId: string,
  ): Promise<{ hasQuiz: boolean; questionCount: number }> {
    const { rows } = await this.pool.query<{
      has_quiz: boolean;
      question_count: number;
    }>(
      `SELECT EXISTS (SELECT 1 FROM offer.quizzes WHERE task_id = $1) AS has_quiz,
              (SELECT count(*)::int FROM offer.questions qu
               JOIN offer.quizzes q ON q.id = qu.quiz_id WHERE q.task_id = $1) AS question_count`,
      [taskId],
    );
    return {
      hasQuiz: rows[0]!.has_quiz,
      questionCount: rows[0]!.question_count,
    };
  }
}

function toPublicTask(row: PublicTaskRow): PublicTask {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    deadline: row.deadline,
    status: row.status,
    requiredLevel: row.required_level,
    currency: row.currency,
    minBudget: Number(row.min_budget),
    maxBudget: Number(row.max_budget),
    placesCount: row.places_count,
    placesLeft: Math.max(0, row.places_left),
    skills: row.skills,
    offerId: row.offer_id,
    offerName: row.offer_name,
    delegatorId: row.delegator_id,
    myApplicationStatus: row.my_status,
    createdAt: row.created_at,
  };
}
