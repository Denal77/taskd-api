// Formats acceptés (US-12) : les valeurs exactes de la contrainte ck_files_type.
export const FILE_TYPES = ['jpg', 'png', 'pdf', 'docx', 'ppt', 'pptx'] as const;
export type FileType = (typeof FILE_TYPES)[number];

// Type MIME envoyé au navigateur au téléchargement.
export const MIME_TYPES: Record<FileType, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

// Extensions acceptées dans le nom du fichier, et le format qu'elles annoncent.
export const EXTENSIONS: Record<string, FileType> = {
  jpg: 'jpg',
  jpeg: 'jpg',
  png: 'png',
  pdf: 'pdf',
  docx: 'docx',
  ppt: 'ppt',
  pptx: 'pptx',
};

const MB = 1024 * 1024;
// US-12 : « proposition : 30 Mo par fichier, 100 Mo par tâche ». [À VÉRIFIER]
export const MAX_FILE_SIZE = 30 * MB;
export const MAX_TASK_FILES_SIZE = 100 * MB;
// US-12 : 10 pièces jointes au plus par tâche.
export const MAX_FILES_PER_TASK = 10;

// Durée de validité d'un lien de téléchargement (US-21 : 15 minutes).
export const DOWNLOAD_LINK_TTL_SECONDS = 15 * 60;

// Une pièce jointe telle que le code la manipule.
export interface TaskFile {
  id: string;
  taskId: string;
  name: string;
  type: FileType;
  size: number;
  // Clé dans le stockage : jamais renvoyée au client.
  path: string;
  createdAt: Date;
}
