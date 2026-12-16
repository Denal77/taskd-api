// Décorateur Swagger
import { ApiProperty } from '@nestjs/swagger';
// Type métier
import type { JobProfile } from '../job-profile.types.js';

// Ce que l'API renvoie pour un profil métier
export class JobProfileResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ example: 'Développeur web' }) title!: string;
  // 1 = titre affiché sous le nom sur le profil public (US-07)
  @ApiProperty({ example: 1, minimum: 1, maximum: 5 }) rank!: number;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
}

// Convertit un profil métier en réponse publique, champ par champ
export function toJobProfileResponse(
  profile: JobProfile,
): JobProfileResponseDto {
  return {
    id: profile.id,
    title: profile.title,
    rank: profile.rank,
    createdAt: profile.createdAt,
  };
}