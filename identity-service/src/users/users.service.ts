// Décorateur qui rend la classe injectable
import { Injectable } from '@nestjs/common';
// Données validées reçues du contrôleur
import type { CreateUserDto } from './dto/create-user.dto.js';
// Outil de hachage
import { PasswordHasher } from './password-hasher.js';
// Accès à la base
import { UsersRepository } from './users.repository.js';
// Type métier
import type { User } from './user.types.js';

// Le service porte les règles métier. Il ne connaît ni HTTP, ni SQL
@Injectable()
export class UsersService {
  // Injection par la classe : Nest reconnaît le type et fournit l'objet
  constructor(
    private readonly users: UsersRepository,
    private readonly passwordHasher: PasswordHasher,
  ) {}

  async register(input: CreateUserDto): Promise<User> {
    // Règle US-03 : le mot de passe est stocké haché, jamais en clair
    const passwordHash = await this.passwordHasher.hash(input.password);
    // On transmet tout SAUF le mot de passe en clair, qui ne descend jamais jusqu'au SQL
    return this.users.create({
      lastName: input.lastName,
      firstName: input.firstName,
      profession: input.profession,
      phoneNumber: input.phoneNumber,
      email: input.email,
      passwordHash,
      // Rôle choisi dans le formulaire
      role: input.role,
    });
  }
}