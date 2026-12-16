// Une expérience telle que le code la manipule (US-08).
export interface Experience {
  id: string;
  // Nom de l'expérience, par exemple « Stage API chez Acme ».
  name: string;
  // Mois de début au format "AAAA-MM" (le cahier demande un mois et une année).
  start: string;
  // Mois de fin "AAAA-MM", ou null si l'expérience est en cours (RG-12).
  end: string | null;
  // Description de l'activité, facultative.
  activity: string | null;
}

// Le CV d'un collaborateur (au plus un par collaborateur, contrainte uq_cvs_collaborator).
// Une compétence du CV : un identifiant du référentiel (US-51) + sa fonction ou son contexte (US-08).
export interface CvSkill {
  skillId: string;
  function: string;
}

export interface Cv {
  // Fonction exercée, par exemple « Développeur fullstack ».
  function: string;
  // Biographie, facultative, 2 000 caractères au plus.
  biography: string | null;
  // Expériences triées de la plus récente à la plus ancienne (US-08).
  experiences: Experience[];
  skills: CvSkill[];
  updatedAt: Date;
}

// Ce que le service transmet au repository pour enregistrer TOUT le CV.
export interface CvInput {
  function: string;
  biography: string | null;
  experiences: Omit<Experience, 'id'>[];
  skills: CvSkill[];
}

// État de complétion du profil (US-04, US-22). Défini avec toi : au moins 1 profil métier ET un CV.
export interface ProfileCompletion {
  hasJobProfile: boolean;
  hasCv: boolean;
  complete: boolean;
}
