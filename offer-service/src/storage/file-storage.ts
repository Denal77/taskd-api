import { createReadStream } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import type { Readable } from 'node:stream';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';

// Ce que le reste du code attend d'un stockage de fichiers (décision 2A).
// Pour passer plus tard à MinIO ou S3, on écrit une autre classe avec ces 3 méthodes.
export abstract class FileStorage {
  // Enregistre le contenu sous la clé donnée (ex. "tasks/<id>/<uuid>.pdf").
  abstract save(key: string, content: Buffer): Promise<void>;
  // Ouvre le fichier en lecture, morceau par morceau (pas tout en mémoire).
  abstract read(key: string): Readable;
  // Supprime le fichier ; ne plante pas s'il n'existe déjà plus.
  abstract remove(key: string): Promise<void>;
}

// Stockage sur le disque du serveur, dans FILE_STORAGE_DIR.
@Injectable()
export class LocalFileStorage extends FileStorage {
  private readonly logger = new Logger(LocalFileStorage.name);
  private readonly root: string;

  constructor(config: ConfigService<Env, true>) {
    super();
    // resolve : chemin absolu, pour comparer sans ambiguïté.
    this.root = resolve(config.get('FILE_STORAGE_DIR', { infer: true }));
  }

  async save(key: string, content: Buffer): Promise<void> {
    const path = this.pathOf(key);
    await mkdir(dirname(path), { recursive: true });
    // flag "wx" : échoue si le fichier existe déjà, on n'écrase jamais rien.
    await writeFile(path, content, { flag: 'wx' });
  }

  read(key: string): Readable {
    return createReadStream(this.pathOf(key));
  }

  async remove(key: string): Promise<void> {
    try {
      await rm(this.pathOf(key), { force: true });
    } catch (error) {
      // Un fichier orphelin sur le disque ne doit pas faire échouer la requête : on le note.
      this.logger.error(`Could not remove stored file ${key}: ${String(error)}`);
    }
  }

  // Garde-fou : une clé ne peut JAMAIS sortir du dossier de stockage (ex. "../../.env").
  private pathOf(key: string): string {
    const path = resolve(this.root, key);
    if (!path.startsWith(this.root + sep)) {
      throw new Error('Invalid storage key');
    }
    return path;
  }
}
