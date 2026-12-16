import { z } from 'zod';

// US-46 : 10 résultats par page. [À VÉRIFIER] Le cahier ne fixe pas la taille de page de cette recherche.
export const COLLABORATORS_PAGE_SIZE = 10;

// GET /api/v1/collaborators?skillIds=id1,id2&search=figma&page=1
export const searchCollaboratorsQuerySchema = z.strictObject(
  {
    // Liste séparée par des virgules (lisible dans l'URL, US-20 : filtres conservés dans l'URL).
    skillIds: z
      .string()
      .transform((value) =>
        value
          .split(',')
          .map((id) => id.trim())
          .filter(Boolean),
      )
      .pipe(
        z
          .array(z.uuid({ error: 'SKILL_ID_INVALID' }))
          .max(8, { error: 'SKILLS_TOO_MANY' }),
      )
      .optional()
      .transform((value) => value ?? []),
    // Mot-clé, à partir de 2 caractères (même règle que la recherche d'offres).
    search: z
      .string()
      .trim()
      .min(2, { error: 'SEARCH_TOO_SHORT' })
      .max(100, { error: 'SEARCH_TOO_LONG' })
      .optional(),
    page: z.coerce
      .number({ error: 'PAGE_INVALID' })
      .int({ error: 'PAGE_INVALID' })
      .min(1, { error: 'PAGE_INVALID' })
      .default(1),
  },
  { error: 'UNKNOWN_FIELD' },
);
export type SearchCollaboratorsQuery = z.output<
  typeof searchCollaboratorsQuerySchema
>;
