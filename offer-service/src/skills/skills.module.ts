import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { SkillsController } from './skills.controller.js';
import { SkillsRepository } from './skills.repository.js';

// Le référentiel de compétences, en lecture seule pour l'instant.
@Module({
  imports: [AuthModule],
  controllers: [SkillsController],
  providers: [SkillsRepository],
})
export class SkillsModule {}
