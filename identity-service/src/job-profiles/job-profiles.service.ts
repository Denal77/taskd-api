// Décorateur qui rend la classe injectable
import { Injectable } from '@nestjs/common';
// Accès à la base
import { JobProfilesRepository } from './job-profiles.repository.js';
// Type et règle métier
import { MAX_JOB_PROFILES, type JobProfile } from './job-profile.types.js';

// Règles métier des profils métier (US-07). Ne connaît ni HTTP ni SQL
@Injectable()
export class JobProfilesService {
  constructor(private readonly profiles: JobProfilesRepository) {}

  // Liste des profils du collaborateur connecté
  list(collaboratorId: string): Promise<JobProfile[]> {
    return this.profiles.listByCollaborator(collaboratorId);
  }

  // Ajoute un profil, dans la limite de MAX_JOB_PROFILES
  add(collaboratorId: string, title: string): Promise<JobProfile> {
    return this.profiles.create(collaboratorId, title, MAX_JOB_PROFILES);
  }

  // Modifie l'intitulé d'un de SES profils
  rename(
    id: string,
    collaboratorId: string,
    title: string,
  ): Promise<JobProfile> {
    return this.profiles.rename(id, collaboratorId, title);
  }

  // Supprime un de SES profils (il disparaît aussi du profil public, US-07)
  remove(id: string, collaboratorId: string): Promise<void> {
    return this.profiles.delete(id, collaboratorId);
  }
}