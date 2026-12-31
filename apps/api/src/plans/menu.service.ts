import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  interviewSchema, menuChangeSchema, type Meal, type MealOption, type MealType, type MenuChange, type NutritionMenu, type NutritionWeek, type ProposalPayload,
} from '@linesfit/contracts';
import { addDays, buildMenu, draftMenuChange, type MenuDraft, type MenuInput, type MenuRequest } from '@linesfit/engine';
import { and, asc, coachNotes, eq, lt, menuChanges, type Database } from '@linesfit/database';
import { daysAgo, localDate } from '../common/time.js';
import type { AuthUser } from '../common/types.js';
import { InjectDb } from '../database/database.module.js';
import { sumTotals } from '../domain/nutrition-math.js';
import { latestInterview, loadMeals, owned } from '../domain/queries.js';
import { PlansService } from './plans.service.js';

const FREQUENT_DAYS = 45;
const MAX_FREQUENT = 8;

/** Cardápio do dia: calculado na hora a partir das metas, da entrevista e do que já foi comido. Só as trocas combinadas com o coach são salvas. */
@Injectable()
export class MenuService {
  constructor(@InjectDb() private readonly db: Database, private readonly plans: PlansService) {}

  /** Hoje (já ajustado ao que foi comido) e os próximos 6 dias. */
  async week(user: AuthUser, now = new Date()): Promise<NutritionWeek> {
    const [targets, src] = await Promise.all([this.plans.currentNutritionTargets(user), this.source(user, now)]);
    if (!targets || !src) return { targets, days: [], notes: [] };
    const days = Array.from({ length: 7 }, (_, i) => addDays(src.today, i)).map((date) => ({ date, ...buildMenu(src.inputFor(date)) }));
    return { targets, days: days.map(({ date, slots }) => ({ date, slots })), notes: days[0]!.notes };
  }

  async menu(user: AuthUser, now = new Date()): Promise<NutritionMenu> {
    const src = await this.source(user, now);
    if (!src) {
      const recent = await loadMeals(this.db, user, { since: daysAgo(FREQUENT_DAYS, now) });
      return { date: localDate(user.timezone, now), slots: [], frequent: frequentMeals(recent), notes: [] };
    }
    return { date: src.today, frequent: frequentMeals(src.recent), ...buildMenu(src.inputFor(src.today)) };
  }

  /** Calcula a mudança pedida ao coach, sem gravar. */
  async draft(user: AuthUser, request: MenuRequest, now = new Date()): Promise<MenuDraft> {
    const src = await this.source(user, now);
    if (!src) return { ok: false, error: 'ele ainda não tem cardápio: falta a entrevista ou as metas de nutrição' };
    return draftMenuChange(request, src.today, src.inputFor);
  }

  /** Grava as trocas aceitas; a nova substitui a anterior da mesma refeição e dia. */
  async apply(user: AuthUser, payload: Pick<Extract<ProposalPayload, { type: 'menu_change' }>, 'resets' | 'changes'>, now = new Date()): Promise<void> {
    const today = localDate(user.timezone, now);
    const changes = payload.changes.filter((c) => !c.date || c.date >= today);
    if (payload.changes.length && !changes.length) throw new ConflictException('Os dias desta proposta já passaram. Peça uma nova ao coach.');
    await this.db.transaction(async (tx) => {
      await tx.delete(menuChanges).where(and(owned(menuChanges, user), lt(menuChanges.date, today)));
      for (const r of payload.resets) {
        await tx.delete(menuChanges).where(and(owned(menuChanges, user), ...(r.mealType ? [eq(menuChanges.mealType, r.mealType)] : []), ...(r.date ? [eq(menuChanges.date, r.date)] : [])));
      }
      for (const c of changes) {
        const { mealType, date, title, items } = menuChangeSchema.parse(c);
        await tx.insert(menuChanges).values({ tenantId: user.tenantId, userId: user.userId, mealType, date, title, items })
          .onConflictDoUpdate({ target: [menuChanges.userId, menuChanges.mealType, menuChanges.date], set: { title, items, updatedAt: new Date() } });
      }
    });
  }

  /** Volta uma refeição ao cardápio automático. */
  async reset(user: AuthUser, id: string): Promise<void> {
    const gone = await this.db.delete(menuChanges).where(and(owned(menuChanges, user), eq(menuChanges.id, id))).returning({ id: menuChanges.id });
    if (!gone.length) throw new NotFoundException('Essa refeição já está no cardápio automático.');
  }

  /** Tudo que define o cardápio; null sem entrevista ou metas. */
  private async source(user: AuthUser, now: Date) {
    const today = localDate(user.timezone, now);
    const [{ targets: todayTargets }, targets, interviewRow, recent, notes, custom] = await Promise.all([
      this.plans.dayTargets(user, today), this.plans.currentNutritionTargets(user), latestInterview(this.db, user),
      loadMeals(this.db, user, { since: daysAgo(FREQUENT_DAYS, now) }),
      this.db.select({ content: coachNotes.content }).from(coachNotes).where(owned(coachNotes, user)),
      loadMenuChanges(this.db, user),
    ]);
    if (!todayTargets || !targets || !interviewRow) return null;
    const interview = interviewSchema.parse(interviewRow.responses);
    const eaten = recent.filter((m) => localDate(user.timezone, new Date(m.eatenAt)) === today);
    const base = { mealsPerDay: interview.mealsPerDay, restrictions: interview.dietaryRestrictions, notes: notes.map((n) => n.content), custom };
    const inputFor = (date: string): MenuInput => ({ ...base, date, targets: date === today ? todayTargets : targets, eaten: date === today ? eaten : [] });
    return { today, recent, inputFor };
  }
}

export async function loadMenuChanges(db: Database, user: AuthUser): Promise<Array<MenuChange & { id: string }>> {
  const rows = await db.select().from(menuChanges).where(owned(menuChanges, user)).orderBy(asc(menuChanges.createdAt));
  return rows.map((r) => ({ id: r.id, ...menuChangeSchema.parse(r) }));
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
