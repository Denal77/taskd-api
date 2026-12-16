import { APP_TIME_ZONE } from './task.types.js';

// Date du jour (AAAA-MM-JJ) dans le fuseau de l'application, pas celui du serveur.
// en-CA est choisi uniquement parce que ce format affiche les dates en AAAA-MM-JJ.
export function todayIn(
  timeZone: string = APP_TIME_ZONE,
  now = new Date(),
): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

// US-11 : la deadline doit être au moins le lendemain de la date du jour.
// Deux dates AAAA-MM-JJ se comparent correctement comme du texte.
export function isAfterToday(date: string, now = new Date()): boolean {
  return date > todayIn(APP_TIME_ZONE, now);
}
