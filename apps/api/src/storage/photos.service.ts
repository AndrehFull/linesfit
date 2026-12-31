import { randomUUID } from 'node:crypto';
import { Injectable, Logger, NotFoundException, ServiceUnavailableException, type OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import type { PhotoView } from '@linesfit/contracts';
import { and, bodyScans, eq, isNotNull, storedObjects, type Database, type SQL } from '@linesfit/database';
import { safeErrorMessage } from '../common/safe-error.js';
import type { AuthUser } from '../common/types.js';
import { InjectDb } from '../database/database.module.js';
import { ObjectStorage, type StorageKind } from './object-storage.js';

type Row = typeof storedObjects.$inferSelect;

/** Fotos corporais. Nunca têm endereço público: só saem pela API, para o dono logado. */
@Injectable()
export class PhotosService implements OnApplicationBootstrap {
  private readonly logger = new Logger('Photos');
  constructor(@InjectDb() private readonly db: Database, private readonly storage: ObjectStorage) {}

  onApplicationBootstrap(): void { void this.moveToRemote(); }

  async save(user: AuthUser, scanId: string, photos: Array<{ view: PhotoView; data: Buffer }>): Promise<void> {
    for (const { view, data } of photos) {
      const objectKey = `photos/${user.tenantId}/${randomUUID()}.jpg`;
      const storage = this.storage.preferred;
      // linha antes do arquivo: se algo falhar no meio, ainda dá para achar e apagar
      await this.db.insert(storedObjects).values({ tenantId: user.tenantId, objectKey, purpose: 'body_photo', mimeType: 'image/jpeg', storage, view, bodyScanId: scanId });
      await this.storage.put(storage, objectKey, data, 'image/jpeg');
    }
  }

  async read(user: AuthUser, id: string): Promise<Buffer> {
    // a posse vem da avaliação: tenant e usuário
    const [row] = await this.db.select({ photo: storedObjects }).from(storedObjects).innerJoin(bodyScans, eq(bodyScans.id, storedObjects.bodyScanId))
      .where(and(eq(storedObjects.id, id), eq(storedObjects.tenantId, user.tenantId), eq(bodyScans.userId, user.userId)));
    if (!row) throw new NotFoundException('Foto não encontrada.');
    try {
      return await this.storage.get(row.photo.storage as StorageKind, row.photo.objectKey);
    } catch (error) {
      this.logger.error(`leitura de foto falhou: ${safeErrorMessage(error)}`);
      throw new ServiceUnavailableException('Não consegui abrir a foto agora.');
    }
  }

  deleteForScan(user: AuthUser, scanId: string): Promise<void> {
    return this.remove(and(eq(storedObjects.tenantId, user.tenantId), eq(storedObjects.bodyScanId, scanId))!);
  }

  deleteAll(user: AuthUser): Promise<void> {
    return this.remove(and(eq(storedObjects.tenantId, user.tenantId), eq(storedObjects.purpose, 'body_photo'))!);
  }

  /** Arquivo primeiro, linha depois: uma falha nunca deixa foto perdida sem registro. */
  private async remove(where: SQL): Promise<void> {
    const rows = await this.db.select().from(storedObjects).where(where);
    for (const row of rows) {
      try {
        await this.storage.remove(row.storage as StorageKind, row.objectKey);
      } catch (error) {
        this.logger.error(`exclusão de foto falhou: ${safeErrorMessage(error)}`);
        throw new ServiceUnavailableException('Não consegui apagar todas as fotos agora. Tente de novo.');
      }
      await this.db.delete(storedObjects).where(eq(storedObjects.id, row.id));
    }
  }

  /** Quando o R2 é ligado depois, as fotos do servidor vão para lá. */
  @Cron('0 4 * * *', { name: 'linesfit-photos', timeZone: 'America/Sao_Paulo', waitForCompletion: true })
  async moveToRemote(): Promise<void> {
    if (!this.storage.remote) return;
    try {
      const rows: Row[] = await this.db.select().from(storedObjects).where(and(eq(storedObjects.storage, 'disk'), isNotNull(storedObjects.bodyScanId)));
      for (const row of rows) {
        await this.storage.put('s3', row.objectKey, await this.storage.get('disk', row.objectKey), row.mimeType);
        await this.db.update(storedObjects).set({ storage: 's3' }).where(eq(storedObjects.id, row.id));
        await this.storage.remove('disk', row.objectKey);
      }
      if (rows.length) this.logger.log(`${rows.length} fotos movidas para o R2`);
    } catch (error) {
      this.logger.error(`mudança para o R2 falhou, tento de novo amanhã: ${safeErrorMessage(error)}`);
    }
  }
}
