import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { SelectionsModule } from '../selections/selections.module.js';
import { ApplicationsController } from './applications.controller.js';
import { ApplicationsRepository } from './applications.repository.js';
import { ApplicationsService } from './applications.service.js';
import { CandidatesController } from './candidates.controller.js';
import { CandidatesRepository } from './candidates.repository.js';
import { CandidatesService } from './candidates.service.js';
import { SuggestionsController } from './suggestions.controller.js';
import { SuggestionsService } from './suggestions.service.js';

// Les candidatures : côté collaborateur (US-22) et côté délégueur (US-16, US-17, US-29).
@Module({
  imports: [AuthModule, SelectionsModule],
  controllers: [
    ApplicationsController,
    CandidatesController,
    SuggestionsController,
  ],
  providers: [
    ApplicationsService,
    ApplicationsRepository,
    CandidatesService,
    CandidatesRepository,
    SuggestionsService,
  ],
})
export class ApplicationsModule {}
