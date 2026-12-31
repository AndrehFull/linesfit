import type { Meal, MealItemInput, MealType } from '@linesfit/contracts';
import { and, eq, mealItems, meals, type Database } from '@linesfit/database';
import type { AuthUser } from '../common/types.js';
import { toMeal } from './mappers.js';
import { sumTotals } from './nutrition-math.js';
import { owned } from './queries.js';

/** Grava a refeição com os totais calculados dos itens. Com `replacesId`, troca a antiga na mesma transação (null se ela não existe). */
export async function insertMeal(db: Database, user: AuthUser, input: {
  eatenAt: Date; mealType: MealType; source: 'manual' | 'photo'; items: MealItemInput[]; replacesId?: string | undefined;
}): Promise<Meal | null> {
  return db.transaction(async (tx) => {
    if (input.replacesId) {
      const gone = await tx.delete(meals).where(and(owned(meals, user), eq(meals.id, input.replacesId))).returning({ id: meals.id });
      if (!gone.length) return null;
    }
    const [meal] = await tx.insert(meals).values({
      tenantId: user.tenantId, userId: user.userId, eatenAt: input.eatenAt, mealType: input.mealType, source: input.source,
      reviewed: true, ...sumTotals(input.items),
    }).returning();
    const items = await tx.insert(mealItems).values(input.items.map((item, position) => ({
      tenantId: user.tenantId, mealId: meal!.id, position, name: item.name, foodId: item.foodId ?? null, grams: item.grams ?? null,
      portionDescription: item.portionDescription, confidence: item.confidence,
      energyKcal: item.energyKcal, proteinGrams: item.proteinGrams, carbohydrateGrams: item.carbohydrateGrams, fatGrams: item.fatGrams,
    }))).returning();
    return toMeal(meal!, items);
  });
}
