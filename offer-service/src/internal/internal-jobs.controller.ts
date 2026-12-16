import {
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
// Cache la route dans Swagger : elle ne fait pas partie de l'API publique.
import { ApiExcludeController } from '@nestjs/swagger';
import { SelectionExpiryService } from '../selections/selection-expiry.service.js';
import { ServiceTokenGuard } from './service-token.guard.js';

@ApiExcludeController()
// POST /internal/jobs/expire-selections : prête pour une tâche planifiée (cron) plus tard.
@Controller('internal/jobs')
@UseGuards(ServiceTokenGuard)
export class InternalJobsController {
  constructor(private readonly expiry: SelectionExpiryService) {}

  @Post('expire-selections')
  @HttpCode(HttpStatus.OK)
  async expireSelections(): Promise<{ expired: number }> {
    return { expired: await this.expiry.expire() };
  }
}
