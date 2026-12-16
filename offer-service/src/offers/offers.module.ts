import { Module } from '@nestjs/common';
// AuthModule fournit les deux vigiles et le client d'identity-service.
import { AuthModule } from '../auth/auth.module.js';
import { SelectionsModule } from '../selections/selections.module.js';
import { OffersController } from './offers.controller.js';
import { OffersRepository } from './offers.repository.js';
import { OffersService } from './offers.service.js';

// Le module des offres : contrôleur (HTTP) → service (règles) → repository (SQL).
@Module({
  imports: [AuthModule, SelectionsModule],
  controllers: [OffersController],
  providers: [OffersService, OffersRepository],
})
export class OffersModule {}
