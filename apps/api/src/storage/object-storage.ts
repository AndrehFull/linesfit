import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Injectable } from '@nestjs/common';
import { AwsClient } from 'aws4fetch';
import { AppConfig } from '../config/app-config.js';

export type StorageKind = 'disk' | 's3';

/** Arquivos privados: R2/S3 quando configurado, senão um volume do servidor. */
@Injectable()
export class ObjectStorage {
  private readonly client: AwsClient | null;

  constructor(private readonly config: AppConfig) {
    this.client = config.s3 ? new AwsClient({ accessKeyId: config.s3.accessKeyId, secretAccessKey: config.s3.secretAccessKey, region: config.s3.region, service: 's3', retries: 2 }) : null;
  }

  get remote(): boolean { return this.client !== null; }
  get preferred(): StorageKind { return this.client ? 's3' : 'disk'; }

  async put(kind: StorageKind, key: string, data: Buffer, contentType: string): Promise<void> {
    if (kind === 's3') { await this.request('PUT', key, new Uint8Array(data), contentType); return; }
    const file = this.file(key);
    await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    await writeFile(file, data, { mode: 0o600 });
  }

  async get(kind: StorageKind, key: string): Promise<Buffer> {
    if (kind === 'disk') return readFile(this.file(key));
    return Buffer.from(await (await this.request('GET', key)).arrayBuffer());
  }

  /** Apagar o que já não existe não é erro. */
  async remove(kind: StorageKind, key: string): Promise<void> {
    if (kind === 'disk') await rm(this.file(key), { force: true });
    else await this.request('DELETE', key);
  }

  async listRemote(prefix: string): Promise<string[]> {
    const xml = await (await this.request('GET', '', undefined, undefined, `?list-type=2&prefix=${encodeURIComponent(prefix)}`)).text();
    return [...xml.matchAll(/<Key>([^<]+)<\/Key>/g)].map((m) => m[1]!);
  }

  private file(key: string): string {
    const file = path.resolve(this.config.photoDir, key);
    if (!file.startsWith(path.resolve(this.config.photoDir) + path.sep)) throw new Error('chave inválida');
    return file;
  }

  private async request(method: string, key: string, body?: Uint8Array<ArrayBuffer>, contentType?: string, query = ''): Promise<Response> {
    if (!this.client || !this.config.s3) throw new Error('armazenamento remoto não configurado');
    const res = await this.client.fetch(`${this.config.s3.endpoint}/${this.config.s3.bucket}/${key}${query}`, {
      method, signal: AbortSignal.timeout(30_000), ...(body ? { body } : {}), ...(contentType ? { headers: { 'content-type': contentType } } : {}),
    });
    if (!res.ok && !(method === 'DELETE' && res.status === 404)) throw new Error(`armazenamento respondeu ${res.status}`);
    return res;
  }
}
