// Les deux rôles métier, comme dans identity-service.
export type Role = 'delegator' | 'collaborator';

// L'utilisateur connecté, tel que le guard le dépose dans la requête.
export interface AuthenticatedUser {
  id: string;
  roles: Role[];
  // Profil de collaborateur complété (1 profil métier ET un CV), calculé par identity-service.
  // Toujours false pour un utilisateur qui n'est pas collaborateur (tâche 6, décision 2B).
  profileCompleted: boolean;
}
