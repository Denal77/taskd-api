import { readdir } from 'node:fs/promises';
import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from './helpers/test-app.js';
import { FakeIdentityClient } from './helpers/fake-identity.client.js';
import {
  daysFromNow,
  getPool,
  insertSkills,
  insertTask,
  insertUser,
  resetDatabase,
  resetStorage,
} from './helpers/database.js';

// De vrais débuts de fichiers (« nombres magiques »), suivis de contenu quelconque.
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('fake png body'),
]);
const PDF = Buffer.from('%PDF-1.7\nfake pdf body');
const EXE = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]);

// Compte les fichiers réellement présents sur le disque de test.
async function storedFiles(): Promise<number> {
  try {
    const entries = await readdir('storage-test', {
      recursive: true,
      withFileTypes: true,
    });
    return entries.filter((entry) => entry.isFile()).length;
  } catch {
    return 0;
  }
}

describe('Files (e2e)', () => {
  let app: INestApplication<App>;
  let pool: Pool;
  const identity = new FakeIdentityClient();
  const asDelegator = 'taskd_session=delegator-token';
  const asOtherDelegator = 'taskd_session=other-token';
  let offerId: string;
  let taskId: string;

  const filesUrl = () => `/api/v1/me/offers/${offerId}/tasks/${taskId}/files`;

  function upload(content: Buffer, name: string, cookie = asDelegator) {
    return request(app.getHttpServer())
      .post(filesUrl())
      .set('Cookie', cookie)
      .attach('file', content, name);
  }

  beforeAll(async () => {
    app = await createTestApp(identity);
    pool = getPool(app);
  });

  beforeEach(async () => {
    await resetDatabase(pool);
    await resetStorage();
    identity.clear();
    const delegatorId = await insertUser(pool, { delegator: true });
    const otherId = await insertUser(pool, { delegator: true });
    identity.register('delegator-token', {
      id: delegatorId,
      roles: ['delegator'],
    });
    identity.register('other-token', { id: otherId, roles: ['delegator'] });
    const [skillId] = await insertSkills(pool, ['Design graphique']);
    const offer = await request(app.getHttpServer())
      .post('/api/v1/me/offers')
      .set('Cookie', asDelegator)
      .send({
        name: 'Refonte du site vitrine',
        budget: { min: 50000, max: 100000 },
      })
      .expect(201);
    offerId = (offer.body as { id: string }).id;
    const task = await request(app.getHttpServer())
      .post(`/api/v1/me/offers/${offerId}/tasks`)
      .set('Cookie', asDelegator)
      .send({
        name: 'Maquette de la page d’accueil',
        description:
          'Réaliser la maquette complète de la page d’accueil du site.',
        deadline: daysFromNow(7),
        skillIds: [skillId],
        requiredLevel: 'beginner',
        budget: { min: 30000, max: 60000 },
      })
      .expect(201);
    taskId = (task.body as { id: string }).id;
  });

  afterAll(async () => {
    await resetStorage();
    await app.close();
  });

  describe('POST /files', () => {
    it('201 enregistre le fichier sous un nom régénéré, hors de la base', async () => {
      const res = await upload(PDF, 'Cahier des charges.pdf').expect(201);
      expect(res.body).toMatchObject({
        name: 'Cahier des charges.pdf',
        type: 'pdf',
        size: PDF.length,
      });
      // Le chemin de stockage n'est jamais renvoyé au client.
      expect(res.body.path).toBeUndefined();
      const { rows } = await pool.query('SELECT path FROM offer.files');
      expect(rows[0].path).toMatch(
        new RegExp(`^tasks/${taskId}/[0-9a-f-]{36}\\.pdf$`),
      );
      expect(await storedFiles()).toBe(1);
    });

    it('garde les accents du nom de fichier', async () => {
      const res = await upload(PNG, 'résumé été.png').expect(201);
      expect(res.body.name).toBe('résumé été.png');
    });

    it('415 si le contenu n’est pas un format accepté, même nommé .pdf', async () => {
      const res = await upload(EXE, 'facture.pdf').expect(415);
      expect(res.body.code).toBe('FILE_TYPE_NOT_ALLOWED');
      expect(await storedFiles()).toBe(0);
    });

    it('415 si l’extension ne correspond pas au contenu', async () => {
      const res = await upload(PNG, 'photo.pdf').expect(415);
      expect(res.body.code).toBe('FILE_TYPE_NOT_ALLOWED');
    });

    it('400 FILE_REQUIRED sans fichier', async () => {
      const res = await request(app.getHttpServer())
        .post(filesUrl())
        .set('Cookie', asDelegator)
        .field('nothing', 'here')
        .expect(400);
      expect(res.body.code).toBe('FILE_REQUIRED');
    });

    it('413 FILE_TOO_LARGE au-delà de 30 Mo', async () => {
      const big = Buffer.concat([PDF, Buffer.alloc(30 * 1024 * 1024)]);
      const res = await upload(big, 'enorme.pdf').expect(413);
      expect(res.body.code).toBe('FILE_TOO_LARGE');
      expect(await storedFiles()).toBe(0);
    });

    it('409 TASK_FILE_LIMIT_REACHED au 11e fichier', async () => {
      for (let i = 1; i <= 10; i++) {
        await upload(PDF, `document-${i}.pdf`).expect(201);
      }
      const res = await upload(PDF, 'document-11.pdf').expect(409);
      expect(res.body.code).toBe('TASK_FILE_LIMIT_REACHED');
      expect(await storedFiles()).toBe(10);
    });

    it('409 TASK_NOT_DRAFT sur une tâche publiée', async () => {
      taskId = await insertTask(pool, offerId, 'published');
      const res = await upload(PDF, 'doc.pdf').expect(409);
      expect(res.body.code).toBe('TASK_NOT_DRAFT');
    });

    it('404 sur la tâche d’un autre délégueur', async () => {
      await upload(PDF, 'doc.pdf', asOtherDelegator).expect(404);
      expect(await storedFiles()).toBe(0);
    });
  });

  describe('GET et DELETE /files', () => {
    it('liste les pièces jointes dans l’ordre d’ajout', async () => {
      await upload(PDF, 'a.pdf').expect(201);
      await upload(PNG, 'b.png').expect(201);
      const res = await request(app.getHttpServer())
        .get(filesUrl())
        .set('Cookie', asDelegator)
        .expect(200);
      expect(res.body.map((f: { name: string }) => f.name)).toEqual([
        'a.pdf',
        'b.png',
      ]);
    });

    it('204 la croix retire le fichier de la base ET du disque', async () => {
      const file = await upload(PDF, 'a.pdf').expect(201);
      await request(app.getHttpServer())
        .delete(`${filesUrl()}/${file.body.id}`)
        .set('Cookie', asDelegator)
        .expect(204);
      const { rowCount } = await pool.query('SELECT 1 FROM offer.files');
      expect(rowCount).toBe(0);
      expect(await storedFiles()).toBe(0);
    });

    it('supprimer la tâche ou l’offre efface aussi les fichiers du disque', async () => {
      await upload(PDF, 'a.pdf').expect(201);
      await request(app.getHttpServer())
        .delete(`/api/v1/me/offers/${offerId}/tasks/${taskId}`)
        .set('Cookie', asDelegator)
        .expect(204);
      expect(await storedFiles()).toBe(0);
    });

    it('supprimer l’offre efface aussi les fichiers de ses tâches', async () => {
      await upload(PDF, 'a.pdf').expect(201);
      await request(app.getHttpServer())
        .delete(`/api/v1/me/offers/${offerId}`)
        .set('Cookie', asDelegator)
        .expect(204);
      expect(await storedFiles()).toBe(0);
    });
  });

  describe('Lien de téléchargement', () => {
    it('le lien télécharge le fichier, avec son nom et son type', async () => {
      const file = await upload(PDF, 'Cahier été.pdf').expect(201);
      const link = await request(app.getHttpServer())
        .get(`${filesUrl()}/${file.body.id}/link`)
        .set('Cookie', asDelegator)
        .expect(200);
      expect(link.body.url).toMatch(
        /^\/api\/v1\/files\/.+\/download\?expires=\d+&signature=[0-9a-f]{64}$/,
      );

      const res = await request(app.getHttpServer())
        .get(link.body.url)
        .set('Cookie', asDelegator)
        .buffer(true)
        .expect(200);
      expect(res.headers['content-type']).toBe('application/pdf');
      expect(res.headers['content-disposition']).toBe(
        `attachment; filename*=UTF-8''${encodeURIComponent('Cahier été.pdf')}`,
      );
      expect(Buffer.from(res.body as Buffer).equals(PDF)).toBe(true);
    });

    it('401 sans session, même avec un lien valable', async () => {
      const file = await upload(PDF, 'a.pdf').expect(201);
      const link = await request(app.getHttpServer())
        .get(`${filesUrl()}/${file.body.id}/link`)
        .set('Cookie', asDelegator)
        .expect(200);
      await request(app.getHttpServer()).get(link.body.url).expect(401);
    });

    it('403 si la signature est modifiée', async () => {
      const file = await upload(PDF, 'a.pdf').expect(201);
      const link = await request(app.getHttpServer())
        .get(`${filesUrl()}/${file.body.id}/link`)
        .set('Cookie', asDelegator)
        .expect(200);
      const tampered = (link.body.url as string).replace(
        /signature=./,
        'signature=0',
      );
      const res = await request(app.getHttpServer())
        .get(tampered)
        .set('Cookie', asDelegator)
        .expect(403);
      expect(res.body.code).toBe('DOWNLOAD_LINK_INVALID');
    });

    it('404 : un autre délégueur ne peut pas obtenir de lien', async () => {
      const file = await upload(PDF, 'a.pdf').expect(201);
      await request(app.getHttpServer())
        .get(`${filesUrl()}/${file.body.id}/link`)
        .set('Cookie', asOtherDelegator)
        .expect(404);
    });
  });
});
