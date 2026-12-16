// Outils NestJS pour l'injection.
import { Inject, Injectable } from '@nestjs/common';
import type { Pool } from 'pg';
import { PG_POOL } from '../database/database.module.js';

// Longueur de l'extrait de biographie affiché sur la carte candidat (US-16).
// [À VÉRIFIER] 200 caractères : le cahier dit seulement « extrait de présentation ».
export const BIOGRAPHY_EXCERPT_LENGTH = 200;

// Ce qu'un autre service peut savoir d'un utilisateur pour une carte candidat (US-16).
// Jamais l'email ni le téléphone (US-09 : visibles seulement dans certains cas).
export interface UserSummary {
  userId: string;
  firstName: string;
  lastName: string;
  // Titre du profil métier n° 1, ou null s'il n'en a pas. [À VÉRIFIER] « titre » de la carte.
  title: string | null;
  // Début de la biographie du CV, ou null.
  biographyExcerpt: string | null;
}

// Lecture des résumés d'utilisateurs, pour l'API interne (tâche 7, décision 2A).
@Injectable()
export class UserSummariesRepository {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  // Une seule requête pour toute la liste d'identifiants.
  async findMany(userIds: string[]): Promise<UserSummary[]> {
    const { rows } = await this.pool.query<{
      id: string;
      first_name: string;
      last_name: string;
      title: string | null;
      biography_excerpt: string | null;
    }>(
      `SELECT u.id, u.first_name, u.last_name,
              (SELECT jp.title FROM identity.job_profiles jp
               WHERE jp.collaborator_id = u.id
               ORDER BY jp.rank LIMIT 1) AS title,
              (SELECT left(c.biography, $2) FROM identity.cvs c
               WHERE c.collaborator_id = u.id) AS biography_excerpt
       FROM identity.users u
       WHERE u.id = ANY($1::uuid[])`,
      [userIds, BIOGRAPHY_EXCERPT_LENGTH],
    );
    return rows.map((row) => ({
      userId: row.id,
      firstName: row.first_name,
      lastName: row.last_name,
      title: row.title,
      biographyExcerpt: row.biography_excerpt,
    }));
  }
}
