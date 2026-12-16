import { ApiProperty } from '@nestjs/swagger';
import type { CollaboratorCard } from '../collaborators.repository.js';

// Une carte « postulant » (US-46). Jamais l'email ni le téléphone.
export class CollaboratorCardDto {
  @ApiProperty({ format: 'uuid' }) userId!: string;
  @ApiProperty() firstName!: string;
  @ApiProperty() lastName!: string;
  @ApiProperty({ nullable: true, type: String }) title!: string | null;
  @ApiProperty({ nullable: true, type: String }) biographyExcerpt!:
    string | null;
  @ApiProperty({ type: String, isArray: true, format: 'uuid' })
  skillIds!: string[];
  @ApiProperty({ example: 1 }) matchingSkills!: number;
  // Les avis et les tâches clôturées n'existent pas encore : toujours null pour l'instant.
  @ApiProperty({ nullable: true, type: Number, example: null }) averageRating!:
    number | null;
  @ApiProperty({ nullable: true, type: Number, example: null }) reviewCount!:
    number | null;
  @ApiProperty({ nullable: true, type: Number, example: null })
  completedTasks!: number | null;
}

export class CollaboratorPageDto {
  @ApiProperty({ type: CollaboratorCardDto, isArray: true })
  items!: CollaboratorCardDto[];
  @ApiProperty({ example: 1 }) page!: number;
  @ApiProperty({ example: 10 }) pageSize!: number;
  @ApiProperty({ example: 3 }) total!: number;
  @ApiProperty({ example: false }) hasMore!: boolean;
}

export function toCollaboratorCard(
  card: CollaboratorCard,
): CollaboratorCardDto {
  return {
    userId: card.userId,
    firstName: card.firstName,
    lastName: card.lastName,
    title: card.title,
    biographyExcerpt: card.biographyExcerpt,
    skillIds: card.skillIds,
    matchingSkills: card.matchingSkills,
    averageRating: null,
    reviewCount: null,
    completedTasks: null,
  };
}
