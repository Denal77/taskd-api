// Classe mère de toutes les erreurs métier du service
// Une erreur métier = une règle du cahier des charges non respectée (pas un bug)
export abstract class DomainError extends Error {
  // Code stable en MAJUSCULES, lu par le front pour afficher le bon texte en français
  abstract readonly code: string;
  // Code HTTP à renvoyer : le service ne le connaît pas, c'est le filtre qui le lit
  abstract readonly httpStatus: number;
}
