import { ApiProperty } from '@nestjs/swagger';
import {
  APPLICATION_STATUSES,
  type ApplicationStatus,
  type ApplicationView,
} from '../application.types.js';

export class ApplicationDelegatorDto {
  @ApiProperty() firstName!: string;
  @ApiProperty() lastName!: string;
}

export class ApplicationTaskDto {
  @ApiProperty() name!: string;
  @ApiProperty({ type: String, format: 'date-time' }) deadline!: Date;
  @ApiProperty({ format: 'uuid' }) offerId!: string;
  @ApiProperty() offerName!: string;
  // Nom du délégueur : affiché dans la modale « Félicitation » (US-18).
  @ApiProperty({ type: ApplicationDelegatorDto, nullable: true })
  delegator!: ApplicationDelegatorDto | null;
}

// Une candidature vue par le collaborateur.
export class ApplicationResponseDto {
  @ApiProperty({ format: 'uuid' }) taskId!: string;
  @ApiProperty({ nullable: true, type: String }) motivationMessage!:
    string | null;
  @ApiProperty({ enum: APPLICATION_STATUSES }) status!: ApplicationStatus;
  @ApiProperty({ type: String, format: 'date-time' }) appliedAt!: Date;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  withdrawnAt!: Date | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  decidedAt!: Date | null;
  // Montant convenu, rempli quand la candidature est retenue (US-29).
  @ApiProperty({ nullable: true, type: Number, example: 45000 })
  agreedAmount!: number | null;
  // Date de la réponse du collaborateur à la sélection (US-18).
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  respondedAt!: Date | null;
  // Date limite pour répondre à la sélection, null si aucune réponse n'est attendue.
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  respondBefore!: Date | null;
  @ApiProperty({ type: ApplicationTaskDto }) task!: ApplicationTaskDto;
}

export function toApplicationResponse(
  view: ApplicationView,
  responseHours: number,
): ApplicationResponseDto {
  const { application, delegator } = view;
  // Une réponse est attendue : retenue, pas encore répondue.
  const waiting =
    application.status === 'selected' &&
    application.respondedAt === null &&
    application.decidedAt !== null;
  return {
    taskId: application.taskId,
    motivationMessage: application.motivationMessage,
    status: application.status,
    appliedAt: application.appliedAt,
    withdrawnAt: application.withdrawnAt,
    decidedAt: application.decidedAt,
    agreedAmount: application.agreedAmount,
    respondedAt: application.respondedAt,
    respondBefore: waiting
      ? new Date(application.decidedAt!.getTime() + responseHours * 3_600_000)
      : null,
    task: {
      name: application.task.name,
      deadline: application.task.deadline,
      offerId: application.task.offerId,
      offerName: application.task.offerName,
      delegator,
    },
  };
}
