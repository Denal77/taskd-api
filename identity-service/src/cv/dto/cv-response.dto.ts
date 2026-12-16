// Décorateur Swagger.
import { ApiProperty } from '@nestjs/swagger';
// Types métier.
import type { Cv, Experience, ProfileCompletion } from '../cv.types.js';

// Une compétence du CV. Son nom s'obtient avec GET /api/v1/skills (offer-service).
export class CvSkillResponseDto {
  @ApiProperty({ format: 'uuid' }) skillId!: string;
  @ApiProperty({ example: 'Maquettes Figma pour sites vitrines' })
  function!: string;
}

// Une expérience dans la réponse.
export class ExperienceResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ example: 'Stage API chez Acme' }) name!: string;
  @ApiProperty({ example: '2025-01', description: 'AAAA-MM' }) start!: string;
  @ApiProperty({ example: null, nullable: true, type: String }) end!:
    string | null;
  // true quand il n'y a pas de date de fin : le front affiche « … – Aujourd'hui » (US-08).
  @ApiProperty({ example: true }) ongoing!: boolean;
  @ApiProperty({ nullable: true, type: String }) activity!: string | null;
}

// Le CV complet.
export class CvResponseDto {
  @ApiProperty({ example: 'Développeur fullstack' }) function!: string;
  @ApiProperty({ nullable: true, type: String }) biography!: string | null;
  @ApiProperty({ type: ExperienceResponseDto, isArray: true })
  experiences!: ExperienceResponseDto[];
  @ApiProperty({ type: CvSkillResponseDto, isArray: true })
  skills!: CvSkillResponseDto[];
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
}

// L'état de complétion du profil (bandeau « Profil incomplet », US-04).
export class ProfileCompletionResponseDto {
  @ApiProperty() hasJobProfile!: boolean;
  @ApiProperty() hasCv!: boolean;
  @ApiProperty() complete!: boolean;
}

// Convertit une expérience métier en réponse publique.
function toExperienceResponse(experience: Experience): ExperienceResponseDto {
  return {
    id: experience.id,
    name: experience.name,
    start: experience.start,
    end: experience.end,
    ongoing: experience.end === null,
    activity: experience.activity,
  };
}

// Convertit un CV métier en réponse publique.
export function toCvResponse(cv: Cv): CvResponseDto {
  return {
    function: cv.function,
    biography: cv.biography,
    experiences: cv.experiences.map(toExperienceResponse),
    skills: cv.skills.map((skill) => ({
      skillId: skill.skillId,
      function: skill.function,
    })),
    updatedAt: cv.updatedAt,
  };
}

// Recopie champ par champ, comme les autres DTO de sortie.
export function toProfileCompletionResponse(
  completion: ProfileCompletion,
): ProfileCompletionResponseDto {
  return {
    hasJobProfile: completion.hasJobProfile,
    hasCv: completion.hasCv,
    complete: completion.complete,
  };
}
