import { Inject, Injectable } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';
import { PG_POOL } from '../database/database.module.js';
import {
  APP_TIME_ZONE,
  type NewTask,
  type Task,
  type TaskChanges,
  type TaskSkill,
  type TaskStatus,
  type RequiredLevel,
} from './task.types.js';

// Le pool OU une connexion en transaction : les deux savent faire .query().
type Queryable = Pick<Pool | PoolClient, 'query'>;

interface TaskRow {
  id: string;
  offer_id: string;
  name: string;
  description: string;
  deadline: Date;
  status: TaskStatus;
  required_level: RequiredLevel;
  currency: string;
  // bigint arrive en texte avec pg.
  min_budget: string;
  max_budget: string;
  places_count: number;
  skills: TaskSkill[];
  created_at: Date;
  updated_at: Date;
}

// Une tâche + la devise de son offre + ses compétences (en JSON, triées par nom).
// La jointure sur offers permet de vérifier le propriétaire dans la même requête.
const SELECT_TASKS = `
  SELECT t.id, t.offer_id, t.name, t.description, t.deadline, t.status,
         t.required_level, o.currency, t.min_budget, t.max_budget, t.places_count,
         t.created_at, t.updated_at,
         COALESCE((
           SELECT json_agg(json_build_object('id', s.id, 'name', s.name) ORDER BY s.name)
           FROM offer.task_skills ts
           JOIN offer.skills s ON s.id = ts.skill_id
           WHERE ts.task_id = t.id
         ), '[]'::json) AS skills
  FROM offer.tasks t
  JOIN offer.offers o ON o.id = t.offer_id
  WHERE o.delegator_id = $1 AND t.offer_id = $2
`;

// La deadline reçue (AAAA-MM-JJ) devient « ce jour-là à 23:59:59, heure de Porto-Novo ».
const DEADLINE_SQL = (param: string) =>
  `((${param})::date + time '23:59:59') AT TIME ZONE '${APP_TIME_ZONE}'`;

// Seul endroit qui parle SQL à offer.tasks et offer.task_skills.
@Injectable()
export class TasksRepository {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  // Verrouille l'offre de CE délégueur (FOR UPDATE) et renvoie son budget max, ou null.
  // Le verrou empêche deux créations simultanées de dépasser 10 tâches.
  async lockOwnedOffer(
    client: PoolClient,
    delegatorId: string,
    offerId: string,
  ): Promise<{ maxBudget: number } | null> {
    const { rows } = await client.query<{ max_budget: string }>(
      `SELECT max_budget FROM offer.offers
       WHERE delegator_id = $1 AND id = $2
       FOR UPDATE`,
      [delegatorId, offerId],
    );
    return rows[0] ? { maxBudget: Number(rows[0].max_budget) } : null;
  }

  // Vrai si l'offre appartient à ce délégueur (sans verrou).
  async offerExists(delegatorId: string, offerId: string): Promise<boolean> {
    const { rowCount } = await this.pool.query(
      'SELECT 1 FROM offer.offers WHERE delegator_id = $1 AND id = $2',
      [delegatorId, offerId],
    );
    return rowCount === 1;
  }

  // Nombre de tâches de l'offre.
  async countTasks(q: Queryable, offerId: string): Promise<number> {
    const { rows } = await q.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM offer.tasks WHERE offer_id = $1',
      [offerId],
    );
    return rows[0].n;
  }

  // Vrai si une autre tâche de l'offre porte déjà ce nom (même règle que uq_tasks_offer_name).
  async nameExists(
    q: Queryable,
    offerId: string,
    name: string,
    exceptTaskId: string | null = null,
  ): Promise<boolean> {
    const { rowCount } = await q.query(
      `SELECT 1 FROM offer.tasks
       WHERE offer_id = $1 AND name = $2 AND ($3::uuid IS NULL OR id <> $3)`,
      [offerId, name, exceptTaskId],
    );
    return rowCount !== 0;
  }

  // Combien de ces identifiants existent vraiment dans le référentiel.
  async countExistingSkills(q: Queryable, skillIds: string[]): Promise<number> {
    const { rows } = await q.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM offer.skills WHERE id = ANY($1::uuid[])',
      [skillIds],
    );
    return rows[0].n;
  }

  // Crée la tâche en brouillon et renvoie son id.
  async insert(
    client: PoolClient,
    offerId: string,
    task: NewTask,
  ): Promise<string> {
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO offer.tasks
         (name, description, deadline, status, min_budget, max_budget,
          required_level, places_count, offer_id)
       VALUES ($1, $2, ${DEADLINE_SQL('$3')}, 'draft', $4, $5, $6, $7, $8)
       RETURNING id`,
      [
        task.name,
        task.description,
        task.deadline,
        task.minBudget,
        task.maxBudget,
        task.requiredLevel,
        task.placesCount,
        offerId,
      ],
    );
    return rows[0].id;
  }

  // Remplace TOUTES les compétences de la tâche par la nouvelle liste.
  async replaceSkills(
    client: PoolClient,
    taskId: string,
    skillIds: string[],
  ): Promise<void> {
    await client.query('DELETE FROM offer.task_skills WHERE task_id = $1', [
      taskId,
    ]);
    // unnest transforme le tableau en lignes : une seule requête pour 1 à 8 compétences.
    await client.query(
      `INSERT INTO offer.task_skills (task_id, skill_id)
       SELECT $1, skill_id FROM unnest($2::uuid[]) AS skill_id`,
      [taskId, skillIds],
    );
  }

  // Verrouille la tâche (FOR UPDATE) et renvoie son statut et sa deadline, ou null.
  async lockTask(
    client: PoolClient,
    offerId: string,
    taskId: string,
  ): Promise<{
    status: TaskStatus;
    deadline: Date;
    skillCount: number;
  } | null> {
    const { rows } = await client.query<{
      status: TaskStatus;
      deadline: Date;
      skill_count: number;
    }>(
      `SELECT t.status, t.deadline,
              (SELECT count(*)::int FROM offer.task_skills ts WHERE ts.task_id = t.id) AS skill_count
       FROM offer.tasks t
       WHERE t.offer_id = $1 AND t.id = $2
       FOR UPDATE`,
      [offerId, taskId],
    );
    const row = rows[0];
    return row
      ? {
          status: row.status,
          deadline: row.deadline,
          skillCount: row.skill_count,
        }
      : null;
  }

  // Modifie les colonnes présentes (les compétences sont gérées par replaceSkills).
  async update(
    client: PoolClient,
    taskId: string,
    changes: TaskChanges,
  ): Promise<void> {
    const params: unknown[] = [taskId];
    const sets: string[] = [];
    // Liste blanche : clé du code → colonne SQL.
    const columns = {
      name: 'name',
      description: 'description',
      requiredLevel: 'required_level',
      minBudget: 'min_budget',
      maxBudget: 'max_budget',
      placesCount: 'places_count',
    } as const;
    for (const key of Object.keys(columns) as (keyof typeof columns)[]) {
      if (changes[key] === undefined) continue;
      params.push(changes[key]);
      sets.push(`${columns[key]} = $${params.length}`);
    }
    if (changes.deadline !== undefined) {
      params.push(changes.deadline);
      sets.push(`deadline = ${DEADLINE_SQL(`$${params.length}`)}`);
    }
    if (sets.length === 0) return;
    await client.query(
      `UPDATE offer.tasks SET ${sets.join(', ')} WHERE id = $1`,
      params,
    );
  }

  // Supprime la tâche. Ses compétences et les lignes de ses fichiers partent avec
  // (ON DELETE CASCADE). Renvoie les clés de stockage pour effacer les fichiers du disque.
  async delete(client: PoolClient, taskId: string): Promise<string[]> {
    const { rows } = await client.query<{ path: string }>(
      'SELECT path FROM offer.files WHERE task_id = $1',
      [taskId],
    );
    await client.query('DELETE FROM offer.tasks WHERE id = $1', [taskId]);
    return rows.map((row) => row.path);
  }

  // Brouillon → publiée.
  async publish(client: PoolClient, taskId: string): Promise<void> {
    await client.query(
      `UPDATE offer.tasks SET status = 'published' WHERE id = $1`,
      [taskId],
    );
  }

  // Somme des budgets max des tâches non annulées (règle 3).
  async sumMaxBudgets(q: Queryable, offerId: string): Promise<number> {
    const { rows } = await q.query<{ total: string }>(
      `SELECT coalesce(sum(max_budget), 0) AS total
       FROM offer.tasks WHERE offer_id = $1 AND status <> 'cancelled'`,
      [offerId],
    );
    return Number(rows[0].total);
  }

  // Une tâche de cette offre de ce délégueur, ou null.
  async find(
    q: Queryable,
    delegatorId: string,
    offerId: string,
    taskId: string,
  ): Promise<Task | null> {
    const { rows } = await q.query<TaskRow>(`${SELECT_TASKS} AND t.id = $3`, [
      delegatorId,
      offerId,
      taskId,
    ]);
    return rows[0] ? toTask(rows[0]) : null;
  }

  // Toutes les tâches de l'offre, dans l'ordre de création.
  async list(delegatorId: string, offerId: string): Promise<Task[]> {
    const { rows } = await this.pool.query<TaskRow>(
      `${SELECT_TASKS} ORDER BY t.created_at, t.id`,
      [delegatorId, offerId],
    );
    return rows.map(toTask);
  }
}

function toTask(row: TaskRow): Task {
  return {
    id: row.id,
    offerId: row.offer_id,
    name: row.name,
    description: row.description,
    deadline: row.deadline,
    status: row.status,
    requiredLevel: row.required_level,
    currency: row.currency,
    minBudget: Number(row.min_budget),
    maxBudget: Number(row.max_budget),
    placesCount: row.places_count,
    skills: row.skills,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
