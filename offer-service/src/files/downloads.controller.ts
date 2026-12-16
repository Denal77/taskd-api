import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiProduces,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { z } from 'zod';
import { SESSION_COOKIE } from '../auth/auth.constants.js';
import { SessionAuthGuard } from '../auth/session-auth.guard.js';
import { MIME_TYPES } from './file.types.js';
import { FilesService } from './files.service.js';

// Paramètres d'un lien signé.
const downloadQuerySchema = z.strictObject(
  {
    expires: z.coerce
      .number({ error: 'LINK_INVALID' })
      .int({ error: 'LINK_INVALID' }),
    // HMAC-SHA256 en hexadécimal : exactement 64 caractères 0-9 a-f.
    signature: z.string().regex(/^[0-9a-f]{64}$/, { error: 'LINK_INVALID' }),
  },
  { error: 'UNKNOWN_FIELD' },
);
type DownloadQuery = z.output<typeof downloadQuerySchema>;

@ApiTags('files')
@ApiCookieAuth(SESSION_COOKIE)
@Controller('files')
// US-12 : téléchargeable seulement par un utilisateur CONNECTÉ, ET avec un lien valable.
@UseGuards(SessionAuthGuard)
export class DownloadsController {
  constructor(private readonly files: FilesService) {}

  @Get(':fileId/download')
  @ApiProduces('application/octet-stream')
  @ApiOkResponse({ description: 'The file content' })
  @ApiUnauthorizedResponse({ description: 'Not signed in' })
  @ApiForbiddenResponse({
    description: 'DOWNLOAD_LINK_INVALID (wrong or expired)',
  })
  @ApiNotFoundResponse({ description: 'FILE_NOT_FOUND' })
  async download(
    @Param('fileId', ParseUUIDPipe) fileId: string,
    @Query({ schema: downloadQuerySchema }) query: DownloadQuery,
  ): Promise<StreamableFile> {
    const { file, stream } = await this.files.openWithLink(
      fileId,
      query.expires,
      query.signature,
    );
    // StreamableFile envoie le fichier par morceaux, avec les bons en-têtes.
    return new StreamableFile(stream, {
      type: MIME_TYPES[file.type],
      length: file.size,
      // « attachment » : le navigateur télécharge au lieu d'afficher (pas d'exécution de contenu).
      // filename* : le nom en UTF-8 encodé, accents compris.
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    });
  }
}
