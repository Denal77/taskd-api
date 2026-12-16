import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { CollaboratorsController } from './collaborators.controller.js';
import { CollaboratorsRepository } from './collaborators.repository.js';

// Recherche de postulants (US-46). Exporté : l'API interne s'en sert pour les suggestions.
@Module({
  imports: [AuthModule],
  controllers: [CollaboratorsController],
  providers: [CollaboratorsRepository],
  exports: [CollaboratorsRepository],
})
export class CollaboratorsModule {}
