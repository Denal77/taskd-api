import { Module } from '@nestjs/common';
import { SelectionsModule } from '../selections/selections.module.js';
import { InternalJobsController } from './internal-jobs.controller.js';
import { ServiceTokenGuard } from './service-token.guard.js';

// Routes réservées aux autres services TaskD (CDC §8.2), protégées par le jeton de service.
@Module({
  imports: [SelectionsModule],
  controllers: [InternalJobsController],
  providers: [ServiceTokenGuard],
})
export class InternalModule {}
