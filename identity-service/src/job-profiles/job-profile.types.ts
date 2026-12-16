// Un profil métier tel que le code le manipule (US-07)
export interface JobProfile {
  // Identifiant de la ligne dans identity.job_profiles
  id: string;
  // Intitulé saisi, par exemple « Développeur web »
  title: string;
  // Position dans la liste, à partir de 1. Le rang 1 est le titre public (US-07)
  rank: number;
  createdAt: Date;
}

// Un collaborateur peut déclarer jusqu'à 5 profils métier
export const MAX_JOB_PROFILES = 5;