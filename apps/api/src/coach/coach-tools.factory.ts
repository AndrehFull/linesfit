import { Injectable } from '@nestjs/common';
import {
  and, asc, checkIns, desc, coachMessages, coachNotes, coachProposals, count, eq, gte, lte, meals, progressEntries, safetyFlags, sql, workouts, type AnyPgColumn, type Database, type SQL,
} from '@linesfit/database';
import type { Meal, MealType } from '@linesfit/contracts';
import { estimateOneRepMax, normalizeText, summarizePeriods, type HistoryHit } from '@linesfit/engine';
import { daysAgo, localDate, localInstant } from '../common/time.js';
import type { AuthUser } from '../common/types.js';
import { InjectDb } from '../database/database.module.js';
import { MenuService } from '../plans/menu.service.js';
import { PlansService } from '../plans/plans.service.js';
import { toCheckIn } from '../domain/mappers.js';
import { insertMeal } from '../domain/meal-store.js';
import { sumTotals } from '../domain/nutrition-math.js';
import {
  activeTrainingPlan, findCheckInByDate, loadActivities, loadCheckIns, loadMeals, loadProgress, loadWorkouts, owned,
} from '../domain/queries.js';
import type { CoachToolHandlers } from '../engine/engine-types.js';

/** JSON com chaves ordenadas (jsonb do Postgres reordena chaves). */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${stableStringify((value as Record<string, unknown>)[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** teto de notas de memória por usuário (o usuário pode apagar notas no app) */
export const MAX_NOTES_PER_USER = 200;

/** 1º dia do mês `monthsAgo` meses antes da data (YYYY-MM-DD) */
export function monthStart(today: string, monthsAgo: number): string {
  const [y, m] = today.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 - monthsAgo, 1)).toISOString().slice(0, 10);
}

/** refeição como o coach a vê */
export const compactMeal = (m: Meal) => ({
  id: m.id, mealType: m.mealType, kcal: Math.round(m.energyKcal), proteinG: Math.round(m.proteinGrams),
  items: m.items.map((i) => `${i.name} ${i.grams ? `${Math.round(i.grams)} g` : i.portionDescription}`.trim()),
});

const MEAL_TIME: Record<MealType, string> = { breakfast: '08:00', lunch: '12:30', snack: '16:00', dinner: '20:00', supper: '22:30', other: '12:00' };

const e1rm = (loadKg: number, reps: number) => (reps <= 0 ? null : Math.round(estimateOneRepMax(loadKg, reps) * 10) / 10);

/**
 * Implementação das ferramentas do coach (CoachToolHandlers do engine), sempre escopadas ao usuário.
 * Passado para engine.runCoachAgent({ tools }). `getMetrics` é fornecido pelo CoachService (depende do histórico carregado).
 */
@Injectable()
export class CoachToolsFactory {
  constructor(@InjectDb() private readonly db: Database, private readonly menus: MenuService, private readonly plans: PlansService) {}

  create(user: AuthUser, opts: { aiRunId?: string | null; getMetrics?: CoachToolHandlers['getMetrics'] } = {}): CoachToolHandlers {
    const db = this.db;
    return {
      getRecentWorkouts: async ({ limit }) => loadWorkouts(db, user, { limit: Math.min(Math.max(limit, 1), 20) }),
      getExerciseHistory: async ({ exerciseId, limit }) => {
        const workouts = await loadWorkouts(db, user, { status: 'completed', limit: 60 });
        const out: Array<{ date: string; topSet: string; e1rm: number | null }> = [];
        for (const w of workouts) {
          const sets = w.sets.filter((s) => s.exerciseId === exerciseId && s.repetitions !== null);
          if (sets.length === 0) continue;
          const top = sets.reduce((best, s) => ((s.loadKg ?? 0) > (best.loadKg ?? 0) ? s : best));
          out.push({
            date: localDate(user.timezone, new Date(w.completedAt ?? w.startedAt)),
            topSet: `${top.loadKg ?? 0} kg × ${top.repetitions}`,
            e1rm: top.loadKg !== null && top.repetitions !== null ? e1rm(top.loadKg, top.repetitions) : null,
          });
          if (out.length >= limit) break;
        }
        return out;
      },
      getProgress: async ({ days }) => loadProgress(db, user, { since: daysAgo(days) }),
      getNutritionDay: async ({ date }) => {
        const meals = await loadMeals(db, user, { localDate: { date, timezone: user.timezone } });
        const base = {
          ...sumTotals(meals), ...(await this.plans.dayTargets(user, date)),
          meals: meals.map(compactMeal),
        };
        if (date !== localDate(user.timezone)) return base;
        const { slots } = await this.menus.menu(user);
        return { ...base, suggestedMenu: slots.filter((s) => s.status === 'open').map((s) => ({
          meal: s.mealType,
          options: s.options.slice(0, 3).map((o) => `${o.title} (${o.items.map((i) => `${i.portionDescription} ${i.name}`).join('; ')}) ${o.energyKcal} kcal, ${o.proteinGrams} g prot`),
        })) };
      },
      logMeal: async ({ mealType, date, time, items, source, replacesMealId }) => {
        const sameDay = await loadMeals(db, user, { localDate: { date, timezone: user.timezone } });
        // a conversa antiga volta ao modelo a cada mensagem: a mesma refeição não entra duas vezes
        const key = (m: Pick<Meal, 'items'>) => m.items.map((i) => `${i.name}:${Math.round(i.energyKcal)}`).sort().join('|');
        const dup = sameDay.find((m) => m.mealType === mealType && m.id !== replacesMealId && key(m) === key({ items: items as Meal['items'] }));
        if (dup) return { id: dup.id, duplicate: true };
        const at = date === localDate(user.timezone) && mealType === 'other' && !time ? new Date() : localInstant(user.timezone, date, time ?? MEAL_TIME[mealType]);
        const meal = await insertMeal(db, user, { eatenAt: new Date(Math.min(at.getTime(), Date.now())), mealType, source, items, replacesId: replacesMealId });
        if (!meal) throw new Error('a refeição a corrigir não existe mais');
        return { id: meal.id, duplicate: false };
      },
      getMenu: async ({ days }) => (await this.menus.week(user)).days.slice(0, days).map((d) => ({
        date: d.date,
        meals: d.slots.map((s) => {
          const o = s.options[0];
          return { meal: s.mealType, status: s.status, custom: s.custom?.scope ?? null, title: o?.title ?? null, kcal: o?.energyKcal ?? null, proteinG: o?.proteinGrams ?? null, items: (o?.items ?? []).map((i) => `${i.portionDescription} ${i.name}`) };
        }),
      })),
      draftMenuChange: async (request) => this.menus.draft(user, request),
      getMealHistory: async ({ from, to, food }) => {
        // folga de 1 dia no banco (fuso); o corte exato é feito pela data local
        const local = (m: Meal) => localDate(user.timezone, new Date(m.eatenAt));
        const list = (await loadMeals(db, user, { since: new Date(Date.parse(`${from}T00:00:00Z`) - 86_400_000) })).filter((m) => local(m) >= from && local(m) <= to);
        const wanted = food && normalizeText(food);
        const byDay = new Map<string, Meal[]>();
        const names = new Map<string, number>();
        for (const m of list) {
          byDay.set(local(m), [...(byDay.get(local(m)) ?? []), m]);
          for (const n of new Set(m.items.map((i) => i.name))) names.set(n, (names.get(n) ?? 0) + 1);
        }
        const days = [...byDay].sort(([a], [b]) => a.localeCompare(b)).map(([date, ms]) => {
          const t = sumTotals(ms);
          return { date, kcal: Math.round(t.energyKcal), proteinG: Math.round(t.proteinGrams), meals: ms.filter((m) => !wanted || m.items.some((i) => normalizeText(i.name).includes(wanted))).map(compactMeal) };
        });
        const avg = (k: 'kcal' | 'proteinG') => (days.length ? Math.round(days.reduce((s, d) => s + d[k], 0) / days.length) : null);
        return {
          daysLogged: days.length, avgKcal: avg('kcal'), avgProteinG: avg('proteinG'), days,
          topFoods: [...names].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([name, times]) => ({ name, times })),
        };
      },
      findOpenWorkout: async () => (await loadWorkouts(db, user, { status: 'in_progress', limit: 1 }))[0] ?? null,
      findMeal: async ({ id }) => {
        const [row] = await db.select({ at: meals.eatenAt }).from(meals).where(and(owned(meals, user), eq(meals.id, id))).limit(1);
        if (!row) return null;
        const date = localDate(user.timezone, row.at);
        const meal = (await loadMeals(db, user, { localDate: { date, timezone: user.timezone } })).find((m) => m.id === id);
        return meal ? { ...compactMeal(meal), date } : null;
      },
      logProgress: async ({ date, weightKg, measurements, confirmed }) => {
        const entries = await loadProgress(db, user, { limit: 60 });
        const last = entries.find((p) => p.weightKg !== null && localDate(user.timezone, new Date(p.recordedAt)) !== date);
        // "812" em vez de "81,2" estragaria tendência e metas
        if (weightKg !== undefined && !confirmed && last?.weightKg && Math.abs(weightKg / last.weightKg - 1) > 0.08) return { suspicious: true as const, lastKg: last.weightKg };
        const from = localInstant(user.timezone, date, '00:00');
        const until = new Date(from.getTime() + 86_400_000 - 1);
        const [same] = await db.select().from(progressEntries)
          .where(and(owned(progressEntries, user), gte(progressEntries.recordedAt, from), lte(progressEntries.recordedAt, until))).orderBy(desc(progressEntries.recordedAt)).limit(1);
        if (same) {
          await db.update(progressEntries).set({ weightKg: weightKg ?? same.weightKg, measurements: { ...(same.measurements as object | null), ...measurements }, updatedAt: new Date() }).where(eq(progressEntries.id, same.id));
          return { id: same.id, updated: true };
        }
        const recordedAt = date === localDate(user.timezone) ? new Date() : localInstant(user.timezone, date, '08:00');
        const [row] = await db.insert(progressEntries).values({ tenantId: user.tenantId, userId: user.userId, recordedAt, weightKg: weightKg ?? null, measurements }).returning({ id: progressEntries.id });
        return { id: row!.id, updated: false };
      },
      logCheckIn: async (input) => {
        const date = localDate(user.timezone);
        const current = await findCheckInByDate(db, user, date);
        const need = { sleepQuality: 'sono', energy: 'energia', soreness: 'dor muscular' } as const;
        const missing = (Object.keys(need) as Array<keyof typeof need>).filter((k) => input[k] === undefined && !current);
        if (missing.length) return { missing: missing.map((k) => need[k]) };
        const values = {
          sleepQuality: (input.sleepQuality ?? current?.sleepQuality)!, sleepHours: input.sleepHours ?? current?.sleepHours ?? null,
          energy: (input.energy ?? current?.energy)!, soreness: (input.soreness ?? current?.soreness)!, stress: input.stress ?? current?.stress ?? 3,
          painLocations: input.painLocations ?? current?.painLocations ?? [], notes: input.notes ?? current?.notes ?? '',
        };
        // sem o evento de check-in: o coach já está respondendo a esta conversa
        const [row] = await db.insert(checkIns).values({ tenantId: user.tenantId, userId: user.userId, date, ...values })
          .onConflictDoUpdate({ target: [checkIns.userId, checkIns.date], set: { ...values, updatedAt: new Date() } }).returning();
        return { checkIn: toCheckIn(row!) };
      },
      getCheckIns: async ({ days }) => loadCheckIns(db, user, { sinceDate: localDate(user.timezone, daysAgo(days)) }),
      getPeriodSummary: async ({ months, endMonthsAgo, bucket }) => {
        const today = localDate(user.timezone);
        const start = monthStart(today, endMonthsAgo + months - 1);
        const end = endMonthsAgo > 0 ? monthStart(today, endMonthsAgo - 1) : '9999-12-31';
        // folga de 1 dia no banco (fuso); o corte exato é feito pela data local
        const since = new Date(Date.parse(`${start}T00:00:00Z`) - 86_400_000);
        const inside = (date: string) => date >= start && date < end;
        const local = (iso: string) => localDate(user.timezone, new Date(iso));
        const [ws, progress, checkInList, mealList, activityList] = await Promise.all([
          loadWorkouts(db, user, { since, status: 'completed' }), loadProgress(db, user, { since }),
          loadCheckIns(db, user, { sinceDate: start }), loadMeals(db, user, { since }),
          loadActivities(db, user, { sinceDate: start }),
        ]);
        return summarizePeriods({
          timezone: user.timezone, bucket,
          workouts: ws.filter((w) => inside(local(w.completedAt ?? w.startedAt))),
          progress: progress.filter((p) => inside(local(p.recordedAt))),
          checkIns: checkInList.filter((c) => inside(c.date)),
          activities: activityList.filter((a) => inside(a.date)),
          meals: mealList.filter((m) => inside(local(m.eatenAt))),
        });
      },
      searchHistory: async ({ query, limit }) => {
        // % e _ digitados são texto, não curingas
        const pattern = `%${query.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
        const like = (column: AnyPgColumn): SQL => sql`${column} ilike ${pattern}`;
        const [chat, days, sessions] = await Promise.all([
          db.select({ at: coachMessages.createdAt, text: coachMessages.content }).from(coachMessages)
            .where(and(owned(coachMessages, user), eq(coachMessages.role, 'user'), like(coachMessages.content)))
            .orderBy(asc(coachMessages.createdAt)).limit(limit),
          db.select({ date: checkIns.date, text: checkIns.notes }).from(checkIns)
            .where(and(owned(checkIns, user), like(checkIns.notes))).orderBy(asc(checkIns.date)).limit(limit),
          db.select({ at: workouts.startedAt, text: workouts.notes }).from(workouts)
            .where(and(owned(workouts, user), like(workouts.notes))).orderBy(asc(workouts.startedAt)).limit(limit),
        ]);
        const hits: HistoryHit[] = [
          ...chat.map((r) => ({ date: localDate(user.timezone, r.at), source: 'chat' as const, text: r.text })),
          ...days.map((r) => ({ date: r.date, source: 'check_in' as const, text: r.text ?? '' })),
          ...sessions.flatMap((r) => (r.at ? [{ date: localDate(user.timezone, r.at), source: 'workout' as const, text: r.text ?? '' }] : [])),
        ];
        return hits.sort((a, b) => a.date.localeCompare(b.date)).slice(0, limit).map((h) => ({ ...h, text: h.text.slice(0, 300) }));
      },
      getActivePlan: async () => activeTrainingPlan(db, user),
      getMetrics: opts.getMetrics ?? (async () => {
        throw new Error('getMetrics indisponível neste contexto');
      }),
      saveMemoryNote: async (note) => {
        if (note.replacesId) {
          const now = new Date();
          // createdAt também muda: a nota passa a valer a partir de hoje
          const [updated] = await db.update(coachNotes).set({ category: note.category, content: note.content.slice(0, 1000), createdAt: now, updatedAt: now })
            .where(and(owned(coachNotes, user), eq(coachNotes.id, note.replacesId))).returning({ id: coachNotes.id });
          if (!updated) throw new Error('nota a substituir não existe mais');
          return { id: updated.id };
        }
        const [total] = await db.select({ n: count() }).from(coachNotes).where(owned(coachNotes, user));
        if (Number(total?.n ?? 0) >= MAX_NOTES_PER_USER) throw new Error('memória cheia; não salve novas notas');
        const [row] = await db.insert(coachNotes).values({
          tenantId: user.tenantId, userId: user.userId, category: note.category, content: note.content.slice(0, 1000),
        }).returning({ id: coachNotes.id });
        return { id: row!.id };
      },
      createProposal: async (p) => db.transaction(async (tx) => {
        // Lock por usuário: dedupe + insert atômicos mesmo com execuções concorrentes (inclusive em outra instância).
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`proposal:${user.userId}`}))`);
        // Evita duplicar proposta pendente idêntica (ex.: alerta e revisão semanal na mesma semana)
        const pending = await tx.select({ id: coachProposals.id, payload: coachProposals.payload }).from(coachProposals)
          .where(and(owned(coachProposals, user), eq(coachProposals.status, 'pending')));
        const key = stableStringify(p.payload);
        const dup = pending.find((x) => stableStringify(x.payload) === key);
        if (dup) return { id: dup.id };
        const [row] = await tx.insert(coachProposals).values({
          tenantId: user.tenantId, userId: user.userId, kind: p.kind, title: p.title, rationale: p.rationale,
          evidence: p.evidence, payload: p.payload, aiRunId: opts.aiRunId ?? null,
        }).returning({ id: coachProposals.id });
        return { id: row!.id };
      }),
      flagSafety: async ({ rule, severity, context }) => {
        // contexto curto: evita virar segunda cópia de conteúdo sensível
        await db.insert(safetyFlags).values({
          tenantId: user.tenantId, userId: user.userId, aiRunId: opts.aiRunId ?? null, rule, severity,
          context: { summary: context.slice(0, 300) },
        });
      },
    };
  }
}
