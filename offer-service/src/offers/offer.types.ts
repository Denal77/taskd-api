// Statut d'une offre, CALCULÉ à partir de ses tâches : jamais stocké
// draft       = aucune tâche publiée
// pending     = « en attente » : des tâches publiées, aucune attribuée
// in_progress = « en cours » : au moins une tâche attribuée
// completed   = « terminée » : toutes les tâches clôturées ou annulées
export const OFFER_STATUSES = [
  'draft',
  'pending',
  'in_progress',
  'completed',
] as const;
export type OfferStatus = (typeof OFFER_STATUSES)[number];

// Une offre telle que le code la manipule, avec ses chiffres calculés
export interface Offer {
  id: string;
  name: string;
  description: string | null;
  // Budget général en unités de la devise (entiers, ex. 100000 XOF)
  minBudget: number;
  maxBudget: number;
  currency: string;
  status: OfferStatus;
  taskCount: number;
  applicationCount: number;
  // Deadline la plus proche parmi les tâches non terminées, ou null
  nearestDeadline: Date | null;
  // Noms des compétences demandées par ses tâches
  skills: string[];
  createdAt: Date;
  updatedAt: Date;
}

// Données pour créer une offre
export interface NewOffer {
  name: string;
  description: string | null;
  minBudget: number;
  maxBudget: number;
  currency: string;
}

// Modification partielle : seuls les champs présents sont changés
export type OfferChanges = Partial<NewOffer>;

// Une page de résultats
export interface OfferPage {
  items: Offer[];
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
}

// US-15 : 5 offres par page
export const OFFERS_PAGE_SIZE = 5;
