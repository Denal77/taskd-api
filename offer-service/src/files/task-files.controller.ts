import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
// FileInterceptor lit un envoi « multipart/form-data » avec multer (inclus dans Nest).
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnsupportedMediaTypeResponse,
} from '@nestjs/swagger';
import { SESSION_COOKIE } from '../auth/auth.constants.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { SessionAuthGuard } from '../auth/session-auth.guard.js';
import {
  DownloadLinkResponseDto,
  FileResponseDto,
  toFileResponse,
} from './dto/file-response.dto.js';
import { MAX_FILE_SIZE } from './file.types.js';
import { FilesService } from './files.service.js';
import { UploadErrorsInterceptor } from './upload-errors.interceptor.js';

// Les deux champs dont on a besoin dans le fichier reçu par multer.
interface ReceivedFile {
  originalname: string;
  buffer: Buffer;
}

@ApiTags('files')
@ApiCookieAuth(SESSION_COOKIE)
@ApiUnauthorizedResponse({ description: 'Not signed in' })
@ApiForbiddenResponse({ description: 'Signed in, but not a delegator' })
// /api/v1/me/offers/:offerId/tasks/:taskId/files
@Controller('me/offers/:offerId/tasks/:taskId/files')
@UseGuards(SessionAuthGuard, RolesGuard)
@Roles('delegator')
export class TaskFilesController {
  constructor(private readonly files: FilesService) {}

  // US-12 : ajouter UNE pièce jointe (champ « file » du formulaire).
  @Post()
  @UseInterceptors(
    // Ordre : UploadErrorsInterceptor enveloppe FileInterceptor pour traduire ses erreurs 413.
    UploadErrorsInterceptor,
    FileInterceptor('file', {
      // Sans option « dest », multer garde le fichier EN MÉMOIRE : on lit ses premiers
      // octets avant de décider de l'enregistrer.
      // Multer coupe l'envoi au-delà de 30 Mo : un fichier géant ne remplit pas la mémoire.
      limits: { fileSize: MAX_FILE_SIZE, files: 1 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiCreatedResponse({ type: FileResponseDto })
  @ApiNotFoundResponse({ description: 'TASK_NOT_FOUND' })
  @ApiConflictResponse({
    description: 'TASK_NOT_DRAFT or TASK_FILE_LIMIT_REACHED',
  })
  @ApiPayloadTooLargeResponse({
    description: 'FILE_TOO_LARGE or TASK_FILES_TOO_LARGE',
  })
  @ApiUnsupportedMediaTypeResponse({ description: 'FILE_TYPE_NOT_ALLOWED' })
  async upload(
    @CurrentUser() user: AuthenticatedUser,
    @Param('offerId', ParseUUIDPipe) offerId: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @UploadedFile() file: ReceivedFile | undefined,
  ): Promise<FileResponseDto> {
    const saved = await this.files.upload(
      user.id,
      offerId,
      taskId,
      file && {
        originalName: decodeName(file.originalname),
        content: file.buffer,
      },
    );
    return toFileResponse(saved);
  }

  // Les pièces jointes de la tâche.
  @Get()
  @ApiOkResponse({ type: FileResponseDto, isArray: true })
  @ApiNotFoundResponse({ description: 'TASK_NOT_FOUND' })
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Param('offerId', ParseUUIDPipe) offerId: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
  ): Promise<FileResponseDto[]> {
    return (await this.files.list(user.id, offerId, taskId)).map(
      toFileResponse,
    );
  }

  // La croix : retire le fichier.
  @Delete(':fileId')
  @HttpCode(204)
  @ApiNoContentResponse({ description: 'File removed' })
  @ApiNotFoundResponse({ description: 'TASK_NOT_FOUND or FILE_NOT_FOUND' })
  @ApiConflictResponse({ description: 'TASK_NOT_DRAFT' })
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('offerId', ParseUUIDPipe) offerId: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Param('fileId', ParseUUIDPipe) fileId: string,
  ): Promise<void> {
    await this.files.remove(user.id, offerId, taskId, fileId);
  }

  // Un lien de téléchargement valable 15 minutes.
  @Get(':fileId/link')
  @ApiOkResponse({ type: DownloadLinkResponseDto })
  @ApiNotFoundResponse({ description: 'FILE_NOT_FOUND' })
  async link(
    @CurrentUser() user: AuthenticatedUser,
    @Param('offerId', ParseUUIDPipe) offerId: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Param('fileId', ParseUUIDPipe) fileId: string,
  ): Promise<DownloadLinkResponseDto> {
    return this.files.createLink(user.id, offerId, taskId, fileId);
  }
}

// Multer lit le nom du fichier en « latin1 » : « résumé.pdf » arriverait en « rÃ©sumÃ©.pdf ».
// On le relit en UTF-8, sauf s'il contient déjà des caractères hors latin1 (déjà correct).
function decodeName(name: string): string {
  // Un caractère au-delà de latin1 (code > 255) : le nom est déjà en UTF-8.
  for (const char of name) {
    if ((char.codePointAt(0) ?? 0) > 0xff) return name;
  }
  const decoded = Buffer.from(name, 'latin1').toString('utf8');
  // Caractère de remplacement (U+FFFD) : le décodage a échoué, on garde l'original.
  return decoded.includes(String.fromCodePoint(0xfffd)) ? name : decoded;
}
