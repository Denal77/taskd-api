// Outils NestJS : injection
import { Inject, Injectable } from '@nestjs/common';
// Type du pool pg
import type { Pool } from 'pg';
// Jeton du pool PostgreSQL
import { PG_POOL } from '../database/database.module.js';
// Durées des règles de session
import {
  LOCK_WINDOW_MINUTES,
  MAX_FAILED_ATTEMPTS,
  SESSION_INACTIVITY_DAYS,
} from './auth.constants.js';
import type { Role } from '../users/user.types.js';

// Seul endroit qui écrit du SQL sur identity.login_attempts et identity.sessions
@Injectable()
export class SessionsRepository {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  // Dates des derniers échecs depuis la dernière connexion réussie, du plus récent au plus ancien
  // Un échec = une tentative SANS session ouverte (commentaire de la migration 002)
  async findRecentFailures(userId: string): Promise<Date[]> {
    const { rows } = await this.pool.query<{ attempted_at: Date }>(
      `SELECT a.attempted_at
       FROM identity.login_attempts a
       LEFT JOIN identity.sessions s ON s.login_attempt_id = a.id
       WHERE a.user_id = $1
         AND s.id IS NULL
         -- seulement les échecs récents (fenêtre + durée du blocage)
         AND a.attempted_at > now() - make_interval(mins => $2)
         -- seulement après la dernière connexion réussie ("consécutifs")
         AND a.attempted_at > COALESCE((
           SELECT max(a2.attempted_at)
           FROM identity.login_attempts a2
           JOIN identity.sessions s2 ON s2.login_attempt_id = a2.id
           WHERE a2.user_id = $1), '-infinity')
       ORDER BY a.attempted_at DESC
       LIMIT $3`,
      [userId, LOCK_WINDOW_MINUTES * 2, MAX_FAILED_ATTEMPTS],
    );
    return rows.map((row) => row.attempted_at);
  }

  // Enregistre une tentative ratée (aucune session ne lui sera rattachée)
  async recordFailedAttempt(userId: string): Promise<void> {
    await this.pool.query(
      'INSERT INTO identity.login_attempts (user_id) VALUES ($1)',
      [userId],
    );
  }

  // Connexion réussie : tentative + session, dans UNE transaction (tout ou rien)
  // Renvoie l'identifiant de la session, qui ira dans le JWT
  async openSession(userId: string): Promise<string> {
    // On réserve UNE connexion du pool : BEGIN et COMMIT doivent passer par la même
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const attempt = await client.query<{ id: string }>(
        'INSERT INTO identity.login_attempts (user_id) VALUES ($1) RETURNING id',
        [userId],
      );
      // token_hash reste NULL : avec un JWT, c'est l'identifiant de session qui sert de référence
      const session = await client.query<{ id: string }>(
        'INSERT INTO identity.sessions (login_attempt_id) VALUES ($1) RETURNING id',
        [attempt.rows[0]!.id],
      );
      await client.query('COMMIT');
      return session.rows[0]!.id;
    } catch (error) {
      // Un problème au milieu : on annule tout, rien n'est écrit
      await client.query('ROLLBACK');
      throw error;
    } finally {
      // Toujours rendre la connexion au pool, même en cas d'erreur
      client.release();
    }
  }

  // Vérifie qu'une session est toujours valable et note l'activité. Renvoie false sinon
  // Valable = pas fermée, active dans les 7 derniers jours, appartenant à cet utilisateur, compte non suspendu
  // Vérifie qu'une session est toujours valable, note l'activité et renvoie les rôles. Null sinon.
  // Valable = pas fermée, active dans les 7 derniers jours, appartenant à cet utilisateur, compte non suspendu.
  async touchActiveSession(
    sessionId: string,
    userId: string,
  ): Promise<Role[] | null> {
    const { rows } = await this.pool.query<{
      is_delegator: boolean;
      is_collaborator: boolean;
    }>(
      `UPDATE identity.sessions s
       SET last_activity_at = now()
       FROM identity.login_attempts a, identity.users u
       WHERE s.id = $1
         AND a.id = s.login_attempt_id
         AND u.id = a.user_id
         AND u.id = $2
         AND s.invalidated_at IS NULL
         AND s.last_activity_at > now() - make_interval(days => $3)
         AND u.is_suspended = false
       -- Tâche 4 : dans la même requête, on lit les rôles du compte.
       RETURNING
         EXISTS (SELECT 1 FROM identity.delegators d WHERE d.user_id = u.id) AS is_delegator,
         EXISTS (SELECT 1 FROM identity.collaborators c WHERE c.user_id = u.id) AS is_collaborator`,
      [sessionId, userId, SESSION_INACTIVITY_DAYS],
    );
    // Aucune ligne mise à jour : session fermée, expirée, ou compte suspendu.
    const row = rows[0];
    if (!row) return null;
    const roles: Role[] = [];
    if (row.is_delegator) roles.push('delegator');
    if (row.is_collaborator) roles.push('collaborator');
    return roles;
  }

  // Déconnexion : la session est fermée côté serveur (US-05). Le JWT devient inutilisable
  async invalidate(sessionId: string): Promise<void> {
    await this.pool.query(
      `UPDATE identity.sessions SET invalidated_at = now()
       WHERE id = $1 AND invalidated_at IS NULL`,
      [sessionId],
    );
  }
}