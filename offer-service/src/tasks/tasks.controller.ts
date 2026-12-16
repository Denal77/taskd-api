import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { z } from 'zod';
import { SESSION_COOKIE } from '../auth/auth.constants.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { SessionAuthGuard } from '../auth/session-auth.guard.js';
import {
  createTaskSchema,
  updateTaskSchema,
  validateStep1Schema,
  type CreateTaskDto,
  type UpdateTaskDto,
  type ValidateStep1Dto,
} from './dto/task-input.dto.js';
import {
  TaskResponseDto,
  TaskWithWarningsResponseDto,
  toTaskResponse,
  toTaskWithWarningsResponse,
} from './dto/task-response.dto.js';
import { TasksService } from './tasks.service.js';

// Les schémas Zod traduits pour le formulaire Swagger.
const jsonSchema = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as object;

@ApiTags('tasks')
@ApiCookieAuth(SESSION_COOKIE)
@ApiUnauthorizedResponse({ description: 'Not signed in' })
@ApiForbiddenResponse({ description: 'Signed in, but not a delegator' })
@ApiServiceUnavailableResponse({ description: 'identity-service unreachable' })
// /api/v1/me/offers/:offerId/tasks : les tâches d'UNE de mes offres.
@Controller('me/offers/:offerId/tasks')
@UseGuards(SessionAuthGuard, RolesGuard)
@Roles('delegator')
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  // Étape 1 : « Suivant » vérifie sans enregistrer (décision A).
  @Post('validate-step1')
  @HttpCode(204)
  @ApiBody({ schema: jsonSchema(validateStep1Schema) })
  @ApiNoContentResponse({ description: 'Step 1 is valid' })
  @ApiBadRequestResponse({ description: 'Invalid fields' })
  @ApiNotFoundResponse({ description: 'OFFER_NOT_FOUND' })
  @ApiConflictResponse({ description: 'TASK_NAME_TAKEN' })
  async validateStep1(
    @CurrentUser() user: AuthenticatedUser,
    @Param('offerId', ParseUUIDPipe) offerId: string,
    @Body({ schema: validateStep1Schema }) dto: ValidateStep1Dto,
  ): Promise<void> {
    await this.tasks.validateStep1(user.id, offerId, dto);
  }

  // Étape 3 : crée la tâche en brouillon.
  @Post()
  @ApiBody({ schema: jsonSchema(createTaskSchema) })
  @ApiCreatedResponse({ type: TaskWithWarningsResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid fields or SKILL_NOT_FOUND' })
  @ApiNotFoundResponse({ description: 'OFFER_NOT_FOUND' })
  @ApiConflictResponse({
    description: 'TASK_NAME_TAKEN or OFFER_TASK_LIMIT_REACHED',
  })
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('offerId', ParseUUIDPipe) offerId: string,
    @Body({ schema: createTaskSchema }) dto: CreateTaskDto,
  ): Promise<TaskWithWarningsResponseDto> {
    return toTaskWithWarningsResponse(
      await this.tasks.create(user.id, offerId, dto),
    );
  }

  // Les tâches de l'offre.
  @Get()
  @ApiOkResponse({ type: TaskResponseDto, isArray: true })
  @ApiNotFoundResponse({ description: 'OFFER_NOT_FOUND' })
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Param('offerId', ParseUUIDPipe) offerId: string,
  ): Promise<TaskResponseDto[]> {
    return (await this.tasks.list(user.id, offerId)).map(toTaskResponse);
  }

  // Une tâche.
  @Get(':taskId')
  @ApiOkResponse({ type: TaskResponseDto })
  @ApiNotFoundResponse({ description: 'TASK_NOT_FOUND' })
  async get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('offerId', ParseUUIDPipe) offerId: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
  ): Promise<TaskResponseDto> {
    return toTaskResponse(await this.tasks.get(user.id, offerId, taskId));
  }

  // Modifie une tâche en brouillon.
  @Patch(':taskId')
  @ApiBody({ schema: jsonSchema(updateTaskSchema) })
  @ApiOkResponse({ type: TaskWithWarningsResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid fields or SKILL_NOT_FOUND' })
  @ApiNotFoundResponse({ description: 'TASK_NOT_FOUND' })
  @ApiConflictResponse({ description: 'TASK_NOT_DRAFT or TASK_NAME_TAKEN' })
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('offerId', ParseUUIDPipe) offerId: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Body({ schema: updateTaskSchema }) dto: UpdateTaskDto,
  ): Promise<TaskWithWarningsResponseDto> {
    return toTaskWithWarningsResponse(
      await this.tasks.update(user.id, offerId, taskId, dto),
    );
  }

  // Supprime une tâche en brouillon.
  @Delete(':taskId')
  @HttpCode(204)
  @ApiNoContentResponse({ description: 'Task deleted' })
  @ApiNotFoundResponse({ description: 'TASK_NOT_FOUND' })
  @ApiConflictResponse({ description: 'TASK_NOT_DRAFT' })
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('offerId', ParseUUIDPipe) offerId: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
  ): Promise<void> {
    await this.tasks.remove(user.id, offerId, taskId);
  }

  // Publie une tâche (« Terminer » de l'assistant).
  @Post(':taskId/publish')
  @HttpCode(200)
  @ApiOkResponse({ type: TaskResponseDto })
  @ApiNotFoundResponse({ description: 'TASK_NOT_FOUND' })
  @ApiConflictResponse({
    description: 'TASK_NOT_DRAFT or TASK_DEADLINE_PASSED',
  })
  async publish(
    @CurrentUser() user: AuthenticatedUser,
    @Param('offerId', ParseUUIDPipe) offerId: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
  ): Promise<TaskResponseDto> {
    return toTaskResponse(await this.tasks.publish(user.id, offerId, taskId));
  }
}
