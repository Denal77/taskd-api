// Nom du cookie qui transporte le jeton de connexion
export const SESSION_COOKIE = 'taskd_session';

// Une session sans activité pendant 7 jours expire
export const SESSION_INACTIVITY_DAYS = 7;

// Durée de vie maximale du jeton JWT et du cookie, même pour un utilisateur actif
export const SESSION_MAX_AGE_DAYS = 30;

// Blocage du compte : 5 échecs consécutifs en 15 minutes bloquent 15 minutes (US-05)
export const MAX_FAILED_ATTEMPTS = 5;
export const LOCK_WINDOW_MINUTES = 15;
export const LOCK_DURATION_MINUTES = 15;