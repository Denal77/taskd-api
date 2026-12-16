// Outils NestJS : injection
import { Inject, Injectable } from '@nestjs/common';
// Types du driver pg
import { DatabaseError, type Pool, type PoolClient } from 'pg';
// Jeton du pool PostgreSQL
import { PG_POOL } from '../database/database.module.js';
// Erreurs métier
import {
  JobProfileAlreadyExistsError,
  JobProfileLimitReachedError,
  JobProfileNotFoundError,
} from './job-profile.errors.js';
// Type métier
import type { JobProfile } from './job-profile.types.js';

// Une ligne de identity.job_profiles (snake_case)
interface JobProfileRow {
  id: string;
  title: string;
  rank: number;
  created_at: Date;
}

// Colonnes renvoyées par toutes les requêtes
const COLUMNS = 'id, title, rank, created_at';
// Code PostgreSQL d'une valeur en double dans un index UNIQUE
const UNIQUE_VIOLATION = '23505';

// Seul endroit qui écrit du SQL sur identity.job_profiles
@Injectable()
export class JobProfilesRepository {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  // Les profils d'un collaborateur, dans l'ordre de la liste (rang 1 en premier)
  async listByCollaborator(collaboratorId: string): Promise<JobProfile[]> {
    const { rows } = await this.pool.query<JobProfileRow>(
      `SELECT ${COLUMNS} FROM identity.job_profiles
       WHERE collaborator_id = $1 ORDER BY rank`,
      [collaboratorId],
    );
    return rows.map(toJobProfile);
  }

  // Ajoute un profil EN DERNIER. "max" vient du service : c'est lui qui porte la règle des 5
  async create(
    collaboratorId: string,
    title: string,
    max: number,
  ): Promise<JobProfile> {
    return this.inTransaction(async (client) => {
      // Verrou sur la ligne du collaborateur : deux ajouts simultanés passent l'un APRÈS l'autre
      // Sans lui, deux requêtes pourraient compter 4 en même temps et créer un 6e profil
      await client.query(
        'SELECT 1 FROM identity.collaborators WHERE user_id = $1 FOR UPDATE',
        [collaboratorId],
      );
      // Combien de profils existent déjà ?
      const { rows: countRows } = await client.query<{ count: number }>(
        'SELECT count(*)::int AS count FROM identity.job_profiles WHERE collaborator_id = $1',
        [collaboratorId],
      );
      const count = countRows[0]!.count;
      // Règle US-07 : au-delà de 5, refus
      if (count >= max) throw new JobProfileLimitReachedError();
      // Le nouveau profil prend le rang suivant (count + 1)
      const { rows } = await client.query<JobProfileRow>(
        `INSERT INTO identity.job_profiles (title, rank, collaborator_id)
         VALUES ($1, $2, $3) RETURNING ${COLUMNS}`,
        [title, count + 1, collaboratorId],
      );
      return toJobProfile(rows[0]!);
    });
  }

  // Change l'intitulé d'un profil. Le filtre collaborator_id garantit qu'on ne touche que SES profils
  async rename(
    id: string,
    collaboratorId: string,
    title: string,
  ): Promise<JobProfile> {
    try {
      const { rows } = await this.pool.query<JobProfileRow>(
        `UPDATE identity.job_profiles SET title = $3
         WHERE id = $1 AND collaborator_id = $2 RETURNING ${COLUMNS}`,
        [id, collaboratorId, title],
      );
      // Aucune ligne : profil inexistant, ou profil d'un autre collaborateur
      if (!rows[0]) throw new JobProfileNotFoundError();
      return toJobProfile(rows[0]);
    } catch (error) {
      throw translateDuplicate(error);
    }
  }

  // Supprime un profil puis renumérote les suivants (1, 2, 3... sans trou)
  async delete(id: string, collaboratorId: string): Promise<void> {
    await this.inTransaction(async (client) => {
      const { rowCount } = await client.query(
        'DELETE FROM identity.job_profiles WHERE id = $1 AND collaborator_id = $2',
        [id, collaboratorId],
      );
      if (rowCount === 0) throw new JobProfileNotFoundError();
      // row_number() recalcule les rangs dans l'ordre actuel : 1, 3, 4 devient 1, 2, 3
      await client.query(
        `UPDATE identity.job_profiles p SET rank = r.new_rank
         FROM (SELECT id, row_number() OVER (ORDER BY rank) AS new_rank
               FROM identity.job_profiles WHERE collaborator_id = $1) r
         WHERE p.id = r.id AND p.rank <> r.new_rank`,
        [collaboratorId],
      );
    });
  }

  // Exécute un travail dans une transaction : COMMIT si tout va bien, ROLLBACK sinon
  private async inTransaction<T>(
    work: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw translateDuplicate(error);
    } finally {
      client.release();
    }
  }
}

// L'index uq_job_profiles_collaborator_lower_title refuse un doublon (majuscules ignorées) :
// on le traduit en erreur métier. Toute autre erreur est renvoyée telle quelle
function translateDuplicate(error: unknown): unknown {
  if (
    error instanceof DatabaseError &&
    error.code === UNIQUE_VIOLATION &&
    error.constraint === 'uq_job_profiles_collaborator_lower_title'
  ) {
    return new JobProfileAlreadyExistsError();
  }
  return error;
}

// Convertit une ligne SQL en objet métier
function toJobProfile(row: JobProfileRow): JobProfile {
  return {
    id: row.id,
    title: row.title,
    rank: row.rank,
    createdAt: row.created_at,
  };
}