import type { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import type { Env } from '../config/env.schema.js';
import { DownloadLinkSigner } from './download-link.signer.js';

const config = {
  getOrThrow: () => 'test-only-file-url-secret-0123456789-abcdef',
} as unknown as ConfigService<Env, true>;
const signer = new DownloadLinkSigner(config);
const fileId = '11111111-1111-4111-8111-111111111111';

// Extrait expires et signature d'un lien.
function parse(url: string): { expires: number; signature: string } {
  const params = new URL(url, 'http://x').searchParams;
  return {
    expires: Number(params.get('expires')),
    signature: params.get('signature')!,
  };
}

describe('DownloadLinkSigner', () => {
  const now = new Date('2026-12-09T10:00:00Z');

  it('produit un lien valable 15 minutes', () => {
    const link = signer.sign(fileId, now);
    expect(link.expiresAt.toISOString()).toBe('2026-12-09T10:15:00.000Z');
    const { expires, signature } = parse(link.url);
    expect(signer.verify(fileId, expires, signature, now)).toBe(true);
  });

  it('refuse un lien expiré', () => {
    const { expires, signature } = parse(signer.sign(fileId, now).url);
    expect(
      signer.verify(
        fileId,
        expires,
        signature,
        new Date('2026-12-09T10:16:00Z'),
      ),
    ).toBe(false);
  });

  it('refuse un lien prolongé à la main, ou utilisé pour un autre fichier', () => {
    const { expires, signature } = parse(signer.sign(fileId, now).url);
    expect(signer.verify(fileId, expires + 3600, signature, now)).toBe(false);
    expect(
      signer.verify(
        '22222222-2222-4222-8222-222222222222',
        expires,
        signature,
        now,
      ),
    ).toBe(false);
  });
});
