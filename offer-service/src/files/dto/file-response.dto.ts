import { ApiProperty } from '@nestjs/swagger';
import { FILE_TYPES, type FileType, type TaskFile } from '../file.types.js';

// Une pièce jointe. Le chemin de stockage n'est JAMAIS renvoyé.
export class FileResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ example: 'cahier-des-charges.pdf' }) name!: string;
  @ApiProperty({ enum: FILE_TYPES }) type!: FileType;
  @ApiProperty({ example: 245760, description: 'Taille en octets' })
  size!: number;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
}

// Un lien de téléchargement temporaire.
export class DownloadLinkResponseDto {
  @ApiProperty({
    example: '/api/v1/files/<id>/download?expires=...&signature=...',
  })
  url!: string;
  @ApiProperty({ type: String, format: 'date-time' }) expiresAt!: Date;
}

export function toFileResponse(file: TaskFile): FileResponseDto {
  return {
    id: file.id,
    name: file.name,
    type: file.type,
    size: file.size,
    createdAt: file.createdAt,
  };
}
