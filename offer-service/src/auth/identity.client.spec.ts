import type { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../config/env.schema.js';
import {
  IdentityUnavailableError,
  UnauthenticatedError,
} from './auth.errors.js';
import { IdentityClient } from './identity.client.js';

// Faux ConfigService : renvoie juste les deux valeurs utiles.
const config = {
  getOrThrow: (key: string) =>
    key === 'IDENTITY_SERVICE_URL'
      ? 'http://identity.local:3000'
      : 'test-only-internal-token-0123456789-abcdef',
} as unknown as ConfigService<Env, true>;

describe('IdentityClient', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('envoie le jeton de service et renvoie l’utilisateur', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ userId: 'u1', roles: ['delegator'] }), {
        status: 200,
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const user = await new IdentityClient(config).verifySession('abc');
    expect(user).toEqual({
      id: 'u1',
      roles: ['delegator'],
      profileCompleted: false,
    });
    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(url.toString()).toBe(
      'http://identity.local:3000/internal/sessions/verify',
    );
    expect((init.headers as Record<string, string>)['x-service-token']).toBe(
      'test-only-internal-token-0123456789-abcdef',
    );
    expect(init.body).toBe(JSON.stringify({ token: 'abc' }));
  });

  it('profileCompleted absent de la réponse → considéré comme false', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(
            JSON.stringify({ userId: 'u2', roles: ['collaborator'] }),
            { status: 200 },
          ),
        ),
    );
    const user = await new IdentityClient(config).verifySession('abc');
    expect(user.profileCompleted).toBe(false);
  });

  it('401 d’identity → UnauthenticatedError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(null, { status: 401 })),
    );
    await expect(
      new IdentityClient(config).verifySession('abc'),
    ).rejects.toBeInstanceOf(UnauthenticatedError);
  });

  it('500 d’identity → IdentityUnavailableError (503)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(null, { status: 500 })),
    );
    await expect(
      new IdentityClient(config).verifySession('abc'),
    ).rejects.toBeInstanceOf(IdentityUnavailableError);
  });

  it('réseau coupé → IdentityUnavailableError (503)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new TypeError('fetch failed')),
    );
    await expect(
      new IdentityClient(config).verifySession('abc'),
    ).rejects.toBeInstanceOf(IdentityUnavailableError);
  });

  it('getUserSummaries : un seul appel avec tous les identifiants', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          users: [
            {
              userId: 'u1',
              firstName: 'Ruth',
              lastName: 'Akpovi',
              title: null,
              biographyExcerpt: null,
            },
          ],
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const users = await new IdentityClient(config).getUserSummaries([
      'u1',
      'u2',
    ]);
    expect(users).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(url.toString()).toBe(
      'http://identity.local:3000/internal/users/summaries',
    );
    expect(init.body).toBe(JSON.stringify({ userIds: ['u1', 'u2'] }));
  });

  it('getUserSummaries : liste vide → aucun appel', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(await new IdentityClient(config).getUserSummaries([])).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
