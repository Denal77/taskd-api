import type { INestApplication } from '@nestjs/common';
import { rm } from 'node:fs/promises';
import type { Pool } from 'pg';
import { PG_POOL } from '../../src/database/database.module.js';

// Récupère le pool de l'application de test.
export function getPool(app: INestApplication): Pool {
  return app.get<Pool>(PG_POOL);
}

// Vide la base de test avant chaque test (même garde-fou que identity-service).
export async function resetDatabase(pool: Pool): Promise<void> {
  const { rows } = await pool.query<{ name: string }>(
    'SELECT current_database() AS name',
  );
  if (process.env.NODE_ENV !== 'test' || !rows[0]?.name.endsWith('_test')) {
    throw new Error('resetDatabase refused: not a test database');
  }
  // CASCADE vide aussi delegators, collaborators, offers, tasks, applications...
  // offer.skills ne dépend pas des utilisateurs : on la vide à part.
  await pool.query('TRUNCATE identity.users, offer.skills CASCADE');
}

// Crée directement en base un utilisateur avec ses rôles.
// offer-service n'écrit JAMAIS dans identity en vrai : c'est réservé aux tests.
export async function insertUser(
  pool: Pool,
  roles: { delegator?: boolean; collaborator?: boolean },
): Promise<string> {
  const suffix = Math.random().toString().slice(2, 10);
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO identity.users
       (first_name, last_name, profession, phone_number, email, password_hash, accept_cgu)
     VALUES ('Test', 'User', 'Testeur', $1, $2, 'not-a-real-hash', true)
     RETURNING id`,
    [`+22990${suffix}`, `user${suffix}@example.com`],
  );
  const id = rows[0].id;
  if (roles.delegator) {
    await pool.query('INSERT INTO identity.delegators (user_id) VALUES ($1)', [
      id,
    ]);
  }
  if (roles.collaborator) {
    await pool.query(
      'INSERT INTO identity.collaborators (user_id) VALUES ($1)',
      [id],
    );
  }
  return id;
}

// Ajoute une tâche à une offre, avec le statut voulu (la 5b fera ça par l'API).
export async function insertTask(
  pool: Pool,
  offerId: string,
  status: string,
  name = `Tâche ${Math.random().toString().slice(2, 8)}`,
): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO offer.tasks (name, description, deadline, status, min_budget, max_budget, required_level, offer_id)
     VALUES ($1, repeat('Description de test. ', 3), now() + interval '7 days', $2, 1000, 2000, 'beginner', $3)
     RETURNING id`,
    [name, status, offerId],
  );
  return rows[0].id;
}

// Ajoute des compétences au référentiel et renvoie leurs identifiants, dans l'ordre.
export async function insertSkills(
  pool: Pool,
  names: string[],
): Promise<string[]> {
  const { rows } = await pool.query<{ id: string; name: string }>(
    `INSERT INTO offer.skills (name) SELECT unnest($1::text[]) RETURNING id, name`,
    [names],
  );
  return names.map((name) => rows.find((row) => row.name === name)!.id);
}

// Une date AAAA-MM-JJ dans n jours, à l'heure de Porto-Novo (comme l'application).
export function daysFromNow(days: number): string {
  const date = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Porto-Novo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

// Vide le dossier des pièces jointes de test (jamais celui de développement).
export async function resetStorage(): Promise<void> {
  const dir = process.env.FILE_STORAGE_DIR;
  if (process.env.NODE_ENV !== 'test' || dir !== 'storage-test') {
    throw new Error('resetStorage refused: not the test storage');
  }
  await rm(dir, { recursive: true, force: true });
}
