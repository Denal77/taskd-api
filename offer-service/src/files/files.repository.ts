import { Inject, Injectable } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';
import { PG_POOL } from '../database/database.module.js';
import type { FileType, TaskFile } from './file.types.js';

type Queryable = Pick<Pool | PoolClient, 'query'>;

interface FileRow {
  id: string;
  task_id: string;
  name: string;
  type: FileType;
  // bigint arrive en texte avec pg.
  size: string;
  path: string;
  created_at: Date;
}

const COLUMNS = 'f.id, f.task_id, f.name, f.type, f.size, f.path, f.created_at';

// Seul endroit qui parle SQL à offer.files (métadonnées seulement, US-12).
@Injectable()
export class FilesRepository {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  // Nombre de pièces jointes et taille totale d'une tâche.
  async stats(
    q: Queryable,
    taskId: string,
  ): Promise<{ count: number; totalSize: number }> {
    const { rows } = await q.query<{ count: number; total: string }>(
      `SELECT count(*)::int AS count, coalesce(sum(size), 0) AS total
       FROM offer.files WHERE task_id = $1`,
      [taskId],
    );
    return { count: rows[0].count, totalSize: Number(rows[0].total) };
  }

  async insert(
    client: PoolClient,
    file: {
      taskId: string;
      name: string;
      type: FileType;
      size: number;
      path: string;
    },
  ): Promise<TaskFile> {
    const { rows } = await client.query<FileRow>(
      `INSERT INTO offer.files AS f (name, type, size, path, task_id)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING ${COLUMNS}`,
      [file.name, file.type, file.size, file.path, file.taskId],
    );
    return toFile(rows[0]);
  }

  // Les pièces jointes d'une tâche, dans l'ordre d'ajout.
  async listForTask(taskId: string): Promise<TaskFile[]> {
    const { rows } = await this.pool.query<FileRow>(
      `SELECT ${COLUMNS} FROM offer.files f WHERE f.task_id = $1 ORDER BY f.created_at, f.id`,
      [taskId],
    );
    return rows.map(toFile);
  }

  // Un fichier de CETTE tâche de CETTE offre de CE délégueur, ou null.
  async findOwned(
    q: Queryable,
    delegatorId: string,
    offerId: string,
    taskId: string,
    fileId: string,
  ): Promise<TaskFile | null> {
    const { rows } = await q.query<FileRow>(
      `SELECT ${COLUMNS}
       FROM offer.files f
       JOIN offer.tasks t ON t.id = f.task_id
       JOIN offer.offers o ON o.id = t.offer_id
       WHERE o.delegator_id = $1 AND o.id = $2 AND t.id = $3 AND f.id = $4`,
      [delegatorId, offerId, taskId, fileId],
    );
    return rows[0] ? toFile(rows[0]) : null;
  }

  // Un fichier par son id (téléchargement par lien signé).
  async findById(fileId: string): Promise<TaskFile | null> {
    const { rows } = await this.pool.query<FileRow>(
      `SELECT ${COLUMNS} FROM offer.files f WHERE f.id = $1`,
      [fileId],
    );
    return rows[0] ? toFile(rows[0]) : null;
  }

  async delete(client: PoolClient, fileId: string): Promise<void> {
    await client.query('DELETE FROM offer.files WHERE id = $1', [fileId]);
  }
}

function toFile(row: FileRow): TaskFile {
  return {
    id: row.id,
    taskId: row.task_id,
    name: row.name,
    type: row.type,
    size: Number(row.size),
    path: row.path,
    createdAt: row.created_at,
  };
}
