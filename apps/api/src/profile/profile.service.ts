import { ConflictException, Injectable } from '@nestjs/common';
import { consentPurposeSchema, type Consent, type ConsentRequest, type ConsentState, type Interview, type Profile } from '@linesfit/contracts';
import { and, asc, consents, desc, eq, interviewResponses, isNull, sql, users, type Database, type DbExecutor } from '@linesfit/database';
import { isUniqueViolation } from '../common/errors.js';
import type { AuthUser } from '../common/types.js';
import { InjectDb } from '../database/database.module.js';
import { toProfile } from '../domain/mappers.js';
import { latestInterview } from '../domain/queries.js';

type ConsentRow = typeof consents.$inferSelect;

function toConsent(row: ConsentRow): Consent | null {
  const purpose = consentPurposeSchema.safeParse(row.purpose);
  if (!purpose.success) return null;
  return { purpose: purpose.data, decision: row.decision, documentVersion: row.documentVersion, decidedAt: row.decidedAt.toISOString() };
}

/** Histórico completo de decisões (cronológico) — usado no export. */
export async function listConsentHistory(db: DbExecutor, user: { tenantId: string; userId: string }): Promise<Consent[]> {
  const rows = await db.select().from(consents)
    .where(and(eq(consents.tenantId, user.tenantId), eq(consents.userId, user.userId)))
    .orderBy(asc(consents.decidedAt), asc(consents.createdAt), asc(consents.id));
  return rows.map(toConsent).filter((c): c is Consent => c !== null);
}

@Injectable()
export class ProfileService {
  constructor(@InjectDb() private readonly db: Database) {}

  async get(user: AuthUser): Promise<Profile> {
    return toProfile(await latestInterview(this.db, user));
  }

  /** Nunca sobrescreve: cada PUT cria nova versão da entrevista. Marca onboarding concluído. */
  async put(user: AuthUser, interview: Interview): Promise<Profile> {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const row = await this.db.transaction(async (tx) => {
          const latest = await latestInterview(tx, user);
          const [created] = await tx.insert(interviewResponses).values({
            tenantId: user.tenantId, userId: user.userId, version: (latest?.version ?? 0) + 1, responses: interview,
          }).returning();
          await tx.update(users).set({ onboardingCompletedAt: new Date(), updatedAt: new Date() })
            .where(and(eq(users.id, user.userId), eq(users.tenantId, user.tenantId), isNull(users.onboardingCompletedAt)));
          return created!;
        });
        return toProfile(row);
      } catch (error) {
        if (!isUniqueViolation(error)) throw error; // corrida de versão: tenta de novo
      }
    }
    throw new ConflictException('Não foi possível salvar o perfil agora. Tente novamente.');
  }

  async recordConsent(user: AuthUser, input: ConsentRequest): Promise<Consent> {
    const [row] = await this.db.insert(consents).values({
      tenantId: user.tenantId, userId: user.userId, purpose: input.purpose, decision: input.decision,
      documentVersion: input.documentVersion, decidedAt: new Date(),
    }).returning();
    return toConsent(row!)!;
  }

  /** Última decisão por finalidade (desempate por created_at/id para decisões no mesmo instante). */
  async consentState(user: AuthUser): Promise<ConsentState> {
    const rows = await this.db.selectDistinctOn([consents.purpose]).from(consents)
      .where(and(eq(consents.tenantId, user.tenantId), eq(consents.userId, user.userId)))
      .orderBy(asc(consents.purpose), desc(consents.decidedAt), desc(consents.createdAt), desc(sql`${consents.id}`));
    return rows.map(toConsent).filter((c): c is Consent => c !== null);
  }
}
