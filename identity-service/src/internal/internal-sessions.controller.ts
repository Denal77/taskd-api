// Outils NestJS.
import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
// Cache la route dans Swagger : elle ne fait pas partie de l'API publique.
import { ApiExcludeController } from '@nestjs/swagger';
import { z } from 'zod';
// La vérification de session de la tâche 3 (signature, session ouverte, rôles relus en base).
import { AuthService } from '../auth/auth.service.js';
// Le calcul « profil complété » de la tâche 8 (au moins 1 profil métier ET un CV).
import { CvService } from '../cv/cv.service.js';
import type { Role } from '../users/user.types.js';
import { ServiceTokenGuard } from './service-token.guard.js';

// Corps attendu : le jeton de session (le contenu du cookie taskd_session), transmis par l'autre service.
const verifySchema = z.strictObject(
  { token: z.string({ error: 'TOKEN_REQUIRED' }).min(1).max(4096) },
  { error: 'UNKNOWN_FIELD' },
);
type VerifyDto = z.output<typeof verifySchema>;

// Ce que l'autre service reçoit : qui est connecté, avec quels rôles,
// et si son profil de collaborateur est complété (tâche 6, décision 2B).
interface VerifiedSession {
  userId: string;
  roles: Role[];
  // Toujours false pour un utilisateur qui n'est pas collaborateur.
  profileCompleted: boolean;
}

@ApiExcludeController()
// Route finale : POST /internal/sessions/verify (hors du préfixe /api/v1, voir configure-app.ts).
@Controller('internal/sessions')
@UseGuards(ServiceTokenGuard)
export class InternalSessionsController {
  constructor(
    private readonly auth: AuthService,
    private readonly cv: CvService,
  ) {}

  // 200 + { userId, roles, profileCompleted } si la session est valable ; 401 UNAUTHENTICATED sinon.
  @Post('verify')
  @HttpCode(HttpStatus.OK)
  async verify(
    @Body({ schema: verifySchema }) dto: VerifyDto,
  ): Promise<VerifiedSession> {
    const user = await this.auth.authenticate(dto.token);
    // Le calcul n'a de sens que pour un collaborateur : on évite la requête pour les autres.
    const profileCompleted = user.roles.includes('collaborator')
      ? (await this.cv.completion(user.id)).complete
      : false;
    return { userId: user.id, roles: user.roles, profileCompleted };
  }
}
