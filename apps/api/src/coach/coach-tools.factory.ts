import { Injectable } from '@nestjs/common';
import { and, coachNotes, coachProposals, count, eq, safetyFlags, sql, type Database } from '@linesfit/database';
import { estimateOneRepMax } from '@linesfit/engine';
import { daysAgo, localDate } from '../common/time.js';
import type { AuthUser } from '../common/types.js';
import { InjectDb } from '../database/database.module.js';
import { sumTotals } from '../domain/nutrition-math.js';
import {
  activeNutritionTargets, activeTrainingPlan, loadCheckIns, loadMeals, loadProgress, loadWorkouts, owned,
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

const e1rm = (loadKg: number, reps: number) => (reps <= 0 ? null : Math.round(estimateOneRepMax(loadKg, reps) * 10) / 10);

/**
 * Implementação das ferramentas do coach (CoachToolHandlers do engine), sempre escopadas ao usuário.
 * Passado para engine.runCoachAgent({ tools }). `getMetrics` é fornecido pelo CoachService (depende do histórico carregado).
 */
@Injectable()
export class CoachToolsFactory {
  constructor(@InjectDb() private readonly db: Database) {}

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
        return { ...sumTotals(meals), targets: await activeNutritionTargets(db, user) };
      },
      getCheckIns: async ({ days }) => loadCheckIns(db, user, { sinceDate: localDate(user.timezone, daysAgo(days)) }),
      getActivePlan: async () => activeTrainingPlan(db, user),
      getMetrics: opts.getMetrics ?? (async () => {
        throw new Error('getMetrics indisponível neste contexto');
      }),
      saveMemoryNote: async (note) => {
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
