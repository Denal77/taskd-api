// Décorateur qui déclare un module.
import { Module } from '@nestjs/common';
// AuthModule exporte AuthService.
import { AuthModule } from '../auth/auth.module.js';
// CvModule exporte CvService (calcul du profil complété).
import { CvModule } from '../cv/cv.module.js';
import { CollaboratorsModule } from '../collaborators/collaborators.module.js';
import { InternalCollaboratorsController } from './internal-collaborators.controller.js';
import { InternalSessionsController } from './internal-sessions.controller.js';
import { InternalUsersController } from './internal-users.controller.js';
import { UserSummariesRepository } from './user-summaries.repository.js';
import { ServiceTokenGuard } from './service-token.guard.js';

// Routes réservées aux autres services TaskD (CDC §8.2 : « API interne /internal/… avec un jeton de service »).
@Module({
  imports: [AuthModule, CvModule, CollaboratorsModule],
  controllers: [
    InternalSessionsController,
    InternalUsersController,
    InternalCollaboratorsController,
  ],
  providers: [ServiceTokenGuard, UserSummariesRepository],
})
export class InternalModule {}
