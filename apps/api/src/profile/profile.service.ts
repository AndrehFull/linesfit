import { ConflictException, Injectable } from '@nestjs/common';
import type { ConsentRequest, Interview, Profile } from '@linesfit/contracts';
import { and, consents, eq, interviewResponses, isNull, users, type Database } from '@linesfit/database';
import { isUniqueViolation } from '../common/errors.js';
import type { AuthUser } from '../common/types.js';
import { InjectDb } from '../database/database.module.js';
import { toProfile } from '../domain/mappers.js';
import { latestInterview } from '../domain/queries.js';

export interface ConsentRecord {
  purpose: ConsentRequest['purpose'];
  decision: ConsentRequest['decision'];
  documentVersion: string;
  decidedAt: string;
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

  async recordConsent(user: AuthUser, input: ConsentRequest): Promise<ConsentRecord> {
    const [row] = await this.db.insert(consents).values({
      tenantId: user.tenantId, userId: user.userId, purpose: input.purpose, decision: input.decision,
      documentVersion: input.documentVersion, decidedAt: new Date(),
    }).returning();
    return { purpose: input.purpose, decision: row!.decision, documentVersion: row!.documentVersion, decidedAt: row!.decidedAt.toISOString() };
  }
}
