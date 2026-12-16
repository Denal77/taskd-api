// Type du pool PostgreSQL.
import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
// Jeton du pool.
import { PG_POOL } from '../../src/database/database.module.js';

// Récupère le pool de l'application de test.
export function getPool(app: INestApplication): Pool {
  return app.get<Pool>(PG_POOL);
}

// Vide les tables de comptes avant chaque test (CDC §9.3 : base réinitialisée).
export async function resetDatabase(pool: Pool): Promise<void> {
  // Garde-fou : on refuse de vider une base qui n'est pas une base de test.
  const { rows } = await pool.query<{ name: string }>(
    'SELECT current_database() AS name',
  );
  if (process.env.NODE_ENV !== 'test' || !rows[0]?.name.endsWith('_test')) {
    throw new Error('resetDatabase refused: not a test database');
  }
  // TRUNCATE ... CASCADE vide users ET toutes les tables qui pointent vers elle.
  // offer.skills (référentiel) aussi : les tests du CV y ajoutent leurs propres compétences.
  await pool.query('TRUNCATE identity.users, offer.skills CASCADE');
}

// Ajoute une compétence au référentiel offer.skills et renvoie son id.
// En vrai, c'est offer-service qui gère ce référentiel : on l'écrit ici UNIQUEMENT pour les tests.
export async function insertSkill(pool: Pool, name: string): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    'INSERT INTO offer.skills (name) VALUES ($1) RETURNING id',
    [name],
  );
  return rows[0]!.id;
}
