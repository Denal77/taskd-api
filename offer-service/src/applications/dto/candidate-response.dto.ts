import { ApiProperty } from '@nestjs/swagger';
import { TASK_STATUSES, type TaskStatus } from '../../tasks/task.types.js';
import {
  APPLICATION_STATUSES,
  type ApplicationStatus,
} from '../application.types.js';
import type { Candidate, DecisionResult } from '../candidates.service.js';

// La carte du candidat (US-16).
export class CandidateCardDto {
  @ApiProperty() firstName!: string;
  @ApiProperty() lastName!: string;
  @ApiProperty({ nullable: true, type: String, example: 'Designer UI' })
  title!: string | null;
  @ApiProperty({ nullable: true, type: String }) biographyExcerpt!:
    string | null;
  // Les avis n'existent pas encore : toujours null pour l'instant.
  @ApiProperty({ nullable: true, type: Number, example: null })
  averageRating!: number | null;
  @ApiProperty({ nullable: true, type: Number, example: null })
  reviewCount!: number | null;
}

// Une candidature vue par le délégueur.
export class CandidateResponseDto {
  @ApiProperty({ format: 'uuid' }) collaboratorId!: string;
  @ApiProperty({ enum: APPLICATION_STATUSES }) status!: ApplicationStatus;
  @ApiProperty({ nullable: true, type: String }) motivationMessage!:
    string | null;
  @ApiProperty({ type: String, format: 'date-time' }) appliedAt!: Date;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  decidedAt!: Date | null;
  @ApiProperty({ nullable: true, type: Number, example: 45000 })
  agreedAmount!: number | null;
  @ApiProperty({ nullable: true, type: String }) rejectionReason!:
    string | null;
  // Quiz au lot 2 : toujours null pour l'instant (la jauge est masquée, US-16).
  @ApiProperty({ nullable: true, type: Number, example: null })
  quizScore!: number | null;
  @ApiProperty({ type: CandidateCardDto, nullable: true })
  candidate!: CandidateCardDto | null;
}

// Résultat d'une décision : la candidature + le nouveau statut de la tâche.
export class DecisionResponseDto extends CandidateResponseDto {
  @ApiProperty({ enum: TASK_STATUSES }) taskStatus!: TaskStatus;
}

export function toCandidateResponse(item: Candidate): CandidateResponseDto {
  const { application, candidate } = item;
  return {
    collaboratorId: application.collaboratorId,
    status: application.status,
    motivationMessage: application.motivationMessage,
    appliedAt: application.appliedAt,
    decidedAt: application.decidedAt,
    agreedAmount: application.agreedAmount,
    rejectionReason: application.rejectionReason,
    quizScore: null,
    candidate: candidate
      ? {
          firstName: candidate.firstName,
          lastName: candidate.lastName,
          title: candidate.title,
          biographyExcerpt: candidate.biographyExcerpt,
          averageRating: null,
          reviewCount: null,
        }
      : null,
  };
}

export function toDecisionResponse(
  result: DecisionResult,
): DecisionResponseDto {
  return Object.assign(toCandidateResponse(result), {
    taskStatus: result.taskStatus,
  });
}
