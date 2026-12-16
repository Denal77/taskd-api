import { Module } from '@nestjs/common';
import { SelectionExpiryService } from './selection-expiry.service.js';

// L'expiration des sélections sans réponse (US-18), partagée par les offres, les tâches et les candidatures.
@Module({
  providers: [SelectionExpiryService],
  exports: [SelectionExpiryService],
})
export class SelectionsModule {}
