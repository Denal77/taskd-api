import { z } from 'zod';
import { amount } from '../../offers/dto/offer-input.dto.js';
import { isAfterToday } from '../deadline.js';
import { REQUIRED_LEVELS } from '../task.types.js';

// ---------- Étape 1 (US-11) ----------

// Nom : 5 à 120 caractères.
const name = z
  .string({ error: 'NAME_REQUIRED' })
  .trim()
  .min(5, { error: 'NAME_TOO_SHORT' })
  .max(120, { error: 'NAME_TOO_LONG' });

// Description : 30 à 5 000 caractères.
const description = z
  .string({ error: 'DESCRIPTION_REQUIRED' })
  .trim()
  .min(30, { error: 'DESCRIPTION_TOO_SHORT' })
  .max(5000, { error: 'DESCRIPTION_TOO_LONG' });

// Deadline : une date AAAA-MM-JJ (sélecteur de date), au moins le lendemain.
const deadline = z.iso
  .date({
    error: (issue) =>
      issue.input === undefined ? 'DEADLINE_REQUIRED' : 'DEADLINE_INVALID',
  })
  .refine((date) => isAfterToday(date), { error: 'DEADLINE_TOO_SOON' });

const step1Shape = { name, description, deadline };

// ---------- Étape 3 (US-13) ----------

// 1 à 8 compétences, identifiants du référentiel, sans doublon.
const skillIds = z
  .array(z.uuid({ error: 'SKILL_ID_INVALID' }), { error: 'SKILLS_REQUIRED' })
  .min(1, { error: 'SKILLS_REQUIRED' })
  .max(8, { error: 'SKILLS_TOO_MANY' })
  .refine((ids) => new Set(ids).size === ids.length, {
    error: 'SKILLS_DUPLICATED',
  });

// Niveau requis : une valeur de la liste.
const requiredLevel = z.enum(REQUIRED_LEVELS, {
  error: (issue) =>
    issue.input === undefined
      ? 'REQUIRED_LEVEL_REQUIRED'
      : 'REQUIRED_LEVEL_INVALID',
});

// Budget de la tâche : min et max seulement, la devise est celle de l'offre.
const budget = z
  .strictObject(
    { min: amount('BUDGET_MIN'), max: amount('BUDGET_MAX') },
    { error: 'UNKNOWN_FIELD' },
  )
  .refine((b) => b.min < b.max, { error: 'BUDGET_RANGE_INVALID' });

// Nombre de collaborateurs à retenir (règle 9), 1 par défaut.
// [À VÉRIFIER] maximum de 100 : le cahier n'en fixe pas.
const placesCount = z
  .number({ error: 'PLACES_COUNT_INVALID' })
  .int({ error: 'PLACES_COUNT_INVALID' })
  .min(1, { error: 'PLACES_COUNT_INVALID' })
  .max(100, { error: 'PLACES_COUNT_TOO_LARGE' });

const step3Shape = { skillIds, requiredLevel, budget };

// POST .../tasks/validate-step1 : on vérifie l'étape 1 sans rien enregistrer.
export const validateStep1Schema = z.strictObject(step1Shape, {
  error: 'UNKNOWN_FIELD',
});
export type ValidateStep1Dto = z.output<typeof validateStep1Schema>;

// POST .../tasks : étapes 1 et 3 réunies (décision A).
export const createTaskSchema = z.strictObject(
  { ...step1Shape, ...step3Shape, placesCount: placesCount.default(1) },
  { error: 'UNKNOWN_FIELD' },
);
export type CreateTaskDto = z.output<typeof createTaskSchema>;

// PATCH .../tasks/:taskId : chaque champ facultatif, au moins un.
export const updateTaskSchema = z
  .strictObject(
    {
      name: name.optional(),
      description: description.optional(),
      deadline: deadline.optional(),
      skillIds: skillIds.optional(),
      requiredLevel: requiredLevel.optional(),
      budget: budget.optional(),
      placesCount: placesCount.optional(),
    },
    { error: 'UNKNOWN_FIELD' },
  )
  .refine((body) => Object.keys(body).length > 0, {
    error: 'NOTHING_TO_UPDATE',
  });
export type UpdateTaskDto = z.output<typeof updateTaskSchema>;
