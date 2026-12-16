import { ApiProperty } from '@nestjs/swagger';
import {
  APPLICATION_STATUSES,
  type ApplicationStatus,
} from '../../applications/application.types.js';
import { FILE_TYPES, type FileType } from '../../files/file.types.js';
import { REQUIRED_LEVELS, type RequiredLevel } from '../../tasks/task.types.js';
import type { PublicTaskView } from '../browse.service.js';

export class PublicSkillDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
}

export class PublicBudgetDto {
  @ApiProperty({ example: 'XOF' }) currency!: string;
  @ApiProperty({ example: 30000 }) min!: number;
  @ApiProperty({ example: 60000 }) max!: number;
}

export class PublicDelegatorDto {
  @ApiProperty() firstName!: string;
  @ApiProperty() lastName!: string;
  // Les avis n'existent pas encore (US-21 « Notes et avis ») : toujours null pour l'instant.
  @ApiProperty({ nullable: true, type: Number, example: null }) averageRating!:
    number | null;
  @ApiProperty({ nullable: true, type: Number, example: null }) reviewCount!:
    number | null;
}

// Une carte de tâche (US-20).
export class PublicTaskCardDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  // Aucune image dans la base : toujours null pour l'instant. [À VÉRIFIER]
  @ApiProperty({ nullable: true, type: String, example: null }) imageUrl!:
    string | null;
  @ApiProperty({ description: 'Tronquée à 200 caractères sur une carte' })
  description!: string;
  @ApiProperty({ type: PublicSkillDto, isArray: true })
  skills!: PublicSkillDto[];
  @ApiProperty({ type: PublicBudgetDto }) budget!: PublicBudgetDto;
  @ApiProperty({ type: String, format: 'date-time' }) deadline!: Date;
  @ApiProperty({ enum: REQUIRED_LEVELS }) requiredLevel!: RequiredLevel;
  @ApiProperty({ example: 1 }) placesLeft!: number;
  @ApiProperty({ format: 'uuid' }) offerId!: string;
  @ApiProperty() offerName!: string;
  @ApiProperty({ type: PublicDelegatorDto, nullable: true })
  delegator!: PublicDelegatorDto | null;
  // Statut de MA candidature ; non null → le bouton affiche « Candidature envoyée » (US-20).
  @ApiProperty({ enum: APPLICATION_STATUSES, nullable: true })
  myApplicationStatus!: ApplicationStatus | null;
}

export class PublicTaskPageDto {
  @ApiProperty({ type: PublicTaskCardDto, isArray: true })
  items!: PublicTaskCardDto[];
  @ApiProperty({ example: 1 }) page!: number;
  @ApiProperty({ example: 10 }) pageSize!: number;
  @ApiProperty({ example: 3 }) total!: number;
  @ApiProperty({ example: false }) hasMore!: boolean;
}

export class PublicFileDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: FILE_TYPES }) type!: FileType;
  @ApiProperty({ example: 245760 }) size!: number;
}

export class PublicQuizDto {
  @ApiProperty() hasQuiz!: boolean;
  @ApiProperty({ example: 0 }) questionCount!: number;
}

// Le détail d'une tâche (US-21).
export class PublicTaskDetailDto extends PublicTaskCardDto {
  @ApiProperty({ type: PublicFileDto, isArray: true }) files!: PublicFileDto[];
  @ApiProperty({ type: PublicQuizDto }) quiz!: PublicQuizDto;
  // Peut-on encore postuler ? (tâche ouverte, deadline future, place libre, pas déjà candidat)
  @ApiProperty() canApply!: boolean;
}

export function toPublicTaskCard(view: PublicTaskView): PublicTaskCardDto {
  const { task, delegator } = view;
  return {
    id: task.id,
    name: task.name,
    imageUrl: null,
    description: task.description,
    skills: task.skills,
    budget: {
      currency: task.currency,
      min: task.minBudget,
      max: task.maxBudget,
    },
    deadline: task.deadline,
    requiredLevel: task.requiredLevel,
    placesLeft: task.placesLeft,
    offerId: task.offerId,
    offerName: task.offerName,
    delegator: delegator
      ? { ...delegator, averageRating: null, reviewCount: null }
      : null,
    myApplicationStatus: task.myApplicationStatus,
  };
}
