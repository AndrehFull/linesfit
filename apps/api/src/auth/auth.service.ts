import { ConflictException, HttpException, HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import type { LoginRequest, Me, RegisterRequest } from '@linesfit/contracts';
import { and, consents, eq, tenants, users, type Database } from '@linesfit/database';
import type { UpdateMeRequest } from './schemas.js';
import { isUniqueViolation } from '../common/errors.js';
import type { AuthUser } from '../common/types.js';
import { InjectDb } from '../database/database.module.js';
import { toMe } from '../domain/mappers.js';
import { findUser } from '../domain/queries.js';
import { LoginRateLimiter } from './login-rate-limiter.js';
import { getDummyHash, hashPassword, verifyPassword } from './password.js';

export const TERMS_VERSION = '1.0';

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

@Injectable()
export class AuthService {
  constructor(@InjectDb() private readonly db: Database, private readonly limiter: LoginRateLimiter) {}

  /** Cria tenant + usuário + consentimentos de termos/privacidade, numa transação. */
  async register(input: RegisterRequest): Promise<{ id: string; tenantId: string; me: Me }> {
    const email = normalizeEmail(input.email);
    const [existing] = await this.db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (existing) throw new ConflictException('Este e-mail já está cadastrado.');
    const passwordHash = await hashPassword(input.password);
    try {
      const user = await this.db.transaction(async (tx) => {
        const [tenant] = await tx.insert(tenants).values({ name: input.displayName }).returning();
        const [created] = await tx.insert(users).values({
          tenantId: tenant!.id, email, displayName: input.displayName, passwordHash,
        }).returning();
        const now = new Date();
        await tx.insert(consents).values(
          (['terms', 'privacy'] as const).map((purpose) => ({
            tenantId: tenant!.id, userId: created!.id, purpose, documentVersion: TERMS_VERSION, decision: 'granted' as const, decidedAt: now,
          })),
        );
        return created!;
      });
      return { id: user.id, tenantId: user.tenantId, me: toMe(user) };
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('Este e-mail já está cadastrado.');
      throw error;
    }
  }

  async login(input: LoginRequest, ip: string): Promise<{ id: string; tenantId: string; me: Me }> {
    const email = normalizeEmail(input.email);
    const retryAfter = this.limiter.retryAfterSeconds(ip, email);
    if (retryAfter > 0) {
      throw new HttpException(
        { message: `Muitas tentativas de login. Tente novamente em ${Math.ceil(retryAfter / 60)} min.`, details: { retryAfterSeconds: retryAfter } },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const [user] = await this.db.select().from(users).where(eq(users.email, email)).limit(1);
    const ok = await verifyPassword(input.password, user?.passwordHash ?? (await getDummyHash()));
    if (!user || !user.passwordHash || !ok) {
      this.limiter.registerFailure(ip, email);
      throw new UnauthorizedException('E-mail ou senha inválidos.');
    }
    this.limiter.reset(ip, email);
    return { id: user.id, tenantId: user.tenantId, me: toMe(user) };
  }

  async updateMe(auth: AuthUser, input: UpdateMeRequest): Promise<Me> {
    const [row] = await this.db.update(users).set({
      ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
      ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
      updatedAt: new Date(),
    }).where(and(eq(users.id, auth.userId), eq(users.tenantId, auth.tenantId))).returning();
    if (!row) throw new UnauthorizedException('Sessão inválida ou expirada. Entre novamente.');
    return toMe(row);
  }

  async me(auth: AuthUser): Promise<Me> {
    const user = await findUser(this.db, auth);
    if (!user) throw new UnauthorizedException('Sessão inválida ou expirada. Entre novamente.');
    return toMe(user);
  }
}
