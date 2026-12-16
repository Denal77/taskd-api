// Zod décrit et vérifie la forme des données reçues.
import { z } from 'zod';
import { OFFER_STATUSES } from '../offer.types.js';

// Un montant : entier, strictement positif (US-10, US-13), et assez petit pour rester exact en JavaScript.
// Exporté : les tâches (5b) utilisent exactement la même règle.
export const amount = (prefix: string) =>
  z
    .number({ error: `${prefix}_REQUIRED` })
    .int({ error: 'BUDGET_MUST_BE_INTEGER' })
    .positive({ error: 'BUDGET_MUST_BE_POSITIVE' })
    .max(Number.MAX_SAFE_INTEGER, { error: 'BUDGET_TOO_LARGE' });

// Le budget général : devise + minimum + maximum, toujours envoyés ensemble.
const budgetSchema = z
  .strictObject(
    {
      // Code de devise à 3 lettres majuscules, XOF par défaut (US-10). [À VÉRIFIER] liste des devises acceptées.
      currency: z
        .string()
        .regex(/^[A-Z]{3}$/, { error: 'CURRENCY_INVALID' })
        .default('XOF'),
      min: amount('BUDGET_MIN'),
      max: amount('BUDGET_MAX'),
    },
    { error: 'UNKNOWN_FIELD' },
  )
  // US-10 : minimum STRICTEMENT inférieur au maximum ; l'erreur s'affiche sous le champ budget.
  .refine((budget) => budget.min < budget.max, {
    error: 'BUDGET_RANGE_INVALID',
  });

// Nom de l'offre : 5 à 120 caractères (US-10).
const name = z
  .string({ error: 'NAME_REQUIRED' })
  .trim()
  .min(5, { error: 'NAME_TOO_SHORT' })
  .max(120, { error: 'NAME_TOO_LONG' });

// Description facultative. [À VÉRIFIER] 5 000 caractères : le cahier n'en fixe pas pour l'offre.
const description = z
  .string()
  .trim()
  .max(5000, { error: 'DESCRIPTION_TOO_LONG' })
  .nullish()
  .transform((value) => (value ? value : null));

// Corps de POST /api/v1/me/offers.
export const createOfferSchema = z.strictObject(
  { name, description, budget: budgetSchema },
  { error: 'UNKNOWN_FIELD' },
);
export type CreateOfferDto = z.output<typeof createOfferSchema>;

// Corps de PATCH /api/v1/me/offers/:id : chaque champ est facultatif, mais au moins un est requis.
export const updateOfferSchema = z
  .strictObject(
    {
      name: name.optional(),
      description: description.optional(),
      budget: budgetSchema.optional(),
    },
    { error: 'UNKNOWN_FIELD' },
  )
  .refine((body) => Object.keys(body).length > 0, {
    error: 'NOTHING_TO_UPDATE',
  });
export type UpdateOfferDto = z.output<typeof updateOfferSchema>;

// Paramètres de GET /api/v1/me/offers?page=1&search=site&status=pending
export const listOffersQuerySchema = z.strictObject(
  {
    // Dans une URL tout est texte : coerce transforme "2" en 2. Page 1 par défaut.
    page: z.coerce
      .number({ error: 'PAGE_INVALID' })
      .int({ error: 'PAGE_INVALID' })
      .min(1, { error: 'PAGE_INVALID' })
      .default(1),
    // Recherche à partir de 2 caractères (US-15).
    search: z
      .string()
      .trim()
      .min(2, { error: 'SEARCH_TOO_SHORT' })
      .max(100, { error: 'SEARCH_TOO_LONG' })
      .optional(),
    // Filtre de statut (US-15).
    status: z.enum(OFFER_STATUSES, { error: 'STATUS_INVALID' }).optional(),
  },
  { error: 'UNKNOWN_FIELD' },
);
export type ListOffersQuery = z.output<typeof listOffersQuerySchema>;
