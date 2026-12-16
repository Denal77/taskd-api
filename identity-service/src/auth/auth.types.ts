// Type des rôles
import type { Role } from '../users/user.types.js';
// Ce que le JWT contient (le "payload"). Signé, donc infalsifiable, mais lisible par tous : aucun secret dedans
export interface SessionTokenPayload {
  // "subject" : l'identifiant de l'utilisateur
  sub: string;
  // "session id" : l'identifiant de la ligne dans identity.sessions
  sid: string;
}

// L'utilisateur connecté, tel que le guard le dépose dans la requête
export interface AuthenticatedUser {
  // Identifiant de l'utilisateur
  id: string;
  // Identifiant de la session en cours (utile pour la déconnexion)
  sessionId: string;
  // Rôles relus en base à CHAQUE requête (tâche 4) : un changement de rôle s'applique tout de suite.
  roles: Role[];
}