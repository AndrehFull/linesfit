import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { and, eq, gt, lt, sessions, users, type Database } from '@linesfit/database';
import type { CookieOptions, Response } from 'express';
import { AppConfig } from '../config/app-config.js';
import { InjectDb } from '../database/database.module.js';
import type { AuthUser } from '../common/types.js';

export const SESSION_COOKIE = 'lf_session';

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class SessionService {
  constructor(@InjectDb() private readonly db: Database, private readonly config: AppConfig) {}

  /** Cria sessão e devolve o token em claro (vai só para o cookie). */
  async create(user: { id: string; tenantId: string }, userAgent: string | undefined): Promise<{ token: string; expiresAt: Date }> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + this.config.sessionTtlMs);
    await this.db.insert(sessions).values({
      tenantId: user.tenantId, userId: user.id, tokenHash: hashToken(token), expiresAt,
      userAgent: userAgent?.slice(0, 300) ?? null,
    });
    return { token, expiresAt };
  }

  async resolve(token: string): Promise<AuthUser | null> {
    if (!token || token.length > 128) return null;
    const [row] = await this.db
      .select({ sessionId: sessions.id, userId: users.id, tenantId: users.tenantId, timezone: users.timezone, lastSeenAt: sessions.lastSeenAt })
      .from(sessions)
      .innerJoin(users, and(eq(users.id, sessions.userId), eq(users.tenantId, sessions.tenantId)))
      .where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.expiresAt, new Date())))
      .limit(1);
    if (!row) return null;
    // Atualiza last_seen_at no máximo 1x/hora
    if (Date.now() - row.lastSeenAt.getTime() > 60 * 60 * 1000) {
      await this.db.update(sessions).set({ lastSeenAt: new Date() }).where(eq(sessions.id, row.sessionId));
    }
    return { sessionId: row.sessionId, userId: row.userId, tenantId: row.tenantId, timezone: row.timezone };
  }

  async revoke(token: string): Promise<void> {
    await this.db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
  }

  async purgeExpired(): Promise<number> {
    const rows = await this.db.delete(sessions).where(lt(sessions.expiresAt, new Date())).returning({ id: sessions.id });
    return rows.length;
  }

  private cookieOptions(): CookieOptions {
    return { httpOnly: true, sameSite: 'lax', secure: this.config.isProduction, path: '/' };
  }

  setCookie(res: Response, token: string, expiresAt: Date): void {
    res.cookie(SESSION_COOKIE, token, { ...this.cookieOptions(), expires: expiresAt });
  }

  clearCookie(res: Response): void {
    res.clearCookie(SESSION_COOKIE, this.cookieOptions());
  }
}
