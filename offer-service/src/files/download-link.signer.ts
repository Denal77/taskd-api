import { createHmac, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import { DOWNLOAD_LINK_TTL_SECONDS } from './file.types.js';

// Fabrique et vérifie les liens de téléchargement signés (US-21 : valables 15 minutes).
// Principe : signature = HMAC(secret, "idDuFichier.dateDExpiration").
// Sans le secret, impossible de fabriquer une signature valable ou de prolonger un lien.
@Injectable()
export class DownloadLinkSigner {
  private readonly secret: string;

  constructor(config: ConfigService<Env, true>) {
    this.secret = config.getOrThrow('FILE_URL_SECRET', { infer: true });
  }

  // Lien relatif : le front y ajoute l'adresse du serveur.
  sign(fileId: string, now = new Date()): { url: string; expiresAt: Date } {
    // Date d'expiration en secondes depuis 1970 (format « timestamp Unix »).
    const expires =
      Math.floor(now.getTime() / 1000) + DOWNLOAD_LINK_TTL_SECONDS;
    const signature = this.signatureOf(fileId, expires);
    return {
      url: `/api/v1/files/${fileId}/download?expires=${expires}&signature=${signature}`,
      expiresAt: new Date(expires * 1000),
    };
  }

  // Vrai seulement si la signature correspond ET si le lien n'a pas expiré.
  verify(
    fileId: string,
    expires: number,
    signature: string,
    now = new Date(),
  ): boolean {
    if (expires * 1000 < now.getTime()) return false;
    const expected = Buffer.from(this.signatureOf(fileId, expires));
    const received = Buffer.from(signature);
    // timingSafeEqual : comparaison en temps constant (même raison que le jeton de service).
    return (
      expected.length === received.length && timingSafeEqual(expected, received)
    );
  }

  private signatureOf(fileId: string, expires: number): string {
    return createHmac('sha256', this.secret)
      .update(`${fileId}.${expires}`)
      .digest('hex');
  }
}
