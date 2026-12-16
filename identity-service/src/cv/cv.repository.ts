// Outils NestJS : injection.
import { Inject, Injectable } from '@nestjs/common';
// Types du driver pg.
import type { Pool } from 'pg';
// Jeton du pool PostgreSQL.
import { PG_POOL } from '../database/database.module.js';
// Types métier.
import type { Cv, CvInput, CvSkill, Experience } from './cv.types.js';

// Une ligne de identity.cvs.
interface CvRow {
  id: string;
  function: string;
  biography: string | null;
  updated_at: Date;
}

// Une ligne de identity.experiences, avec les dates déjà converties en "AAAA-MM" par PostgreSQL.
interface ExperienceRow {
  id: string;
  name: string;
  start_month: string;
  end_month: string | null;
  activity: string | null;
}

// Seul endroit qui écrit du SQL sur identity.cvs et identity.experiences.
@Injectable()
export class CvRepository {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  // Lit le CV d'un collaborateur, ou null s'il n'en a pas encore.
  async findByCollaborator(collaboratorId: string): Promise<Cv | null> {
    const { rows } = await this.pool.query<CvRow>(
      'SELECT id, function, biography, updated_at FROM identity.cvs WHERE collaborator_id = $1',
      [collaboratorId],
    );
    const cv = rows[0];
    if (!cv) return null;
    return {
      ...toCv(cv),
      experiences: await this.listExperiences(cv.id),
      skills: await this.listSkills(cv.id),
    };
  }

  // Enregistre TOUT le CV en une transaction : crée ou met à jour le CV, puis remplace ses expériences.
  async save(collaboratorId: string, input: CvInput): Promise<Cv> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      // 1. « UPSERT » : INSERT, ou UPDATE si ce collaborateur a déjà un CV (contrainte uq_cvs_collaborator).
      const { rows } = await client.query<CvRow>(
        `INSERT INTO identity.cvs (function, biography, collaborator_id)
         VALUES ($1, $2, $3)
         ON CONFLICT (collaborator_id)
         DO UPDATE SET function = EXCLUDED.function, biography = EXCLUDED.biography
         RETURNING id, function, biography, updated_at`,
        [input.function, input.biography, collaboratorId],
      );
      const cv = rows[0]!;
      // 2. On efface les anciennes expériences de CE CV...
      await client.query('DELETE FROM identity.experiences WHERE cv_id = $1', [
        cv.id,
      ]);
      // 3. ...puis on insère les nouvelles en UNE requête : unnest() transforme des tableaux en lignes.
      //    "AAAA-MM" devient le 1er du mois ("2025-03-01") pour remplir une colonne de type date.
      await client.query(
        `INSERT INTO identity.experiences (cv_id, name, start_date, end_date, activity)
         SELECT $1, e.name, (e.start || '-01')::date, (e.finish || '-01')::date, e.activity
         FROM unnest($2::text[], $3::text[], $4::text[], $5::text[]) AS e(name, start, finish, activity)`,
        [
          cv.id,
          input.experiences.map((x) => x.name),
          input.experiences.map((x) => x.start),
          input.experiences.map((x) => x.end),
          input.experiences.map((x) => x.activity),
        ],
      );
      // 4. Même principe pour les compétences (US-08) : on efface, puis on réinsère en une requête.
      //    Un identifiant absent du référentiel fait échouer la clé étrangère fk_cv_skills_skill.
      await client.query('DELETE FROM identity.cv_skills WHERE cv_id = $1', [
        cv.id,
      ]);
      await client.query(
        `INSERT INTO identity.cv_skills (cv_id, skill_id, function)
         SELECT $1, s.skill_id, s.function
         FROM unnest($2::uuid[], $3::text[]) AS s(skill_id, function)`,
        [
          cv.id,
          input.skills.map((x) => x.skillId),
          input.skills.map((x) => x.function),
        ],
      );
      await client.query('COMMIT');
      return {
        ...toCv(cv),
        experiences: await this.listExperiences(cv.id),
        skills: await this.listSkills(cv.id),
      };
    } catch (error) {
      // Un problème au milieu : rien n'est enregistré, l'ancien CV reste intact.
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  // Le collaborateur a-t-il au moins un profil métier ? et un CV ? (une seule requête)
  async completion(
    collaboratorId: string,
  ): Promise<{ hasJobProfile: boolean; hasCv: boolean }> {
    const { rows } = await this.pool.query<{
      has_job_profile: boolean;
      has_cv: boolean;
    }>(
      `SELECT
         EXISTS (SELECT 1 FROM identity.job_profiles WHERE collaborator_id = $1) AS has_job_profile,
         EXISTS (SELECT 1 FROM identity.cvs WHERE collaborator_id = $1) AS has_cv`,
      [collaboratorId],
    );
    return { hasJobProfile: rows[0]!.has_job_profile, hasCv: rows[0]!.has_cv };
  }

  // Les compétences d'un CV, dans l'ordre où elles ont été enregistrées.
  // Le nom de la compétence n'est PAS lu ici : offer.skills appartient à offer-service (CDC §8.2) ;
  // le front l'obtient avec GET /api/v1/skills d'offer-service.
  private async listSkills(cvId: string): Promise<CvSkill[]> {
    const { rows } = await this.pool.query<{
      skill_id: string;
      function: string | null;
    }>(
      `SELECT skill_id, function FROM identity.cv_skills
       WHERE cv_id = $1 ORDER BY created_at, skill_id`,
      [cvId],
    );
    return rows.map((row) => ({
      skillId: row.skill_id,
      function: row.function ?? '',
    }));
  }

  // Les expériences d'un CV, de la plus récente à la plus ancienne (US-08).
  // À début égal, celle en cours (sans fin) passe d'abord.
  private async listExperiences(cvId: string): Promise<Experience[]> {
    const { rows } = await this.pool.query<ExperienceRow>(
      `SELECT id, name, to_char(start_date, 'YYYY-MM') AS start_month,
              to_char(end_date, 'YYYY-MM') AS end_month, activity
       FROM identity.experiences WHERE cv_id = $1
       ORDER BY start_date DESC, end_date DESC NULLS FIRST`,
      [cvId],
    );
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      start: row.start_month,
      end: row.end_month,
      activity: row.activity,
    }));
  }
}

// Convertit une ligne de identity.cvs en CV métier (sans les expériences).
function toCv(row: CvRow): Omit<Cv, 'experiences' | 'skills'> {
  return {
    function: row.function,
    biography: row.biography,
    updatedAt: row.updated_at,
  };
}
