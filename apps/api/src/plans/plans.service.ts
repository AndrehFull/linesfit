import { Injectable } from '@nestjs/common';
import type { TrainingPlan, TrainingPlanContent } from '@linesfit/contracts';
import { and, desc, eq, generatedPlans, type Database } from '@linesfit/database';
import type { AuthUser } from '../common/types.js';
import { InjectDb } from '../database/database.module.js';
import { toTrainingPlan } from '../domain/mappers.js';
import { activeTrainingPlan, listTrainingPlans, owned } from '../domain/queries.js';

@Injectable()
export class PlansService {
  constructor(@InjectDb() private readonly db: Database) {}

  active(user: AuthUser): Promise<TrainingPlan | null> {
    return activeTrainingPlan(this.db, user);
  }

  list(user: AuthUser): Promise<TrainingPlan[]> {
    return listTrainingPlans(this.db, user);
  }

  /**
   * Salva nova versão de plano de treino como ativa e arquiva a anterior (nunca sobrescreve).
   * Usado na onda 2 por generate e pelo aceite de propostas.
   */
  async activateTrainingPlan(
    user: AuthUser,
    draft: { content: TrainingPlanContent; rationale: string },
    inputSnapshot: unknown,
    aiRunId: string | null = null,
  ): Promise<TrainingPlan> {
    const row = await this.db.transaction(async (tx) => {
      const [last] = await tx.select({ version: generatedPlans.version }).from(generatedPlans)
        .where(and(owned(generatedPlans, user), eq(generatedPlans.type, 'training')))
        .orderBy(desc(generatedPlans.version)).limit(1);
      await tx.update(generatedPlans).set({ status: 'archived', updatedAt: new Date() })
        .where(and(owned(generatedPlans, user), eq(generatedPlans.type, 'training'), eq(generatedPlans.status, 'active')));
      const [created] = await tx.insert(generatedPlans).values({
        tenantId: user.tenantId, userId: user.userId, type: 'training', status: 'active', version: (last?.version ?? 0) + 1,
        inputSnapshot: inputSnapshot ?? {}, content: draft.content, rationale: draft.rationale, aiRunId,
      }).returning();
      return created!;
    });
    return toTrainingPlan(row);
  }
}
