// Décorateur qui déclare un module
import { Module } from '@nestjs/common';
import { PasswordHasher } from './password-hasher.js';
import { UsersRepository } from './users.repository.js';
import { UsersService } from './users.service.js';

// Tout ce qui concerne les comptes utilisateurs
@Module({
  // Pas de contrôleur ici : UsersController est déclaré dans AuthModule
  // Les classes que Nest fabrique et injecte
  providers: [UsersService, UsersRepository, PasswordHasher],
  // Partagés avec AuthModule (connexion, tâche 3 ; inscription connectée, tâche 4)
  exports: [UsersService, UsersRepository, PasswordHasher],
})
export class UsersModule {}