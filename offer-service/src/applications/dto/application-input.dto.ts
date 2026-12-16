import { z } from 'zod';

// Corps de POST /api/v1/tasks/:taskId/applications.
export const applySchema = z.strictObject(
  {
    // Message de motivation facultatif, 1 000 caractères au plus (US-22). Vide → null.
    motivationMessage: z
      .string({ error: 'MOTIVATION_MESSAGE_INVALID' })
      .trim()
      .max(1000, { error: 'MOTIVATION_MESSAGE_TOO_LONG' })
      .nullish()
      .transform((value) => (value ? value : null)),
  },
  { error: 'UNKNOWN_FIELD' },
);
export type ApplyDto = z.output<typeof applySchema>;
