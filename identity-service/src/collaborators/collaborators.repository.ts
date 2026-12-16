// Outils NestJS pour l'injection.
import { Inject, Injectable } from '@nestjs/common';
import type { Pool } from 'pg';
import { PG_POOL } from '../database/database.module.js';

// Recherche sans accents : chaque lettre accentuée devient sa lettre simple (même règle qu'offer-service).
// [À VÉRIFIER] avec l'équipe BD : pas d'extension unaccent.
const ACCENTS = 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿ';
const PLAIN = 'aaaaaaceeeeiiiinooooouuuuyy';

// Longueur de l'extrait de biographie (même valeur que les cartes candidat de la tâche 7).
const EXCERPT_LENGTH = 200;

// Une carte « postulant » (US-46).
export interface CollaboratorCard {
  userId: string;
  firstName: string;
  lastName: string;
  // Titre = profil métier n° 1 (US-07 : « le premier profil est le titre affiché »).
  title: string | null;
  biographyExcerpt: string | null;
  // Identifiants des compétences du CV ; les noms viennent de GET /api/v1/skills (offer-service).
  skillIds: string[];
  // Nombre de compétences du CV qui correspondent au filtre (sert au tri).
  matchingSkills: number;
}

// Critères de recherche.
export interface CollaboratorSearch {
  skillIds: string[];
  search?: string;
  excludeUserIds: string[];
  limit: number;
  offset: number;
}

// Requête de base. Seuls les collaborateurs actifs, non suspendus et au profil complété
// (au moins un profil métier ET un CV) apparaissent (US-46).
const FROM_WHERE = `
  FROM identity.users u
  JOIN identity.collaborators co ON co.user_id = u.id
  JOIN identity.cvs c ON c.collaborator_id = u.id
  WHERE NOT u.is_suspended
    AND EXISTS (SELECT 1 FROM identity.job_profiles jp WHERE jp.collaborator_id = u.id)
    -- Au moins UNE des compétences demandées (filtres cumulés en « ou », comme l'US-20).
    AND (cardinality($1::uuid[]) = 0 OR EXISTS (
          SELECT 1 FROM identity.cv_skills cs
          WHERE cs.cv_id = c.id AND cs.skill_id = ANY($1::uuid[])))
    -- Mot-clé : nom, prénom, profils métier, fonction et biographie, sans accents ni majuscules.
    AND ($2::text IS NULL OR translate(lower(concat_ws(' ',
          u.first_name, u.last_name, c.function, c.biography,
          (SELECT string_agg(jp.title, ' ') FROM identity.job_profiles jp WHERE jp.collaborator_id = u.id)
        )), '${ACCENTS}', '${PLAIN}')
        LIKE '%' || translate(lower($2), '${ACCENTS}', '${PLAIN}') || '%' ESCAPE '\\')
    AND NOT (u.id = ANY($3::uuid[]))
`;

// Seul endroit qui lit la recherche de postulants.
@Injectable()
export class CollaboratorsRepository {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async search(
    criteria: CollaboratorSearch,
  ): Promise<{ items: CollaboratorCard[]; total: number }> {
    const params: unknown[] = [
      criteria.skillIds,
      // \\ % _ tapés par l'utilisateur sont des lettres, pas des jokers.
      criteria.search ? criteria.search.replace(/[\\%_]/g, '\\$&') : null,
      criteria.excludeUserIds,
    ];
    const count = await this.pool.query<{ total: number }>(
      `SELECT count(*)::int AS total ${FROM_WHERE}`,
      params,
    );
    const { rows } = await this.pool.query<{
      id: string;
      first_name: string;
      last_name: string;
      title: string | null;
      biography_excerpt: string | null;
      skill_ids: string[];
      matching: number;
    }>(
      `SELECT u.id, u.first_name, u.last_name,
              (SELECT jp.title FROM identity.job_profiles jp
               WHERE jp.collaborator_id = u.id ORDER BY jp.rank LIMIT 1) AS title,
              left(c.biography, ${EXCERPT_LENGTH}) AS biography_excerpt,
              ARRAY(SELECT cs.skill_id::text FROM identity.cv_skills cs
                    WHERE cs.cv_id = c.id ORDER BY cs.created_at, cs.skill_id) AS skill_ids,
              (SELECT count(*)::int FROM identity.cv_skills cs
               WHERE cs.cv_id = c.id AND cs.skill_id = ANY($1::uuid[])) AS matching
       ${FROM_WHERE}
       -- [À VÉRIFIER] Le cahier trie par note puis par tâches réalisées : ces données n'existent pas encore.
       -- En attendant : le plus de compétences communes d'abord, puis par nom.
       ORDER BY matching DESC, u.last_name, u.first_name, u.id
       LIMIT $4 OFFSET $5`,
      [...params, criteria.limit, criteria.offset],
    );
    return {
      total: count.rows[0]!.total,
      items: rows.map((row) => ({
        userId: row.id,
        firstName: row.first_name,
        lastName: row.last_name,
        title: row.title,
        biographyExcerpt: row.biography_excerpt,
        skillIds: row.skill_ids,
        matchingSkills: row.matching,
      })),
    };
  }
}
