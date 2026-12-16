import { z } from 'zod';

// US-20 : 10 tâches par page.
export const BROWSE_PAGE_SIZE = 10;

// GET /api/v1/tasks?search=logo&skillIds=id1,id2&page=1
// Tous les filtres tiennent dans l'URL : on peut partager ou recharger la page (US-20).
export const browseQuerySchema = z.strictObject(
  {
    search: z
      .string()
      .trim()
      .min(2, { error: 'SEARCH_TOO_SHORT' })
      .max(100, { error: 'SEARCH_TOO_LONG' })
      .optional(),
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
    page: z.coerce
      .number({ error: 'PAGE_INVALID' })
      .int({ error: 'PAGE_INVALID' })
      .min(1, { error: 'PAGE_INVALID' })
      .default(1),
  },
  { error: 'UNKNOWN_FIELD' },
);
export type BrowseQuery = z.output<typeof browseQuerySchema>;
