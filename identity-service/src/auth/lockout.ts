// Constantes du blocage
import {
  LOCK_DURATION_MINUTES,
  LOCK_WINDOW_MINUTES,
  MAX_FAILED_ATTEMPTS,
} from './auth.constants.js';

// Une minute en millisecondes
const MINUTE = 60_000;

// Fonction PURE (aucune base, aucun réseau) : facile à tester et à expliquer
// recentFailures : dates des échecs depuis la dernière connexion réussie, du plus récent au plus ancien
export function isAccountLocked(
  recentFailures: readonly Date[],
  now: Date,
): boolean {
  // Moins de 5 échecs consécutifs : pas de blocage
  if (recentFailures.length < MAX_FAILED_ATTEMPTS) return false;
  // Le 5e échec le plus récent déclenche le blocage, le plus ancien des 5 ouvre la fenêtre
  const newest = recentFailures[0]!;
  const oldest = recentFailures[MAX_FAILED_ATTEMPTS - 1]!;
  // Les 5 échecs doivent tenir dans 15 minutes ("5 échecs consécutifs en 15 minutes")
  const withinWindow =
    newest.getTime() - oldest.getTime() <= LOCK_WINDOW_MINUTES * MINUTE;
  // Le blocage dure 15 minutes à partir du dernier échec
  const stillLocked =
    now.getTime() < newest.getTime() + LOCK_DURATION_MINUTES * MINUTE;
  return withinWindow && stillLocked;
}