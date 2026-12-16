import { z } from 'zod';

// Corps de « Accepter » : le montant convenu (US-29).
// Les bornes (budget min et max de la tâche) sont vérifiées dans le service, car elles viennent de la base.
export const acceptSchema = z.strictObject(
  {
    agreedAmount: z
      .number({ error: 'AGREED_AMOUNT_REQUIRED' })
      .int({ error: 'AGREED_AMOUNT_MUST_BE_INTEGER' })
      .positive({ error: 'AGREED_AMOUNT_OUT_OF_RANGE' })
      .max(Number.MAX_SAFE_INTEGER, { error: 'AGREED_AMOUNT_OUT_OF_RANGE' }),
  },
  { error: 'UNKNOWN_FIELD' },
);
export type AcceptDto = z.output<typeof acceptSchema>;

// Corps de « Refuser » : motif facultatif (US-17).
// [À VÉRIFIER] 500 caractères au plus : le cahier n'en fixe pas.
export const rejectSchema = z.strictObject(
  {
    reason: z
      .string({ error: 'REASON_INVALID' })
      .trim()
      .max(500, { error: 'REASON_TOO_LONG' })
      .nullish()
      .transform((value) => (value ? value : null)),
  },
  { error: 'UNKNOWN_FIELD' },
);
export type RejectDto = z.output<typeof rejectSchema>;

// GET …/applications?includeRejected=true : les refusés sont masqués par défaut (US-16).
export const listCandidatesQuerySchema = z.strictObject(
  {
    includeRejected: z
      .enum(['true', 'false'], { error: 'INCLUDE_REJECTED_INVALID' })
      .default('false')
      .transform((value) => value === 'true'),
  },
  { error: 'UNKNOWN_FIELD' },
);
export type ListCandidatesQuery = z.output<typeof listCandidatesQuerySchema>;
