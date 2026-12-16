// Décorateur qui déclare un module.
import { Module } from '@nestjs/common';
// AuthModule exporte SessionAuthGuard et RolesGuard.
import { AuthModule } from '../auth/auth.module.js';
import { CvController } from './cv.controller.js';
import { CvRepository } from './cv.repository.js';
import { CvService } from './cv.service.js';

// Tout ce qui concerne le CV du collaborateur (US-08) et la complétion de son profil.
@Module({
  imports: [AuthModule],
  controllers: [CvController],
  providers: [CvService, CvRepository],
  // L'API interne (tâche 6) réutilise le calcul « profil complété ».
  exports: [CvService],
})
export class CvModule {}
