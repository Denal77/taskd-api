// Zod décrit et vérifie la forme des données reçues
import { z } from 'zod';

// Corps de POST /api/v1/sessions : un identifiant (email OU nom d'utilisateur) et un mot de passe
export const loginSchema = z.strictObject(
  {
    // Espaces supprimés ; la mise en minuscules se fait seulement si c'est un email
    identifier: z
      .string({ error: 'IDENTIFIER_REQUIRED' })
      .trim()
      .min(1, { error: 'IDENTIFIER_REQUIRED' })
      .max(254, { error: 'IDENTIFIER_TOO_LONG' }),
    // Mot de passe non modifié ; on vérifie seulement qu'il est présent et raisonnable
    password: z
      .string({ error: 'PASSWORD_REQUIRED' })
      .min(1, { error: 'PASSWORD_REQUIRED' })
      .max(128, { error: 'PASSWORD_TOO_LONG' }),
  },
  { error: 'UNKNOWN_FIELD' },
);

// Type TypeScript déduit du schéma
export type LoginDto = z.output<typeof loginSchema>;