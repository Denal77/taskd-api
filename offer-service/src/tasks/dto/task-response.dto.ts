import { ApiProperty } from '@nestjs/swagger';
import {
  REQUIRED_LEVELS,
  TASK_STATUSES,
  type RequiredLevel,
  type Task,
  type TaskStatus,
  type TaskWithWarnings,
} from '../task.types.js';

export class TaskSkillDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ example: 'Développement web' }) name!: string;
}

export class TaskBudgetDto {
  @ApiProperty({ example: 'XOF' }) currency!: string;
  @ApiProperty({ example: 30000 }) min!: number;
  @ApiProperty({ example: 60000 }) max!: number;
}

// Une tâche.
export class TaskResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) offerId!: string;
  @ApiProperty() name!: string;
  @ApiProperty() description!: string;
  @ApiProperty({ type: String, format: 'date-time' }) deadline!: Date;
  @ApiProperty({ enum: TASK_STATUSES }) status!: TaskStatus;
  @ApiProperty({ enum: REQUIRED_LEVELS }) requiredLevel!: RequiredLevel;
  @ApiProperty({ type: TaskBudgetDto }) budget!: TaskBudgetDto;
  @ApiProperty({ example: 1 }) placesCount!: number;
  @ApiProperty({ type: TaskSkillDto, isArray: true }) skills!: TaskSkillDto[];
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
}

// Une tâche + avertissements non bloquants (US-13).
export class TaskWithWarningsResponseDto extends TaskResponseDto {
  @ApiProperty({ type: String, isArray: true, example: [] })
  warnings!: string[];
}

export function toTaskResponse(task: Task): TaskResponseDto {
  return {
    id: task.id,
    offerId: task.offerId,
    name: task.name,
    description: task.description,
    deadline: task.deadline,
    status: task.status,
    requiredLevel: task.requiredLevel,
    budget: {
      currency: task.currency,
      min: task.minBudget,
      max: task.maxBudget,
    },
    placesCount: task.placesCount,
    skills: task.skills,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
  };
}

export function toTaskWithWarningsResponse(
  result: TaskWithWarnings,
): TaskWithWarningsResponseDto {
  // Object.assign copie les champs de la tâche puis ajoute les avertissements.
  return Object.assign(toTaskResponse(result.task), {
    warnings: result.warnings,
  });
}
