// Statuts d'une candidature : les valeurs exactes de ck_applications_status (RG-26).
export const APPLICATION_STATUSES = [
  'sent',
  'selected',
  'rejected',
  'declined',
  'withdrawn',
  'expired',
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

// Statuts d'une tâche qui acceptent encore des candidatures (US-22).
// Les autres : attribuée, en cours, livrée, validée, clôturée, contestée → « complète » ou finie.
export const OPEN_TASK_STATUSES = ['published', 'selecting'] as const;

// Une candidature, avec un résumé de la tâche pour la liste « Mes candidatures ».
export interface Application {
  taskId: string;
  collaboratorId: string;
  motivationMessage: string | null;
  status: ApplicationStatus;
  appliedAt: Date;
  withdrawnAt: Date | null;
  // Décision du délégueur et réponse du collaborateur (US-17, US-18).
  decidedAt: Date | null;
  agreedAmount: number | null;
  respondedAt: Date | null;
  task: {
    name: string;
    deadline: Date;
    offerId: string;
    offerName: string;
    delegatorId: string;
  };
}

// Une candidature + le nom du délégueur (pour la modale « Félicitation » de l'US-18).
export interface ApplicationView {
  application: Application;
  delegator: { firstName: string; lastName: string } | null;
}
