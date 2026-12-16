// Nom du cookie posé par identity-service à la connexion. Le navigateur l'envoie aussi à
// offer-service : un cookie dépend du nom de domaine (localhost), pas du port
export const SESSION_COOKIE = 'taskd_session';

// Temps maximum d'attente d'une réponse d'identity-service (CDC §8.2 : « un délai d'expiration »)
export const IDENTITY_TIMEOUT_MS = 3_000;
