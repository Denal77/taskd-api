// Importe la bibliothèque Zod, qui décrit et vérifie la forme des données.
import { z } from 'zod';

// Schéma des variables d'environnement : le service refuse de démarrer si l'une d'elles est absente ou invalide.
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
  // Port HTTP : le texte "3000" est converti en nombre (coerce), 3000 par défaut.
  PORT: z.coerce.number().int().positive().default(3000),
  // Secret qui signe les jetons de connexion (JWT) : au moins 32 caractères, sinon devinable.
  JWT_SECRET: z
    .string()
    .min(32, 'JWT_SECRET must contain at least 32 characters'),
  // Jeton partagé avec les autres services pour appeler les routes /internal (tâche 5a, CDC §8.2).
  INTERNAL_SERVICE_TOKEN: z
    .string()
    .min(32, 'INTERNAL_SERVICE_TOKEN must contain at least 32 characters'),
  // Adresse PostgreSQL : doit commencer par postgresql:// ou postgres://.
  DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\//, 'DATABASE_URL must be a PostgreSQL URL'),
});

// Type TypeScript déduit automatiquement du schéma : pas besoin de l'écrire deux fois.
export type Env = z.infer<typeof envSchema>;

// Fonction appelée par ConfigModule au démarrage avec toutes les variables lues.
export function validateEnv(config: Record<string, unknown>): Env {
  // safeParse vérifie sans lancer d'exception : on obtient success à true ou false.
  const result = envSchema.safeParse(config);
  // Si la vérification échoue, on arrête le démarrage avec la liste des variables fautives.
  if (!result.success) {
    // On n'affiche que le nom des variables et le problème, jamais leur valeur (secrets).
    const problems = result.error.issues.map(
      (issue) => `${issue.path.join('.')}: ${issue.message}`,
    );
    // L'exception empêche Nest de démarrer : l'erreur apparaît au déploiement, pas chez un utilisateur.
    throw new Error(`Invalid environment variables:\n${problems.join('\n')}`);
  }
  // Sinon on renvoie les variables vérifiées et converties (PORT est maintenant un nombre).
  return result.data;
}
