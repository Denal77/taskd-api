// Les deux rôles métier du cahier des charges (§2) : Délégueur et Collaborateur
// "as const" fige la liste : TypeScript connaît les deux valeurs exactes
export const ROLES = ['delegator', 'collaborator'] as const;
// Type déduit de la liste : 'delegator' | 'collaborator'
export type Role = (typeof ROLES)[number];

// Un utilisateur tel que le code métier le manipule (camelCase, jamais le hash)
export interface User {
  id: string;
  lastName: string;
  firstName: string;
  profession: string;
  phoneNumber: string;
  email: string;
  // Rôles du compte (un seul à l'inscription ; les deux possibles plus tard avec US-42)
  roles: Role[];
  createdAt: Date;
}

// Ce qu'il faut pour enregistrer un nouvel utilisateur : le mot de passe est DÉJÀ haché
export interface NewUser {
  lastName: string;
  firstName: string;
  profession: string;
  phoneNumber: string;
  email: string;
  passwordHash: string;
  // Rôle choisi à l'inscription
  role: Role;
}

// Ce dont la connexion a besoin : l'identifiant, le hash à comparer et l'état de suspension
export interface UserCredentials {
  id: string;
  passwordHash: string;
  isSuspended: boolean;
}