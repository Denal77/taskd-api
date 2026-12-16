import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { SelectionsModule } from '../selections/selections.module.js';
import { TasksController } from './tasks.controller.js';
import { TasksRepository } from './tasks.repository.js';
import { TasksService } from './tasks.service.js';

// Le module des tâches : contrôleur → service → repository.
@Module({
  imports: [AuthModule, SelectionsModule],
  controllers: [TasksController],
  providers: [TasksService, TasksRepository],
  // Les pièces jointes (5c) réutilisent la vérification « tâche en brouillon ».
  exports: [TasksService],
})
export class TasksModule {}
