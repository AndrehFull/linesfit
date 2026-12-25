import { ConflictException, Injectable } from '@nestjs/common';
import { interviewSchema, type NutritionTargets, type TrainingPlan, type TrainingPlanContent } from '@linesfit/contracts';
import { and, desc, eq, generatedPlans, sql, type Database, type DbExecutor } from '@linesfit/database';
import { activityBonusKcal, computeNutritionTargets, withActivityBonus, energyFloorKcal, generateTrainingPlan } from '@linesfit/engine';
import { daysAgo } from '../common/time.js';
import type { AuthUser } from '../common/types.js';
import { InjectDb } from '../database/database.module.js';
import { toNutritionTargets, toTrainingPlan } from '../domain/mappers.js';
import { activePlanRow, activeTrainingPlan, latestInterview, listTrainingPlans, loadActivities, loadMeals, loadProgress, owned } from '../domain/queries.js';

export type NutritionSource = 'generate' | 'adaptive' | 'coach' | 'onboarding';

/** Janela em que metas definidas pelo coach (proposta aceita) não são sobrescritas pelo recálculo adaptativo. */
const COACH_TARGETS_GRACE_DAYS = 14;
/** Intervalo mínimo entre recálculos adaptativos automáticos. */
const ADAPTIVE_REFRESH_DAYS = 7;
/** Variação máxima da meta calórica por recálculo adaptativo: ruído de registro não pode virar um corte brusco. */
export const MAX_ADAPTIVE_STEP_KCAL = 150;

/** Aproxima a meta salva da recalculada em passos limitados, sem nunca ficar abaixo do piso de segurança. */
export function limitAdaptiveStep(saved: NutritionTargets, computed: NutritionTargets, floorKcal: number): NutritionTargets {
  const delta = computed.energyKcal - saved.energyKcal;
  if (Math.abs(delta) <= MAX_ADAPTIVE_STEP_KCAL) return computed;
  const energyKcal = Math.max(floorKcal, saved.energyKcal + Math.sign(delta) * MAX_ADAPTIVE_STEP_KCAL);
  const carbohydrateGrams = Math.max(0, Math.round((energyKcal - computed.proteinGrams * 4 - computed.fatGrams * 9) / 4));
  return {
    ...computed,
    energyKcal,
    carbohydrateGrams,
    explanation: `Seus registros apontam para cerca de ${computed.energyKcal} kcal. Para mudar aos poucos, a meta foi de ${saved.energyKcal} para ${energyKcal} kcal, com ${carbohydrateGrams} g de carboidratos; reavaliamos em ${ADAPTIVE_REFRESH_DAYS} dias.`,
  };
}

@Injectable()
export class PlansService {
  constructor(@InjectDb() private readonly db: Database) {}

  active(user: AuthUser): Promise<TrainingPlan | null> {
    return activeTrainingPlan(this.db, user);
  }

  list(user: AuthUser): Promise<TrainingPlan[]> {
    return listTrainingPlans(this.db, user);
  }

  /** Gera plano de treino + metas de nutrição a partir da entrevista mais recente. */
  async generate(user: AuthUser, now = new Date()): Promise<{ plan: TrainingPlan; targets: NutritionTargets }> {
    const interviewRow = await latestInterview(this.db, user);
    if (!interviewRow) throw new ConflictException('Complete a entrevista antes de gerar o plano.');
    const interview = interviewSchema.parse(interviewRow.responses);
    const draft = generateTrainingPlan(interview);
    const plan = await this.activateTrainingPlan(user, draft, { source: 'generate', interviewVersion: interviewRow.version, interview });
    const [progress, meals] = await Promise.all([
      loadProgress(this.db, user, { since: daysAgo(60, now) }),
      loadMeals(this.db, user, { since: daysAgo(35, now) }),
    ]);
    const targets = computeNutritionTargets(interview, { progress, meals, now });
    await this.saveNutritionTargets(user, targets, 'generate', { interviewVersion: interviewRow.version });
    return { plan, targets };
  }

  /**
   * Salva nova versão de plano de treino como ativa e arquiva a anterior (nunca sobrescreve).
   */
  async activateTrainingPlan(
    user: AuthUser,
    draft: { content: TrainingPlanContent; rationale: string },
    inputSnapshot: unknown,
    aiRunId: string | null = null,
  ): Promise<TrainingPlan> {
    const row = await this.db.transaction(async (tx) => this.activate(tx, user, 'training', draft.content, draft.rationale, inputSnapshot, aiRunId));
    return toTrainingPlan(row);
  }

  async saveNutritionTargets(user: AuthUser, targets: NutritionTargets, source: NutritionSource, snapshot: Record<string, unknown> = {}): Promise<NutritionTargets> {
    const row = await this.db.transaction(async (tx) =>
      this.activate(tx, user, 'nutrition', targets, targets.explanation, { source, ...snapshot }, null));
    return toNutritionTargets(row)!;
  }

  /** Metas salvas (sem recalcular). */
  async currentNutritionTargets(user: AuthUser): Promise<NutritionTargets | null> {
    return toNutritionTargets(await activePlanRow(this.db, user, 'nutrition'));
  }

  /** Metas de um dia: as salvas mais o que a atividade fora da rotina permite comer. */
  async dayTargets(user: AuthUser, date: string): Promise<{ targets: NutritionTargets | null; activityBonusKcal: number }> {
    const [targets, activities] = await Promise.all([
      this.currentNutritionTargets(user),
      loadActivities(this.db, user, { sinceDate: new Date(Date.parse(`${date}T12:00:00Z`) - 35 * 86_400_000).toISOString().slice(0, 10) }),
    ]);
    if (!targets) return { targets, activityBonusKcal: 0 };
    const activityBonus = activityBonusKcal(activities, date);
    return { targets: withActivityBonus(targets, activityBonus), activityBonusKcal: activityBonus };
  }

  /**
   * Metas atuais, recalculando (computeNutritionTargets com progresso/refeições) quando:
   * não há metas salvas; ou o cálculo adaptativo ficou disponível/precisa de atualização —
   * respeitando metas definidas pelo coach nos últimos 14 dias.
   */
  async refreshNutritionTargets(user: AuthUser, now = new Date()): Promise<NutritionTargets | null> {
    const interviewRow = await latestInterview(this.db, user);
    const savedRow = await activePlanRow(this.db, user, 'nutrition');
    const saved = toNutritionTargets(savedRow);
    if (!interviewRow) return saved;
    const source = (savedRow?.inputSnapshot as { source?: string } | null)?.source;
    const ageDays = savedRow ? (now.getTime() - savedRow.createdAt.getTime()) / 86_400_000 : Infinity;
    if (saved && source === 'coach' && ageDays < COACH_TARGETS_GRACE_DAYS) return saved;

    const interview = interviewSchema.parse(interviewRow.responses);
    const [progress, meals] = await Promise.all([
      loadProgress(this.db, user, { since: daysAgo(60, now) }),
      loadMeals(this.db, user, { since: daysAgo(35, now) }),
    ]);
    const computed = computeNutritionTargets(interview, { progress, meals, now });
    const shouldSave = !saved
      || (computed.method === 'adaptive' && (saved.method === 'formula' || ageDays >= ADAPTIVE_REFRESH_DAYS))
      || (computed.method === 'formula' && saved.method === 'formula' && source !== 'coach'
        && (computed.energyKcal !== saved.energyKcal || computed.proteinGrams !== saved.proteinGrams));
    if (!shouldSave) return saved;
    // Entrevista nova (ex.: mudou o objetivo) justifica o salto; só o ajuste automático é gradual.
    const savedInterview = (savedRow?.inputSnapshot as { interviewVersion?: number } | null)?.interviewVersion;
    const sameInterview = savedInterview === undefined || savedInterview === interviewRow.version;
    const weightKg = progress
      .filter((p) => p.weightKg !== null)
      .sort((a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt))[0]?.weightKg ?? interview.weightKg;
    const next = saved && computed.method === 'adaptive' && sameInterview
      ? limitAdaptiveStep(saved, computed, energyFloorKcal(interview, weightKg, now))
      : computed;
    return this.saveNutritionTargets(user, next, computed.method === 'adaptive' ? 'adaptive' : saved ? 'generate' : 'onboarding', {
      interviewVersion: interviewRow.version,
    });
  }

  private async activate(
    tx: DbExecutor, user: AuthUser, type: 'training' | 'nutrition', content: unknown, rationale: string, inputSnapshot: unknown, aiRunId: string | null,
  ) {
    // Serializa ativações concorrentes do mesmo usuário/tipo (ex.: dois GET /nutrition/targets ou dois generate
    // simultâneos). Sem o lock, ambas arquivam e inserem 'active' → violação de generated_plans_one_active_uidx → 500.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`plan:${user.userId}:${type}`}))`);
    const [last] = await tx.select({ version: generatedPlans.version }).from(generatedPlans)
      .where(and(owned(generatedPlans, user), eq(generatedPlans.type, type)))
      .orderBy(desc(generatedPlans.version)).limit(1);
    await tx.update(generatedPlans).set({ status: 'archived', updatedAt: new Date() })
      .where(and(owned(generatedPlans, user), eq(generatedPlans.type, type), eq(generatedPlans.status, 'active')));
    const [created] = await tx.insert(generatedPlans).values({
      tenantId: user.tenantId, userId: user.userId, type, status: 'active', version: (last?.version ?? 0) + 1,
      inputSnapshot: inputSnapshot ?? {}, content, rationale, aiRunId,
    }).returning();
    return created!;
  }
}
