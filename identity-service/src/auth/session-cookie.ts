// Type de la réponse Express et des options de cookie
import type { CookieOptions, Response } from 'express';
// Nom et durée maximale du cookie
import { SESSION_COOKIE, SESSION_MAX_AGE_DAYS } from './auth.constants.js';

// Réglages du cookie de session (US-05 et CDC §13.3), partagés par l'inscription et la connexion
export const sessionCookieOptions: CookieOptions = {
  // Inaccessible au JavaScript de la page : un script piégé ne peut pas le voler
  httpOnly: true,
  // Envoyé seulement en HTTPS (les navigateurs acceptent aussi http://localhost).
  // COOKIE_SECURE=false uniquement pour un serveur servi en HTTP (déploiement sans HTTPS) ;
  // sinon le navigateur refuse le cookie et la connexion est impossible. À retirer avec HTTPS.
  secure: process.env.COOKIE_SECURE !== 'false',
  // Non envoyé par les requêtes de modification venant d'un autre site
  sameSite: 'lax',
  // Valable pour toutes les routes de l'API
  path: '/',
};

// Dépose le JWT dans le cookie de la réponse. maxAge est en millisecondes
export function setSessionCookie(response: Response, token: string): void {
  response.cookie(SESSION_COOKIE, token, {
    ...sessionCookieOptions,
    maxAge: SESSION_MAX_AGE_DAYS * 24 * 60 * 60 * 1000,
  });
}

// Demande au navigateur d'effacer le cookie (déconnexion)
export function clearSessionCookie(response: Response): void {
  response.clearCookie(SESSION_COOKIE, sessionCookieOptions);
}