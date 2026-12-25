import { Injectable } from '@nestjs/common';
import { interviewSchema, type Meal, type MealOption, type MealType, type NutritionMenu } from '@linesfit/contracts';
import { buildMenu } from '@linesfit/engine';
import { coachNotes, type Database } from '@linesfit/database';
import { daysAgo, localDate } from '../common/time.js';
import type { AuthUser } from '../common/types.js';
import { InjectDb } from '../database/database.module.js';
import { sumTotals } from '../domain/nutrition-math.js';
import { latestInterview, loadMeals, owned } from '../domain/queries.js';
import { PlansService } from './plans.service.js';

const FREQUENT_DAYS = 45;
const MAX_FREQUENT = 8;

/** Cardápio do dia: calculado na hora a partir das metas, da entrevista e do que já foi comido (nada é salvo). */
@Injectable()
export class MenuService {
  constructor(@InjectDb() private readonly db: Database, private readonly plans: PlansService) {}

  async menu(user: AuthUser, now = new Date()): Promise<NutritionMenu> {
    const date = localDate(user.timezone, now);
    const [targets, interviewRow, recent, notes] = await Promise.all([
      this.plans.currentNutritionTargets(user),
      latestInterview(this.db, user),
      loadMeals(this.db, user, { since: daysAgo(FREQUENT_DAYS, now) }),
      this.db.select({ content: coachNotes.content }).from(coachNotes).where(owned(coachNotes, user)),
    ]);
    const frequent = frequentMeals(recent);
    if (!targets || !interviewRow) return { date, slots: [], frequent, notes: [] };
    const interview = interviewSchema.parse(interviewRow.responses);
    const eaten = recent.filter((m) => localDate(user.timezone, new Date(m.eatenAt)) === date);
    return {
      date, frequent,
      ...buildMenu({ date, targets, mealsPerDay: interview.mealsPerDay, restrictions: interview.dietaryRestrictions, notes: notes.map((n) => n.content), eaten }),
    };
  }
}

/** Refeições repetidas (mesmos alimentos), com as quantidades da última vez; empate = mais recente. */
export function frequentMeals(meals: Meal[]): Array<MealOption & { mealType: MealType; times: number }> {
  const groups = new Map<string, { last: Meal; times: number }>();
  for (const m of [...meals].sort((a, b) => a.eatenAt.localeCompare(b.eatenAt))) {
    if (!m.items.length) continue;
    const key = `${m.mealType}|${m.items.map((i) => i.foodId ?? i.name.toLowerCase()).sort().join('+')}`;
    groups.set(key, { last: m, times: (groups.get(key)?.times ?? 0) + 1 });
  }
  return [...groups.values()]
    .sort((a, b) => b.times - a.times || b.last.eatenAt.localeCompare(a.last.eatenAt))
    .slice(0, MAX_FREQUENT)
    .map(({ last, times }) => ({
      id: last.id, mealType: last.mealType, times,
      title: last.items.slice(0, 3).map((i) => i.name).join(', ') + (last.items.length > 3 ? ` e mais ${last.items.length - 3}` : ''),
      items: last.items.map(({ id: _id, ...item }) => item),
      ...sumTotals(last.items),
    }));
}
