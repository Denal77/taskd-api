import { Injectable } from '@nestjs/common';
import { OpenTaskNotFoundError } from '../applications/application.errors.js';
import { IdentityClient } from '../auth/identity.client.js';
import { DownloadLinkSigner } from '../files/download-link.signer.js';
import { FileNotFoundError } from '../files/file.errors.js';
import type { TaskFile } from '../files/file.types.js';
import { FilesRepository } from '../files/files.repository.js';
import { SelectionExpiryService } from '../selections/selection-expiry.service.js';
import { BrowseRepository, type PublicTask } from './browse.repository.js';
import { BROWSE_PAGE_SIZE, type BrowseQuery } from './dto/browse-query.dto.js';

// Une tâche publique + le nom de son délégueur (identity-service).
export interface PublicTaskView {
  task: PublicTask;
  delegator: { firstName: string; lastName: string } | null;
}

export interface PublicTaskDetail extends PublicTaskView {
  files: TaskFile[];
  quiz: { hasQuiz: boolean; questionCount: number };
  canApply: boolean;
}

// Côté collaborateur : parcourir les tâches ouvertes (US-20) et voir leur détail (US-21).
@Injectable()
export class BrowseService {
  constructor(
    private readonly browse: BrowseRepository,
    private readonly files: FilesRepository,
    private readonly signer: DownloadLinkSigner,
    private readonly identity: IdentityClient,
    private readonly expiry: SelectionExpiryService,
  ) {}

  // US-20 : les tâches ouvertes, 10 par page, les plus récentes d'abord.
  async list(
    collaboratorId: string,
    query: BrowseQuery,
  ): Promise<{
    items: PublicTaskView[];
    total: number;
    page: number;
    hasMore: boolean;
  }> {
    // Une sélection expirée libère une place : à appliquer avant de compter les places (US-18).
    await this.expiry.expire();
    const { items, total } = await this.browse.listOpen(collaboratorId, {
      skillIds: query.skillIds,
      search: query.search,
      limit: BROWSE_PAGE_SIZE,
      offset: (query.page - 1) * BROWSE_PAGE_SIZE,
    });
    return {
      items: await this.withDelegators(items),
      total,
      page: query.page,
      hasMore: query.page * BROWSE_PAGE_SIZE < total,
    };
  }

  // US-21 : le détail. Inexistante, en brouillon ou annulée → 404 « Offre introuvable ».
  async detail(
    collaboratorId: string,
    taskId: string,
  ): Promise<PublicTaskDetail> {
    await this.expiry.expire({ taskId });
    const task = await this.browse.findVisible(collaboratorId, taskId);
    if (!task) throw new OpenTaskNotFoundError();
    const [view] = await this.withDelegators([task]);
    const canApply =
      (task.status === 'published' || task.status === 'selecting') &&
      task.deadline.getTime() > Date.now() &&
      task.placesLeft > 0 &&
      task.myApplicationStatus === null &&
      task.delegatorId !== collaboratorId;
    return {
      ...view!,
      files: await this.files.listForTask(taskId),
      quiz: await this.browse.quizInfo(taskId),
      canApply,
    };
  }

  // US-21 : lien de téléchargement signé (15 minutes) d'une pièce jointe d'une tâche visible.
  async fileLink(
    collaboratorId: string,
    taskId: string,
    fileId: string,
  ): Promise<{ url: string; expiresAt: Date }> {
    const task = await this.browse.findVisible(collaboratorId, taskId);
    if (!task) throw new OpenTaskNotFoundError();
    const file = (await this.files.listForTask(taskId)).find(
      (f) => f.id === fileId,
    );
    if (!file) throw new FileNotFoundError();
    return this.signer.sign(file.id);
  }

  // Nom des délégueurs, en UN seul appel à identity-service.
  private async withDelegators(tasks: PublicTask[]): Promise<PublicTaskView[]> {
    const ids = [...new Set(tasks.map((task) => task.delegatorId))];
    const summaries = await this.identity.getUserSummaries(ids);
    const byId = new Map(summaries.map((s) => [s.userId, s]));
    return tasks.map((task) => {
      const summary = byId.get(task.delegatorId);
      return {
        task,
        delegator: summary
          ? { firstName: summary.firstName, lastName: summary.lastName }
          : null,
      };
    });
  }
}
