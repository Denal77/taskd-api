// Décorateur qui déclare un module
import { Module } from '@nestjs/common';
// AuthModule exporte SessionAuthGuard et RolesGuard (tâches 3 et 4)
import { AuthModule } from '../auth/auth.module.js';
import { JobProfilesController } from './job-profiles.controller.js';
import { JobProfilesRepository } from './job-profiles.repository.js';
import { JobProfilesService } from './job-profiles.service.js';

// Tout ce qui concerne les profils métier du collaborateur (US-07)
@Module({
  imports: [AuthModule],
  controllers: [JobProfilesController],
  providers: [JobProfilesService, JobProfilesRepository],
})
export class JobProfilesModule {}