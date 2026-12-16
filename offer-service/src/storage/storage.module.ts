import { Global, Module } from '@nestjs/common';
import { FileStorage, LocalFileStorage } from './file-storage.js';

// @Global : le stockage est utilisable partout (fichiers, tâches, offres) sans import.
@Global()
@Module({
  // « Quand on demande FileStorage, donne LocalFileStorage. »
  providers: [{ provide: FileStorage, useClass: LocalFileStorage }],
  exports: [FileStorage],
})
export class StorageModule {}
