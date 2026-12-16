// Niveaux requis (US-13) : les valeurs exactes de la contrainte ck_tasks_required_level.
export const REQUIRED_LEVELS = [
  'beginner',
  'intermediate',
  'confirmed',
  'expert',
] as const;
export type RequiredLevel = (typeof REQUIRED_LEVELS)[number];

// Les 10 statuts de la contrainte ck_tasks_status (figure 1 du §6).
export const TASK_STATUSES = [
  'draft',
  'published',
  'selecting',
  'assigned',
  'in_progress',
  'delivered',
  'validated',
  'closed',
  'disputed',
  'cancelled',
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

// US-10 : une offre contient au plus 10 tâches.
export const MAX_TASKS_PER_OFFER = 10;

// Fuseau horaire utilisé pour « au moins le lendemain » (US-11).
// [À VÉRIFIER] Le cahier vise le Bénin (Code du numérique du Bénin) : heure de Porto-Novo.
export const APP_TIME_ZONE = 'Africa/Porto-Novo';

// Avertissement non bloquant (US-13, règle 3).
export const TASKS_BUDGET_EXCEEDS_OFFER = 'TASKS_BUDGET_EXCEEDS_OFFER';

// Une compétence rattachée à une tâche.
export interface TaskSkill {
  id: string;
  name: string;
}

// Une tâche telle que le code la manipule.
export interface Task {
  id: string;
  offerId: string;
  name: string;
  description: string;
  deadline: Date;
  status: TaskStatus;
  requiredLevel: RequiredLevel;
  // La devise vient de l'offre (US-13 : pas de colonne currency dans tasks).
  currency: string;
  minBudget: number;
  maxBudget: number;
  placesCount: number;
  skills: TaskSkill[];
  createdAt: Date;
  updatedAt: Date;
}

// Données pour créer une tâche (étapes 1 et 3 réunies, décision A).
export interface NewTask {
  name: string;
  description: string;
  // Date choisie, au format AAAA-MM-JJ.
  deadline: string;
  requiredLevel: RequiredLevel;
  minBudget: number;
  maxBudget: number;
  placesCount: number;
  skillIds: string[];
}

// Modification partielle.
export type TaskChanges = Partial<NewTask>;

// Une tâche et ses avertissements.
export interface TaskWithWarnings {
  task: Task;
  warnings: string[];
}
