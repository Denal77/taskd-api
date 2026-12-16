// Importe la bibliothèque Zod, qui décrit et vérifie la forme des données.
import { z } from 'zod';

// Variables d'environnement d'offer-service : le service refuse de démarrer si l'une d'elles est invalide.
export const envSchema = z.object({
  // Adresse(s) du front autorisées à appeler l'API depuis un navigateur (CORS, CDC §13).
  // Plusieurs adresses : séparées par des virgules. [À VÉRIFIER] Adresse réelle du front.
  FRONTEND_URL: z
    .string()
    .default('http://localhost:5173')
    .transform((value) =>
      value
        .split(',')
        .map((url) => url.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.url('FRONTEND_URL must contain URLs')).min(1)),
  // Environnement : seules ces trois valeurs sont acceptées.
  NODE_ENV: z.enum(['development', 'test', 'production']),
  // Port HTTP : 3002 par défaut (identity-service utilise 3000).
  PORT: z.coerce.number().int().positive().default(3002),
  // Adresse PostgreSQL : la MÊME base que identity-service (base commune, CDC §8.3).
  DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\//, 'DATABASE_URL must be a PostgreSQL URL'),
  // Adresse d'identity-service, pour vérifier les sessions (ex. http://localhost:3000).
  IDENTITY_SERVICE_URL: z.url('IDENTITY_SERVICE_URL must be a URL'),
  // Jeton de service : le MÊME que dans identity-service (routes /internal, CDC §8.2).
  INTERNAL_SERVICE_TOKEN: z
    .string()
    .min(32, 'INTERNAL_SERVICE_TOKEN must contain at least 32 characters'),
  // Dossier PRIVÉ où sont rangées les pièces jointes (US-12), hors de tout dossier public.
  FILE_STORAGE_DIR: z.string().min(1).default('storage'),
  // Secret qui signe les liens de téléchargement de 15 minutes (US-21, CDC §13).
  FILE_URL_SECRET: z
    .string()
    .min(32, 'FILE_URL_SECRET must contain at least 32 characters'),
  // Délai de réponse du collaborateur à une sélection, en heures (règle 8, US-18).
  // [À VÉRIFIER] Le cahier dit « délai à définir (ex. 48 h) ».
  SELECTION_RESPONSE_HOURS: z.coerce.number().int().min(1).max(720).default(48),
});

// Type TypeScript déduit automatiquement du schéma.
export type Env = z.infer<typeof envSchema>;

// Fonction appelée par ConfigModule au démarrage avec toutes les variables lues.
export function validateEnv(config: Record<string, unknown>): Env {
  const result = envSchema.safeParse(config);
  if (!result.success) {
    // On n'affiche que le nom des variables et le problème, jamais leur valeur (secrets).
    const problems = result.error.issues.map(
      (issue) => `${issue.path.join('.')}: ${issue.message}`,
    );
    throw new Error(`Invalid environment variables:\n${problems.join('\n')}`);
  }
  return result.data;
}
