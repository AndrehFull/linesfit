import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { AnalyzeMealRequest, CreateMealRequest, DescribeMealRequest, Meal, MealAnalysis, NutritionDay, NutritionTargets } from '@linesfit/contracts';
import { analyzeMealPhoto, describeMeal, MEAL_PROMPT_VERSION, parseMealText } from '@linesfit/engine';
import { AiUsageService } from '../ai/ai-usage.service.js';
import { LlmRegistry } from '../ai/llm.registry.js';
import { PlansService } from '../plans/plans.service.js';
import { and, consents, desc, eq, mealItems, meals, type Database } from '@linesfit/database';
import { CoachEventsService } from '../coach/coach-events.service.js';
import { localDate } from '../common/time.js';
import { validateImageBase64 } from '../common/image.js';
import type { AuthUser } from '../common/types.js';
import { InjectDb } from '../database/database.module.js';
import { toMeal } from '../domain/mappers.js';
import { sumTotals } from '../domain/nutrition-math.js';
import { loadMeals, owned } from '../domain/queries.js';

@Injectable()
export class NutritionService {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly events: CoachEventsService,
    private readonly plans: PlansService,
    private readonly llm: LlmRegistry,
    private readonly aiUsage: AiUsageService,
  ) {}

  /** Totais da refeição sempre calculados no servidor a partir dos itens. */
  async createMeal(user: AuthUser, input: CreateMealRequest): Promise<Meal> {
    const eatenAt = input.eatenAt ? new Date(input.eatenAt) : new Date();
    if (eatenAt.getTime() > Date.now() + 5 * 60 * 1000) throw new BadRequestException('A refeição não pode estar no futuro.');
    const totals = sumTotals(input.items);
    const { meal, items } = await this.db.transaction(async (tx) => {
      const [meal] = await tx.insert(meals).values({
        tenantId: user.tenantId, userId: user.userId, eatenAt, mealType: input.mealType, source: input.source,
        reviewed: true, ...totals,
      }).returning();
      const items = await tx.insert(mealItems).values(input.items.map((item, position) => ({
        tenantId: user.tenantId, mealId: meal!.id, position, name: item.name, foodId: item.foodId ?? null, grams: item.grams ?? null,
        portionDescription: item.portionDescription, confidence: item.confidence,
        energyKcal: item.energyKcal, proteinGrams: item.proteinGrams, carbohydrateGrams: item.carbohydrateGrams, fatGrams: item.fatGrams,
      }))).returning();
      return { meal: meal!, items };
    });
    const result = toMeal(meal, items);
    this.events.onMealLogged(user, result);
    return result;
  }

  async deleteMeal(user: AuthUser, id: string): Promise<void> {
    const deleted = await this.db.delete(meals).where(and(owned(meals, user), eq(meals.id, id))).returning({ id: meals.id });
    if (deleted.length === 0) throw new NotFoundException('Refeição não encontrada.');
  }

  /** Dia local do usuário (fuso users.timezone); padrão = hoje. */
  async day(user: AuthUser, date?: string): Promise<NutritionDay> {
    const day = date ?? localDate(user.timezone);
    const [dayMeals, targets] = await Promise.all([
      loadMeals(this.db, user, { localDate: { date: day, timezone: user.timezone } }),
      this.plans.currentNutritionTargets(user),
    ]);
    return { date: day, targets, totals: sumTotals(dayMeals), meals: dayMeals };
  }

  /** Metas salvas, recalculadas (adaptativo) quando houver dados. null sem entrevista. */
  targets(user: AuthUser): Promise<NutritionTargets | null> {
    return this.plans.refreshNutritionTargets(user);
  }

  /**
   * Análise de refeição por foto (visão). Exige consentimento `ai_analysis` vigente.
   * A imagem nunca é persistida nem logada; só o uso (tokens/custo/latência).
   */
  async analyze(user: AuthUser, input: AnalyzeMealRequest): Promise<MealAnalysis> {
    await this.requireAiConsent(user);
    const invalid = validateImageBase64(input.imageBase64, input.mimeType);
    if (invalid) throw new BadRequestException(invalid);
    const llm = this.llm.vision();
    const { analysis, usage, latencyMs } = await analyzeMealPhoto({ llm, imageBase64: input.imageBase64, mimeType: input.mimeType, hint: input.hint });
    await this.aiUsage.log(user, {
      task: 'meal_photo', provider: llm?.provider ?? null, model: llm?.model ?? null, promptVersion: MEAL_PROMPT_VERSION,
      usage, latencyMs, succeeded: analysis.status === 'complete',
    });
    return analysis;
  }

  /** Refeição em texto livre. O que a tabela resolve sozinha não usa IA (nem consentimento, nem custo). */
  async describe(user: AuthUser, input: DescribeMealRequest): Promise<MealAnalysis> {
    const local = parseMealText(input.text);
    if (local.items.length && !local.unresolved.length) return (await describeMeal({ llm: null, text: input.text })).analysis;
    await this.requireAiConsent(user);
    const llm = this.llm.vision();
    const { analysis, usage, latencyMs } = await describeMeal({ llm, text: input.text });
    await this.aiUsage.log(user, {
      task: 'meal_text', provider: llm?.provider ?? null, model: llm?.model ?? null, promptVersion: MEAL_PROMPT_VERSION,
      usage, latencyMs, succeeded: analysis.status === 'complete',
    });
    return analysis;
  }

  private async requireAiConsent(user: AuthUser): Promise<void> {
    const [consent] = await this.db.select({ decision: consents.decision }).from(consents)
      .where(and(owned(consents, user), eq(consents.purpose, 'ai_analysis')))
      .orderBy(desc(consents.decidedAt), desc(consents.createdAt)).limit(1);
    if (consent?.decision !== 'granted') {
      throw new ForbiddenException('Autorize a análise por IA (consentimento ai_analysis) para analisar refeições.');
    }
  }
}
