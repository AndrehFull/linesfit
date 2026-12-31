import { spawn } from 'node:child_process';
import { mkdir, readdir, readFile, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { safeErrorMessage } from '../common/safe-error.js';
import { ObjectStorage } from '../storage/object-storage.js';
import { AppConfig } from '../config/app-config.js';

const KEEP = { daily: 14, update: 5 } as const;

/** Cópia do banco com pg_dump: uma por dia e uma antes de cada atualização. Sem BACKUP_DIR fica desligado. */
@Injectable()
export class BackupService {
  private readonly logger = new Logger('Backup');
  constructor(private readonly config: AppConfig, private readonly storage: ObjectStorage) {}

  @Cron('30 3 * * *', { name: 'linesfit-backup', timeZone: 'America/Sao_Paulo', waitForCompletion: true })
  async daily(): Promise<void> {
    if (!this.config.backupDir) return;
    try {
      const name = await this.create('daily');
      this.logger.log(`cópia diária: ${name}${await this.copyOffsite(name) ? ' (também no R2)' : ''}`);
    } catch (error) {
      this.logger.error(`cópia diária falhou: ${safeErrorMessage(error)}`);
    }
  }

  /** Segunda cópia fora da VPS, com a mesma retenção. */
  private async copyOffsite(name: string): Promise<boolean> {
    if (!this.storage.remote) return false;
    await this.storage.put('s3', `backups/${name}`, await readFile(path.join(this.config.backupDir!, name)), 'application/octet-stream');
    const old = (await this.storage.listRemote('backups/')).sort().reverse().slice(KEEP.daily);
    for (const key of old) await this.storage.remove('s3', key);
    return true;
  }

  async create(kind: keyof typeof KEEP): Promise<string> {
    const dir = this.config.backupDir;
    if (!dir) throw new Error('BACKUP_DIR não configurado');
    await mkdir(dir, { recursive: true });
    const name = `${kind}-${new Date().toISOString().replace(/[:.]/g, '-')}.dump`;
    const temp = path.join(dir, `.${name}.tmp`);
    try {
      const u = new URL(this.config.databaseUrl);
      // credenciais por ambiente: não aparecem na lista de processos
      const env = {
        ...process.env, PGHOST: u.hostname, PGPORT: u.port || '5432', PGUSER: decodeURIComponent(u.username),
        PGPASSWORD: decodeURIComponent(u.password), PGDATABASE: u.pathname.slice(1),
      };
      await run('pg_dump', ['--format=custom', '--no-owner', `--file=${temp}`], env);
      await run('pg_restore', ['--list', temp], env); // arquivo legível de ponta a ponta do índice
      if ((await stat(temp)).size === 0) throw new Error('cópia vazia');
      await rename(temp, path.join(dir, name));
    } catch (error) {
      await rm(temp, { force: true });
      throw error;
    }
    const old = (await readdir(dir)).filter((f) => f.startsWith(`${kind}-`) && f.endsWith('.dump')).sort().reverse().slice(KEEP[kind]);
    for (const f of old) await rm(path.join(dir, f), { force: true });
    return name;
  }
}

function run(command: string, args: string[], env: NodeJS.ProcessEnv): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env, stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    child.stderr.on('data', (d: Buffer) => { err = (err + d.toString()).slice(-500); });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${command} saiu com ${code}: ${err.trim()}`))));
  });
}
