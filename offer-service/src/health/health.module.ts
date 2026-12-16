// Décorateur qui déclare un module NestJS
import { Module } from '@nestjs/common';
// Le contrôleur de santé écrit juste à côté
import { HealthController } from './health.controller.js';

// Regroupe tout ce qui concerne la santé du service
@Module({
  // Contrôleurs (routes HTTP) de ce module
  controllers: [HealthController],
})
export class HealthModule {}
