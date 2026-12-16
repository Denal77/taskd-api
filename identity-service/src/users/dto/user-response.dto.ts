// Décorateur Swagger qui documente chaque champ de la réponse
import { ApiProperty } from '@nestjs/swagger';
// Type métier d'un utilisateur
import { ROLES, type Role, type User } from '../user.types.js';

// Ce que l'API renvoie : liste EXPLICITE des champs. Le hash du mot de passe n'y est pas
export class UserResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ example: 'Daniel' }) lastName!: string;
  @ApiProperty({ example: 'Pierre' }) firstName!: string;
  @ApiProperty({ example: 'Graphiste' }) profession!: string;
  @ApiProperty({ example: '+2290197000000' }) phoneNumber!: string;
  @ApiProperty({ example: 'david@example.com' }) email!: string;
  // Le front s'en sert pour afficher le menu du bon rôle (US-06).
  @ApiProperty({ enum: ROLES, isArray: true, example: ['delegator'] }) roles!: Role[];
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
}

// Convertit un User (objet métier) en réponse publique, champ par champ
export function toUserResponse(user: User): UserResponseDto {
  return {
    id: user.id,
    lastName: user.lastName,
    firstName: user.firstName,
    profession: user.profession,
    phoneNumber: user.phoneNumber,
    email: user.email,
    roles: user.roles,
    createdAt: user.createdAt,
  };
}