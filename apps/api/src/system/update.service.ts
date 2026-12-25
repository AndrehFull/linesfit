import { readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ConflictException, ForbiddenException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import type { UpdatePhase, UpdateStatus } from '@linesfit/contracts';
import { asc, users, type Database } from '@linesfit/database';
import { safeErrorMessage } from '../common/safe-error.js';
import type { AuthUser } from '../common/types.js';
import { AppConfig } from '../config/app-config.js';
import { InjectDb } from '../database/database.module.js';
import { BackupService } from './backup.service.js';

const CHECK_MS = 60 * 60_000;
const STALE_MS = 12 * 60_000;
const ACTIVE: ReadonlySet<UpdatePhase> = new Set(['requested', 'pulling', 'restarting']);

export function isNewer(a: string, b: string): boolean {
  const parse = (v: string) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(v)?.slice(1).map(Number);
  const x = parse(a);
  const y = parse(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i]! > y[i]!;
  return false;
}

/**
 * Aviso de versão nova (última release do GitHub) e pedido de atualização. A API não toca no Docker: deixa um
 * arquivo em UPDATE_DIR e o contêiner `updater` faz a troca (deploy/updater.sh).
 */
@Injectable()
export class UpdateService {
  private readonly logger = new Logger('Update');
  private latest: { version: string; notes: string } | null = null;
  private checkedAt = 0;
  private requestedAt = 0;

  constructor(@InjectDb() private readonly db: Database, private readonly config: AppConfig, private readonly backups: BackupService) {}

  async status(user: AuthUser, refresh = false): Promise<UpdateStatus> {
    if (!(await this.isOwner(user))) return { current: this.config.version, latest: null, available: false, canUpdate: false, notes: '', phase: 'idle' };
    await this.check(refresh);
    const latest = this.latest;
    return {
      current: this.config.version, latest: latest?.version ?? null, notes: latest?.notes ?? '',
      available: latest !== null && isNewer(latest.version, this.config.version),
      canUpdate: await this.updaterAlive(), phase: await this.phase(),
    };
  }

  async apply(user: AuthUser): Promise<UpdateStatus> {
    if (!(await this.isOwner(user))) throw new ForbiddenException('Só quem criou a primeira conta pode atualizar o app.');
    const now = await this.status(user, true);
    if (ACTIVE.has(now.phase)) return now;
    if (!now.available) throw new ConflictException('O app já está na versão mais nova.');
    if (!now.canUpdate) throw new ServiceUnavailableException('O atualizador não está rodando neste servidor.');
    this.requestedAt = Date.now();
    try {
      this.logger.log(`cópia antes de atualizar: ${await this.backups.create('update')}`);
      await writeFile(path.join(this.config.updateDir!, 'request'), now.latest!);
    } catch (error) {
      this.requestedAt = 0;
      this.logger.error(`atualização cancelada: ${safeErrorMessage(error)}`);
      throw new ServiceUnavailableException('Não consegui copiar o banco, então não atualizei. Nada mudou.');
    }
    return { ...now, phase: 'requested' };
  }

  /** dono = primeira conta criada nesta instalação */
  private async isOwner(user: AuthUser): Promise<boolean> {
    const [first] = await this.db.select({ id: users.id }).from(users).orderBy(asc(users.createdAt), asc(users.id)).limit(1);
    return first?.id === user.userId;
  }

  private async check(force: boolean): Promise<void> {
    if (!this.config.updateDir || Date.now() - this.checkedAt < (force ? 15_000 : CHECK_MS)) return;
    this.checkedAt = Date.now();
    try {
      const res = await fetch(`https://api.github.com/repos/${this.config.updateRepository}/releases/latest`, {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'LinesFit' }, signal: AbortSignal.timeout(8_000),
      });
      if (res.status === 404) return; // ainda sem releases
      if (!res.ok) throw new Error(`GitHub respondeu ${res.status}`);
      const body = await res.json() as { tag_name?: unknown; body?: unknown };
      if (typeof body.tag_name === 'string') this.latest = { version: body.tag_name.replace(/^v/, ''), notes: typeof body.body === 'string' ? body.body.slice(0, 4000) : '' };
    } catch (error) {
      this.logger.warn(`não consegui verificar atualizações: ${safeErrorMessage(error)}`);
    }
  }

  private async updaterAlive(): Promise<boolean> {
    if (!this.config.updateDir) return false;
    // durante a troca o atualizador está ocupado e não renova o sinal
    if (ACTIVE.has(await this.phase())) return true;
    try {
      return Date.now() - (await stat(path.join(this.config.updateDir, 'heartbeat'))).mtimeMs < 60_000;
    } catch {
      return false;
    }
  }

  private async phase(): Promise<UpdatePhase> {
    if (!this.config.updateDir) return 'idle';
    let phase: UpdatePhase = 'idle';
    let at = 0;
    try {
      const raw = JSON.parse(await readFile(path.join(this.config.updateDir, 'status.json'), 'utf8')) as { phase: UpdatePhase; at: string };
      phase = raw.phase;
      at = Date.parse(raw.at);
    } catch { /* nunca atualizou */ }
    // o status tem precisão de segundos
    if (this.requestedAt - 1000 > at) { phase = 'requested'; at = this.requestedAt; }
    return ACTIVE.has(phase) && Date.now() - at > STALE_MS ? 'failed' : phase;
  }
}
