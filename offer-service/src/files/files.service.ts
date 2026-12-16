import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import { Inject, Injectable } from '@nestjs/common';
import type { Pool } from 'pg';
import { PG_POOL } from '../database/database.module.js';
import { withTransaction } from '../database/transaction.js';
import { FileStorage } from '../storage/file-storage.js';
import { TasksService } from '../tasks/tasks.service.js';
import { DownloadLinkSigner } from './download-link.signer.js';
import {
  FileNotFoundError,
  FileRequiredError,
  FileTooLargeError,
  FileTypeNotAllowedError,
  InvalidDownloadLinkError,
  TaskFileLimitError,
  TaskFilesTooLargeError,
} from './file.errors.js';
import { detectFileType } from './file-type.detector.js';
import {
  EXTENSIONS,
  MAX_FILE_SIZE,
  MAX_FILES_PER_TASK,
  MAX_TASK_FILES_SIZE,
  type TaskFile,
} from './file.types.js';
import { FilesRepository } from './files.repository.js';

// Ce que le contrôleur transmet d'un fichier reçu.
export interface UploadedContent {
  originalName: string;
  content: Buffer;
}

// Règles des pièces jointes (US-12) et des liens de téléchargement (US-21).
// NB : l'analyse antivirus exigée par le CDC (§7, §13) n'est PAS faite ici (décision : reportée).
@Injectable()
export class FilesService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    private readonly files: FilesRepository,
    private readonly tasks: TasksService,
    private readonly storage: FileStorage,
    private readonly signer: DownloadLinkSigner,
  ) {}

  // Ajoute une pièce jointe à une tâche en brouillon.
  async upload(
    delegatorId: string,
    offerId: string,
    taskId: string,
    upload: UploadedContent | undefined,
  ): Promise<TaskFile> {
    if (!upload || upload.content.length === 0) throw new FileRequiredError();
    // Garde-fou : la limite est aussi posée à la réception, on revérifie ici.
    if (upload.content.length > MAX_FILE_SIZE) throw new FileTooLargeError();

    // 1. Le VRAI format, lu dans le contenu.
    const type = detectFileType(upload.content);
    // 2. L'extension du nom doit annoncer le même format.
    const name = cleanFileName(upload.originalName);
    const extension = name.includes('.')
      ? name.split('.').pop()!.toLowerCase()
      : '';
    if (!type || EXTENSIONS[extension] !== type)
      throw new FileTypeNotAllowedError();

    // 3. Nom de stockage régénéré (CDC §13) : jamais le nom choisi par l'utilisateur.
    const path = `tasks/${taskId}/${randomUUID()}.${type}`;
    try {
      return await withTransaction(this.pool, async (client) => {
        // Tâche à moi et en brouillon (décision 2A), sinon 404 ou 409.
        await this.tasks.lockDraftTask(client, delegatorId, offerId, taskId);
        const stats = await this.files.stats(client, taskId);
        if (stats.count >= MAX_FILES_PER_TASK) throw new TaskFileLimitError();
        if (stats.totalSize + upload.content.length > MAX_TASK_FILES_SIZE) {
          throw new TaskFilesTooLargeError();
        }
        const file = await this.files.insert(client, {
          taskId,
          name,
          type,
          size: upload.content.length,
          path,
        });
        // Écrit sur le disque AVANT de valider : si l'écriture échoue, la ligne est annulée.
        await this.storage.save(path, upload.content);
        return file;
      });
    } catch (error) {
      // Si la validation en base a échoué après l'écriture, on ne laisse pas de fichier orphelin.
      await this.storage.remove(path);
      throw error;
    }
  }

  // Les pièces jointes d'une tâche.
  async list(
    delegatorId: string,
    offerId: string,
    taskId: string,
  ): Promise<TaskFile[]> {
    // 404 si la tâche n'est pas à moi.
    await this.tasks.get(delegatorId, offerId, taskId);
    return this.files.listForTask(taskId);
  }

  // La croix : retire le fichier de la tâche ET du stockage (US-12).
  async remove(
    delegatorId: string,
    offerId: string,
    taskId: string,
    fileId: string,
  ): Promise<void> {
    const file = await withTransaction(this.pool, async (client) => {
      await this.tasks.lockDraftTask(client, delegatorId, offerId, taskId);
      const found = await this.files.findOwned(
        client,
        delegatorId,
        offerId,
        taskId,
        fileId,
      );
      if (!found) throw new FileNotFoundError();
      await this.files.delete(client, fileId);
      return found;
    });
    await this.storage.remove(file.path);
  }

  // Fabrique un lien de téléchargement de 15 minutes.
  async createLink(
    delegatorId: string,
    offerId: string,
    taskId: string,
    fileId: string,
  ): Promise<{ url: string; expiresAt: Date }> {
    const file = await this.files.findOwned(
      this.pool,
      delegatorId,
      offerId,
      taskId,
      fileId,
    );
    if (!file) throw new FileNotFoundError();
    return this.signer.sign(file.id);
  }

  // Ouvre le fichier si le lien est valable et non expiré.
  async openWithLink(
    fileId: string,
    expires: number,
    signature: string,
  ): Promise<{ file: TaskFile; stream: Readable }> {
    if (!this.signer.verify(fileId, expires, signature)) {
      throw new InvalidDownloadLinkError();
    }
    const file = await this.files.findById(fileId);
    if (!file) throw new FileNotFoundError();
    return { file, stream: this.storage.read(file.path) };
  }
}

// Nom affiché : sans dossier, sans caractères de contrôle, 200 caractères au plus.
export function cleanFileName(original: string): string {
  const base = original.split(/[\\/]/).pop() ?? '';
  // \p{Cc} : caractères de contrôle invisibles (retours à la ligne, tabulations...).
  const cleaned = base
    .replace(/\p{Cc}/gu, '')
    .trim()
    .slice(-200);
  return cleaned || 'fichier';
}
