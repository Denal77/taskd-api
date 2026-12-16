import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { TasksModule } from '../tasks/tasks.module.js';
import { DownloadLinkSigner } from './download-link.signer.js';
import { DownloadsController } from './downloads.controller.js';
import { FilesRepository } from './files.repository.js';
import { FilesService } from './files.service.js';
import { TaskFilesController } from './task-files.controller.js';

// Les pièces jointes (US-12) et leurs liens de téléchargement (US-21).
@Module({
  imports: [AuthModule, TasksModule],
  controllers: [TaskFilesController, DownloadsController],
  providers: [FilesService, FilesRepository, DownloadLinkSigner],
  // Le détail d'une tâche côté collaborateur (US-21) liste les fichiers et signe leurs liens.
  exports: [FilesRepository, DownloadLinkSigner],
})
export class FilesModule {}
