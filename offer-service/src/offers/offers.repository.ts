// Outils NestJS pour l'injection.
import { Inject, Injectable } from '@nestjs/common';
// Types du driver PostgreSQL.
import type { Pool, PoolClient } from 'pg';
// Jeton du pool partagé.
import { PG_POOL } from '../database/database.module.js';
import { OfferNotDraftError, OfferNotFoundError } from './offer.errors.js';
import type {
  NewOffer,
  Offer,
  OfferChanges,
  OfferStatus,
} from './offer.types.js';

// Une ligne telle que PostgreSQL la renvoie (noms de colonnes SQL).
interface OfferRow {
  id: string;
  name: string;
  description: string | null;
  // bigint arrive en TEXTE avec pg (pour ne jamais perdre de précision).
  min_budget: string;
  max_budget: string;
  currency: string;
  status: OfferStatus;
  task_count: number;
  application_count: number;
  nearest_deadline: Date | null;
  skills: string[];
  created_at: Date;
  updated_at: Date;
}

// Recherche sans accents : chaque lettre accentuée est remplacée par sa lettre simple.
// 27 caractères de chaque côté, dans le même ordre. [À VÉRIFIER] avec l'équipe BD (pas d'extension unaccent).
const ACCENTS = 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿ';
const PLAIN = 'aaaaaaceeeeiiiinooooouuuuyy';

// Statuts d'une tâche qui veulent dire « un collaborateur travaille dessus ».
const ACTIVE_TASK_STATUSES = `('assigned','in_progress','delivered','validated','disputed')`;
// Statuts d'une tâche terminée.
const FINISHED_TASK_STATUSES = `('closed','cancelled')`;

// Requête de base : une offre + ses chiffres calculés à partir de ses tâches.
// LATERAL = « pour CHAQUE offre o, exécute cette sous-requête avec o ».
const SELECT_OFFERS = `
  SELECT o.id, o.name, o.description, o.min_budget, o.max_budget, o.currency,
         o.delegator_id, o.created_at, o.updated_at,
         t.task_count, t.status, t.nearest_deadline,
         a.application_count, s.skills
  FROM offer.offers o
  CROSS JOIN LATERAL (
    SELECT count(*)::int AS task_count,
           CASE
             -- Aucune tâche publiée : brouillon.
             WHEN count(*) FILTER (WHERE status <> 'draft') = 0 THEN 'draft'
             -- Toutes les tâches clôturées ou annulées : terminée.
             WHEN count(*) FILTER (WHERE status NOT IN ${FINISHED_TASK_STATUSES}) = 0 THEN 'completed'
             -- Au moins une tâche attribuée : en cours.
             WHEN count(*) FILTER (WHERE status IN ${ACTIVE_TASK_STATUSES}) > 0 THEN 'in_progress'
             -- Sinon : publiée, en attente de collaborateurs.
             ELSE 'pending'
           END AS status,
           -- Deadline la plus proche parmi les tâches non terminées.
           min(deadline) FILTER (WHERE status NOT IN ${FINISHED_TASK_STATUSES}) AS nearest_deadline
    FROM offer.tasks WHERE offer_id = o.id
  ) t
  CROSS JOIN LATERAL (
    -- Candidatures reçues sur toutes les tâches de l'offre. [À VÉRIFIER] compter les retirées ?
    SELECT count(*)::int AS application_count
    FROM offer.applications ap
    JOIN offer.tasks tk ON tk.id = ap.task_id
    WHERE tk.offer_id = o.id AND ap.status <> 'withdrawn'
  ) a
  CROSS JOIN LATERAL (
    -- Compétences demandées par les tâches, sans doublon, triées.
    SELECT ARRAY(
      SELECT DISTINCT sk.name
      FROM offer.task_skills ts
      JOIN offer.tasks tk ON tk.id = ts.task_id
      JOIN offer.skills sk ON sk.id = ts.skill_id
      WHERE tk.offer_id = o.id
      ORDER BY sk.name
    ) AS skills
  ) s
  WHERE o.delegator_id = $1
`;

// Filtres de la liste « Mes offres ».
export interface OfferFilters {
  search?: string;
  status?: OfferStatus;
  limit: number;
  offset: number;
}

// Seul endroit du service qui parle SQL aux tables offer.offers et offer.tasks.
@Injectable()
export class OffersRepository {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  // Crée une offre et renvoie son identifiant.
  async insert(delegatorId: string, offer: NewOffer): Promise<string> {
    const { rows } = await this.pool.query<{ id: string }>(
      `INSERT INTO offer.offers (name, description, min_budget, max_budget, currency, delegator_id)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id`,
      [
        offer.name,
        offer.description,
        offer.minBudget,
        offer.maxBudget,
        offer.currency,
        delegatorId,
      ],
    );
    return rows[0].id;
  }

  // Une offre de CE délégueur, ou null (offre d'un autre = introuvable).
  async findOwned(delegatorId: string, offerId: string): Promise<Offer | null> {
    const { rows } = await this.pool.query<OfferRow>(
      `${SELECT_OFFERS} AND o.id = $2`,
      [delegatorId, offerId],
    );
    return rows[0] ? toOffer(rows[0]) : null;
  }

  // Une page de « Mes offres » + le nombre total d'offres qui passent les filtres.
  async findPage(
    delegatorId: string,
    filters: OfferFilters,
  ): Promise<{ items: Offer[]; total: number }> {
    const params: unknown[] = [delegatorId];
    const conditions: string[] = [];

    if (filters.search) {
      // On échappe \ % _ : tapés par l'utilisateur, ce sont des lettres, pas des jokers.
      params.push(filters.search.replace(/[\\%_]/g, '\\$&'));
      // US-15 : la recherche porte sur le nom ET la description.
      // coalesce : une description absente (null) devient '' pour ne pas casser la comparaison.
      const pattern = `'%' || translate(lower($${params.length}), '${ACCENTS}', '${PLAIN}') || '%'`;
      conditions.push(
        `(translate(lower(x.name), '${ACCENTS}', '${PLAIN}') LIKE ${pattern} ESCAPE '\\'
          OR translate(lower(coalesce(x.description, '')), '${ACCENTS}', '${PLAIN}') LIKE ${pattern} ESCAPE '\\')`,
      );
    }
    if (filters.status) {
      params.push(filters.status);
      conditions.push(`x.status = $${params.length}`);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    // Le statut est calculé : on filtre donc sur le résultat de la requête de base (x).
    const filtered = `SELECT * FROM (${SELECT_OFFERS}) x ${where}`;

    const countResult = await this.pool.query<{ total: number }>(
      `SELECT count(*)::int AS total FROM (${filtered}) f`,
      params,
    );

    const pageParams = [...params, filters.limit, filters.offset];
    const { rows } = await this.pool.query<OfferRow>(
      `${filtered}
       ORDER BY x.created_at DESC, x.id DESC
       LIMIT $${pageParams.length - 1} OFFSET $${pageParams.length}`,
      pageParams,
    );
    return { items: rows.map(toOffer), total: countResult.rows[0].total };
  }

  // Modifie les champs présents. Renvoie false si l'offre n'est pas à ce délégueur.
  async update(
    delegatorId: string,
    offerId: string,
    changes: OfferChanges,
  ): Promise<boolean> {
    // Liste blanche : seuls ces champs peuvent devenir des colonnes SQL.
    const columns: Record<keyof OfferChanges, string> = {
      name: 'name',
      description: 'description',
      minBudget: 'min_budget',
      maxBudget: 'max_budget',
      currency: 'currency',
    };
    const params: unknown[] = [delegatorId, offerId];
    const sets: string[] = [];
    for (const key of Object.keys(columns) as (keyof OfferChanges)[]) {
      if (changes[key] === undefined) continue;
      params.push(changes[key]);
      sets.push(`${columns[key]} = $${params.length}`);
    }
    const { rowCount } = await this.pool.query(
      `UPDATE offer.offers SET ${sets.join(', ')}
       WHERE delegator_id = $1 AND id = $2`,
      params,
    );
    return rowCount === 1;
  }

  // Supprime une offre en brouillon et ses tâches en brouillon (décision 3A), tout ou rien.
  // Renvoie les clés de stockage des pièces jointes, à effacer du disque ensuite.
  async deleteDraft(delegatorId: string, offerId: string): Promise<string[]> {
    const client: PoolClient = await this.pool.connect();
    try {
      await client.query('BEGIN');
      // FOR UPDATE : verrouille l'offre. Personne ne peut publier une tâche pendant qu'on supprime.
      const offer = await client.query(
        `SELECT id FROM offer.offers
         WHERE delegator_id = $1 AND id = $2
         FOR UPDATE`,
        [delegatorId, offerId],
      );
      if (offer.rowCount === 0) throw new OfferNotFoundError();

      const published = await client.query(
        `SELECT 1 FROM offer.tasks
         WHERE offer_id = $1 AND status <> 'draft'
         LIMIT 1`,
        [offerId],
      );
      if (published.rowCount !== 0) throw new OfferNotDraftError();

      // Les clés des pièces jointes, avant que leurs lignes disparaissent avec les tâches.
      const files = await client.query<{ path: string }>(
        `SELECT f.path FROM offer.files f
         JOIN offer.tasks t ON t.id = f.task_id
         WHERE t.offer_id = $1`,
        [offerId],
      );
      // Les tâches d'abord (la base refuse de supprimer une offre qui a encore des tâches).
      await client.query('DELETE FROM offer.tasks WHERE offer_id = $1', [
        offerId,
      ]);
      await client.query('DELETE FROM offer.offers WHERE id = $1', [offerId]);
      await client.query('COMMIT');
      return files.rows.map((row) => row.path);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      // Toujours rendre la connexion au pool, même en cas d'erreur.
      client.release();
    }
  }
}

// Convertit une ligne SQL en offre métier.
function toOffer(row: OfferRow): Offer {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    // Number est sûr ici : la validation interdit tout montant au-delà de MAX_SAFE_INTEGER.
    minBudget: Number(row.min_budget),
    maxBudget: Number(row.max_budget),
    currency: row.currency,
    status: row.status,
    taskCount: row.task_count,
    applicationCount: row.application_count,
    nearestDeadline: row.nearest_deadline,
    skills: row.skills,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
