import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { FilesModule } from '../files/files.module.js';
import { SelectionsModule } from '../selections/selections.module.js';
import { BrowseController } from './browse.controller.js';
import { BrowseRepository } from './browse.repository.js';
import { BrowseService } from './browse.service.js';

// Les tâches ouvertes vues par les collaborateurs (US-20, US-21).
@Module({
  imports: [AuthModule, FilesModule, SelectionsModule],
  controllers: [BrowseController],
  providers: [BrowseService, BrowseRepository],
})
export class BrowseModule {}
