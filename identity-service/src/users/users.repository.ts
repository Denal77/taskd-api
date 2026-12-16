// Outils NestJS : injection
import { Inject, Injectable } from '@nestjs/common';
// Types du driver pg
import { DatabaseError, type Pool } from 'pg';
// Jeton du pool PostgreSQL
import { PG_POOL } from '../database/database.module.js';
// Erreur métier à lever si l'email est déjà pris
import { EmailAlreadyUsedError } from './user.errors.js';
// Types métier
import type { NewUser, Role, User, UserCredentials } from './user.types.js';

// Une ligne de identity.users telle que PostgreSQL la renvoie (snake_case)
interface UserRow {
  id: string;
  last_name: string;
  first_name: string;
  profession: string;
  phone_number: string;
  email: string;
  created_at: Date;
}

// Une ligne utilisateur accompagnée de ses rôles, calculés par la requête (EXISTS)
interface UserWithRolesRow extends UserRow {
  is_delegator: boolean;
  is_collaborator: boolean;
}

// Requête qui ajoute le compte dans la table de son rôle
// Le nom de table vient de CETTE liste fixe, jamais de la requête HTTP : aucune injection possible
const INSERT_ROLE: Record<Role, string> = {
  delegator: 'INSERT INTO identity.delegators (user_id) VALUES ($1)',
  collaborator: 'INSERT INTO identity.collaborators (user_id) VALUES ($1)',
};

// Morceau de SELECT réutilisé : les colonnes publiques + deux booléens de rôle
const USER_WITH_ROLES_COLUMNS = `u.id, u.last_name, u.first_name, u.profession, u.phone_number, u.email, u.created_at,
  EXISTS (SELECT 1 FROM identity.delegators d WHERE d.user_id = u.id) AS is_delegator,
  EXISTS (SELECT 1 FROM identity.collaborators c WHERE c.user_id = u.id) AS is_collaborator`;

// Une ligne de identity.users réduite à ce qu'il faut pour la connexion
interface CredentialsRow {
  id: string;
  password_hash: string;
  is_suspended: boolean;
}

// Code SQLSTATE de PostgreSQL pour "valeur en double dans une contrainte UNIQUE"
const UNIQUE_VIOLATION = '23505';

// Le repository est le SEUL endroit qui écrit du SQL sur les utilisateurs
@Injectable()
export class UsersRepository {
  // Nest injecte le pool créé par DatabaseModule
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  // Inscription (tâche 4) : le compte ET son rôle, dans UNE transaction
  async create(input: NewUser): Promise<User> {
    // On réserve UNE connexion du pool : BEGIN, les INSERT et COMMIT doivent passer par la même
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      // 1. Le compte. Requête PARAMÉTRÉE : $1, $2... sont remplis par pg (anti injection SQL)
      const { rows } = await client.query<UserRow>(
        `INSERT INTO identity.users (last_name, first_name, profession, phone_number, email, password_hash, accept_cgu)
         VALUES ($1, $2, $3, $4, $5, $6, true)
         RETURNING id, last_name, first_name, profession, phone_number, email, created_at`,
        [
          input.lastName,
          input.firstName,
          input.profession,
          input.phoneNumber,
          input.email,
          input.passwordHash,
        ],
      );
      // RETURNING renvoie toujours la ligne insérée ; "!" dit à TypeScript qu'elle existe
      const row = rows[0]!;
      // 2. Le rôle : une ligne dans identity.delegators OU identity.collaborators
      await client.query(INSERT_ROLE[input.role], [row.id]);
      // 3. Les deux écritures sont validées ensemble
      await client.query('COMMIT');
      return toUser(row, [input.role]);
    } catch (error) {
      // Un problème au milieu : on annule TOUT. Jamais de compte sans rôle
      await client.query('ROLLBACK');
      // La contrainte uq_users_email a refusé le doublon : on traduit en erreur métier
      // Fiable même si deux inscriptions identiques arrivent à la même milliseconde
      if (
        error instanceof DatabaseError &&
        error.code === UNIQUE_VIOLATION &&
        error.constraint === 'uq_users_email'
      ) {
        throw new EmailAlreadyUsedError();
      }
      // Toute autre erreur remonte telle quelle (le filtre renverra 500 sans détail)
      throw error;
    } finally {
      // Toujours rendre la connexion au pool, même en cas d'erreur
      client.release();
    }
  }

  // Cherche un compte par email OU par nom d'utilisateur (US-05). Renvoie null si inconnu
  async findCredentialsByIdentifier(
    identifier: string,
  ): Promise<UserCredentials | null> {
    // Un "@" signifie email : on le compare en minuscules (US-05 : sans tenir compte des majuscules)
    // Sinon c'est un nom d'utilisateur, comparé tel quel
    const isEmail = identifier.includes('@');
    const { rows } = await this.pool.query<CredentialsRow>(
      isEmail
        ? 'SELECT id, password_hash, is_suspended FROM identity.users WHERE email = lower($1)'
        : 'SELECT id, password_hash, is_suspended FROM identity.users WHERE username = $1',
      [identifier],
    );
    // Aucune ligne : identifiant inconnu
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      passwordHash: row.password_hash,
      isSuspended: row.is_suspended,
    };
  }

  // Lit un utilisateur et ses rôles par son identifiant (GET /sessions/current). Null si introuvable
  async findById(id: string): Promise<User | null> {
    const { rows } = await this.pool.query<UserWithRolesRow>(
      `SELECT ${USER_WITH_ROLES_COLUMNS} FROM identity.users u WHERE u.id = $1`,
      [id],
    );
    const row = rows[0];
    return row ? toUser(row, rolesOf(row)) : null;
  }
}

// Transforme les deux booléens de la requête en liste de rôles
function rolesOf(row: UserWithRolesRow): Role[] {
  const roles: Role[] = [];
  if (row.is_delegator) roles.push('delegator');
  if (row.is_collaborator) roles.push('collaborator');
  return roles;
}

// Convertit une ligne SQL (snake_case) en objet métier (camelCase)
function toUser(row: UserRow, roles: Role[]): User {
  return {
    id: row.id,
    lastName: row.last_name,
    firstName: row.first_name,
    profession: row.profession,
    phoneNumber: row.phone_number,
    email: row.email,
    roles,
    createdAt: row.created_at,
  };
}