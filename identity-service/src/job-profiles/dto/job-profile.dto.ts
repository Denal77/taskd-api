// Zod décrit et vérifie la forme des données reçues
import { z } from 'zod';

// Corps de POST et PATCH /api/v1/me/job-profiles : un seul champ, l'intitulé
export const jobProfileSchema = z.strictObject(
  {
    // Intitulé de 3 à 80 caractères (US-07), espaces de début et de fin supprimés
    title: z
      .string({ error: 'TITLE_REQUIRED' })
      .trim()
      .min(3, { error: 'TITLE_TOO_SHORT' })
      .max(80, { error: 'TITLE_TOO_LONG' }),
  },
  { error: 'UNKNOWN_FIELD' },
);

// Type déduit du schéma.
export type JobProfileDto = z.output<typeof jobProfileSchema>;