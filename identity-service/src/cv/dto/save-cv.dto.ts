// Zod décrit et vérifie la forme des données reçues.
import { z } from 'zod';

// Un mois au format "AAAA-MM", par exemple "2025-03" (le cahier demande mois + année).
const MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

// Le mois en cours, au même format. Comme "AAAA-MM" se trie comme du texte,
// comparer deux mois revient à comparer deux chaînes : "2025-03" < "2025-11".
export function currentMonth(now: Date = new Date()): string {
  return now.toISOString().slice(0, 7);
}

// Texte facultatif : espaces supprimés, et une chaîne vide devient null (« pas renseigné »).
const optionalText = (max: number, code: string) =>
  z
    .string()
    .trim()
    .max(max, { error: code })
    .nullish()
    .transform((value) => (value ? value : null));

// Une expérience (US-08) : nom et début obligatoires, fin et activité facultatives.
const experienceSchema = z
  .strictObject(
    {
      // Nom de l'expérience. [À VÉRIFIER] 120 caractères : limite technique, le cahier n'en fixe pas.
      name: z
        .string({ error: 'EXPERIENCE_NAME_REQUIRED' })
        .trim()
        .min(1, { error: 'EXPERIENCE_NAME_REQUIRED' })
        .max(120, { error: 'EXPERIENCE_NAME_TOO_LONG' }),
      // Mois de début, obligatoire.
      start: z
        .string({ error: 'START_REQUIRED' })
        .regex(MONTH_REGEX, { error: 'MONTH_INVALID_FORMAT' }),
      // Mois de fin : absent ou null = expérience en cours (RG-12).
      end: z
        .string()
        .regex(MONTH_REGEX, { error: 'MONTH_INVALID_FORMAT' })
        .nullish()
        .transform((value) => value ?? null),
      // Activité. [À VÉRIFIER] 1 000 caractères : limite technique.
      activity: optionalText(1000, 'ACTIVITY_TOO_LONG'),
    },
    { error: 'UNKNOWN_FIELD' },
  )
  // Règles qui comparent plusieurs champs : on les vérifie après la forme de chaque champ.
  .superRefine((experience, ctx) => {
    const now = currentMonth();
    // US-08 : une date dans le futur empêche l'enregistrement.
    if (experience.start > now) {
      ctx.addIssue({
        code: 'custom',
        message: 'DATE_IN_FUTURE',
        path: ['start'],
      });
    }
    if (experience.end && experience.end > now) {
      ctx.addIssue({
        code: 'custom',
        message: 'DATE_IN_FUTURE',
        path: ['end'],
      });
    }
    // US-08 : une fin antérieure au début empêche l'enregistrement.
    if (experience.end && experience.end < experience.start) {
      ctx.addIssue({
        code: 'custom',
        message: 'END_BEFORE_START',
        path: ['end'],
      });
    }
  });

// Corps de PUT /api/v1/me/cv : TOUT le CV d'un coup (« Enregistrer sauvegarde tout le CV »).
// Une compétence du CV (US-08) : choisie dans le référentiel (US-51), avec sa fonction ou son contexte.
const skillSchema = z.strictObject(
  {
    skillId: z.uuid({ error: 'SKILL_ID_INVALID' }),
    // [À VÉRIFIER] Obligatoire (« une compétence comporte un nom ... et une fonction »), 100 caractères au plus.
    function: z
      .string({ error: 'SKILL_FUNCTION_REQUIRED' })
      .trim()
      .min(1, { error: 'SKILL_FUNCTION_REQUIRED' })
      .max(100, { error: 'SKILL_FUNCTION_TOO_LONG' }),
  },
  { error: 'UNKNOWN_FIELD' },
);

export const saveCvSchema = z.strictObject(
  {
    // Fonction exercée. [À VÉRIFIER] 100 caractères : limite technique.
    function: z
      .string({ error: 'FUNCTION_REQUIRED' })
      .trim()
      .min(1, { error: 'FUNCTION_REQUIRED' })
      .max(100, { error: 'FUNCTION_TOO_LONG' }),
    // Biographie : 2 000 caractères au plus (US-08).
    biography: optionalText(2000, 'BIOGRAPHY_TOO_LONG'),
    // Une ou plusieurs expériences (US-08). [À VÉRIFIER] 30 au plus : limite technique.
    experiences: z
      .array(experienceSchema, { error: 'EXPERIENCES_REQUIRED' })
      .min(1, { error: 'EXPERIENCES_REQUIRED' })
      .max(30, { error: 'EXPERIENCES_TOO_MANY' }),
    // Une ou plusieurs compétences (US-08). [À VÉRIFIER] 20 au plus : limite technique.
    skills: z
      .array(skillSchema, { error: 'SKILLS_REQUIRED' })
      .min(1, { error: 'SKILLS_REQUIRED' })
      .max(20, { error: 'SKILLS_TOO_MANY' })
      // La même compétence deux fois est refusée (la clé primaire (cv_id, skill_id) l'interdit aussi).
      .refine(
        (skills) =>
          new Set(skills.map((s) => s.skillId)).size === skills.length,
        {
          error: 'SKILLS_DUPLICATED',
        },
      ),
  },
  { error: 'UNKNOWN_FIELD' },
);

// Type déduit du schéma, après transformation.
export type SaveCvDto = z.output<typeof saveCvSchema>;
