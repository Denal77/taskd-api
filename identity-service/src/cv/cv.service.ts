// Décorateur qui rend la classe injectable.
import { Injectable } from '@nestjs/common';
// Accès à la base.
import { CvRepository } from './cv.repository.js';
// Erreur métier.
import { CvNotFoundError } from './cv.errors.js';
// Erreur de validation au format habituel (champ + code).
import { RequestValidationError } from '../common/request-validation.error.js';
// Types métier.
import type { Cv, CvInput, ProfileCompletion } from './cv.types.js';

// Règles métier du CV (US-08) et de la complétion du profil. Ne connaît ni HTTP ni SQL.
@Injectable()
export class CvService {
  constructor(private readonly cvs: CvRepository) {}

  // Lit MON CV ; 404 si je n'en ai pas encore.
  async get(collaboratorId: string): Promise<Cv> {
    const cv = await this.cvs.findByCollaborator(collaboratorId);
    if (!cv) throw new CvNotFoundError();
    return cv;
  }

  // Enregistre tout MON CV (création ou remplacement).
  async save(collaboratorId: string, input: CvInput): Promise<Cv> {
    try {
      return await this.cvs.save(collaboratorId, input);
    } catch (error) {
      // Code 23503 sur fk_cv_skills_skill : une compétence n'existe pas dans le référentiel.
      const pg = error as { code?: string; constraint?: string };
      if (pg.code === '23503' && pg.constraint === 'fk_cv_skills_skill') {
        throw new RequestValidationError([
          { message: 'SKILL_NOT_FOUND', path: ['skills'] },
        ]);
      }
      throw error;
    }
  }

  // Profil complété = au moins 1 profil métier ET un CV (règle décidée avec toi, [À VÉRIFIER]).
  async completion(collaboratorId: string): Promise<ProfileCompletion> {
    const { hasJobProfile, hasCv } = await this.cvs.completion(collaboratorId);
    return { hasJobProfile, hasCv, complete: hasJobProfile && hasCv };
  }
}
