// Zod décrit et vérifie la forme des données reçues
import { z } from 'zod';

// Liste des rôles autorisés
import { ROLES } from '../user.types.js';

// Champ texte obligatoire : espaces de début et de fin supprimés (US-03), puis non vide
// "code" sert de message d'erreur : c'est un code stable que le front traduit en français
const requiredText = (code: string) =>
  z
    // Doit être une chaîne de caractères
    .string({ error: `${code}_REQUIRED` })
    // Supprime les espaces au début et à la fin
    .trim()
    // Refuse une chaîne vide (ou faite uniquement d'espaces)
    .min(1, { error: `${code}_REQUIRED` })
    // Limite technique contre les envois géants
    .max(100, { error: `${code}_TOO_LONG` });

// Schéma du corps de POST /api/v1/users
// strictObject : tout champ non prévu (ex. "role": "admin") est refusé (scénario d'intrusion 2)
export const createUserSchema = z.strictObject(
  {
    // Nom de famille
    lastName: requiredText('LAST_NAME'),
    // Prénoms
    firstName: requiredText('FIRST_NAME'),
    // Profession
    profession: requiredText('PROFESSION'),
    // Téléphone au format international E.164 : "+", puis 8 à 15 chiffres (ex. +2290197000000)
    phoneNumber: z
      .string({ error: 'PHONE_NUMBER_REQUIRED' })
      .trim()
      .regex(/^\+[1-9]\d{7,14}$/, { error: 'PHONE_NUMBER_INVALID_FORMAT' }),
    // Email : espaces supprimés, mis en minuscules (US-03, RG-01), puis format vérifié
    email: z
      .string({ error: 'EMAIL_REQUIRED' })
      .trim()
      .toLowerCase()
      .max(254, { error: 'EMAIL_TOO_LONG' })
      .pipe(z.email({ error: 'EMAIL_INVALID_FORMAT' })),
    // Mot de passe : volontairement PAS de trim (on ne modifie jamais un mot de passe en silence)
    password: z
      .string({ error: 'PASSWORD_REQUIRED' })
      // Au moins 8 caractères (US-03)
      .min(8, { error: 'PASSWORD_TOO_SHORT' })
      // Limite technique : un mot de passe géant ralentirait le hachage (attaque par saturation)
      .max(128, { error: 'PASSWORD_TOO_LONG' })
      // Au moins une lettre, accents compris (\p{L} = n'importe quelle lettre Unicode)
      .regex(/\p{L}/u, { error: 'PASSWORD_LETTER_REQUIRED' })
      // Au moins un chiffre
      .regex(/\d/, { error: 'PASSWORD_DIGIT_REQUIRED' }),
    // Acceptation des CGU : seule la valeur true est acceptée (RG-02)
    acceptCgu: z.literal(true, { error: 'CGU_MUST_BE_ACCEPTED' }),
    // Rôle choisi à l'inscription : UN seul, Délégueur OU Collaborateur (US-03, US-04, tâche 4)
    // Absent : ROLE_REQUIRED. Autre valeur ("admin", un tableau...) : ROLE_INVALID
    role: z.enum(ROLES, {
      error: (issue) =>
        issue.input === undefined ? 'ROLE_REQUIRED' : 'ROLE_INVALID',
    }),
  },
  // Code renvoyé quand un champ non prévu est envoyé
  { error: 'UNKNOWN_FIELD' },
);

// Type TypeScript déduit du schéma, APRÈS transformation (email déjà en minuscules)
export type CreateUserDto = z.output<typeof createUserSchema>;