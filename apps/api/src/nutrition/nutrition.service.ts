import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { CreateMealRequest, Meal, NutritionDay, NutritionTargets } from '@linesfit/contracts';
import { and, eq, mealItems, meals, type Database } from '@linesfit/database';
import { CoachEventsService } from '../coach/coach-events.service.js';
import { localDate } from '../common/time.js';
import type { AuthUser } from '../common/types.js';
import { InjectDb } from '../database/database.module.js';
import { toMeal } from '../domain/mappers.js';
import { sumTotals } from '../domain/nutrition-math.js';
import { activeNutritionTargets, loadMeals, owned } from '../domain/queries.js';

@Injectable()
export class NutritionService {
  constructor(@InjectDb() private readonly db: Database, private readonly events: CoachEventsService) {}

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
      this.targets(user),
    ]);
    return { date: day, targets, totals: sumTotals(dayMeals), meals: dayMeals };
  }

  /** Onda 1: metas salvas (generated_plans type=nutrition), normalmente null. Onda 2: engine.computeNutritionTargets. */
  targets(user: AuthUser): Promise<NutritionTargets | null> {
    return activeNutritionTargets(this.db, user);
  }
}
