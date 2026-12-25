import type { Alert, CheckIn, Goal, Meal, MetricLine, MetricPoint, MuscleGroup, MuscleState, ProgressEntry, StatusLevel, StatusSignal, Workout } from '@linesfit/contracts';
import { MUSCLE_GROUPS } from '@linesfit/contracts';
import type { HistoryInput } from './types.js';
import { findExercise } from './catalog.js';
import { exerciseSessions } from './progression.js';
import {
  DAY_MS, JOINT_LABELS, addDays, completedWorkouts, dayNumber, fmt, isoWeekKey, localDate, mean, round,
  signedPct, weekStart, weeklyTargetSets, workoutTime,
} from './util.js';

/* ------------------------------ e1RM -------------------------------- */

/** Epley. Reps above 12 are capped at 12 (estimate becomes conservative/limited). */
export function estimateOneRepMax(loadKg: number, reps: number): number {
  if (!(loadKg > 0) || !(reps > 0)) return 0;
  if (reps === 1) return round(loadKg, 1);
  const r = Math.min(reps, 12);
  return round(loadKg * (1 + r / 30), 1);
}

function sessionE1rm(sets: Workout['sets']): number | null {
  let best = 0;
  for (const s of sets) {
    if (s.loadKg && s.repetitions) best = Math.max(best, estimateOneRepMax(s.loadKg, s.repetitions));
  }
  return best > 0 ? best : null;
}

/** main lifts: up to 4 most frequent loaded compound exercises */
function mainLifts(workouts: Workout[]): string[] {
  const freq = new Map<string, number>();
  for (const w of completedWorkouts(workouts)) {
    const ids = new Set(w.sets.filter((s) => (s.loadKg ?? 0) > 0 && (s.repetitions ?? 0) > 0).map((s) => s.exerciseId));
    for (const id of ids) if (findExercise(id)?.kind === 'compound') freq.set(id, (freq.get(id) ?? 0) + 1);
  }
  return [...freq.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 4).map(([id]) => id);
}

/** best e1RM per main lift within [fromDay, toDay] (inclusive local day numbers), summed over lifts present in both windows */
function e1rmChange(input: HistoryInput, recentDays: number, baselineDays: number): { pct: number; lifts: number } | null {
  const today = dayNumber(localDate(input.now, input.timezone));
  const lifts = mainLifts(input.workouts);
  let recentSum = 0;
  let baseSum = 0;
  let count = 0;
  for (const id of lifts) {
    let recent = 0;
    let base = 0;
    for (const s of exerciseSessions(id, input.workouts)) {
      const d = today - dayNumber(localDate(s.date, input.timezone));
      const e = sessionE1rm(s.sets) ?? 0;
      if (d < recentDays) recent = Math.max(recent, e);
      else if (d < recentDays + baselineDays) base = Math.max(base, e);
    }
    if (recent > 0 && base > 0) { recentSum += recent; baseSum += base; count++; }
  }
  if (count === 0) return null;
  return { pct: (recentSum / baseSum - 1) * 100, lifts: count };
}

/* ---------------------------- helpers -------------------------------- */

interface Ctx { today: string; todayN: number; tz: string }
function ctxOf(input: HistoryInput): Ctx {
  const today = localDate(input.now, input.timezone);
  return { today, todayN: dayNumber(today), tz: input.timezone };
}

function daysAgo(ctx: Ctx, iso: string): number {
  return ctx.todayN - dayNumber(localDate(iso, ctx.tz));
}

function plannedDaysPerWeek(input: HistoryInput): number {
  return input.activePlan?.content.days.length ?? input.interview.daysPerWeek;
}

/** adherence over the last `windowDays`, scaled by plan age; null if too early to judge */
function adherence(input: HistoryInput, ctx: Ctx, windowDays = 14): { completed: number; planned: number; pct: number } | null {
  const plan = input.activePlan;
  if (!plan) return null;
  const planAge = daysAgo(ctx, plan.createdAt) + 1;
  const effectiveDays = Math.min(windowDays, Math.max(0, planAge));
  const planned = Math.round((plannedDaysPerWeek(input) * effectiveDays) / 7);
  if (planned < 2) return null;
  const completed = completedWorkouts(input.workouts).filter((w) => {
    const d = daysAgo(ctx, w.completedAt ?? w.startedAt);
    return d >= 0 && d < effectiveDays;
  }).length;
  return { completed, planned, pct: Math.min(100, Math.round((completed / planned) * 100)) };
}

/** goal-specific weekly weight-change band in % body weight per week (spec §6) */
export function weightRateBand(goal: Goal): [number, number] {
  switch (goal) {
    case 'hypertrophy': return [0.1, 0.35];
    case 'strength': return [0, 0.35];
    case 'fat_loss': return [-1, -0.5];
    default: return [-0.25, 0.25];
  }
}

function weightEntries(progress: ProgressEntry[]): Array<{ t: number; kg: number; at: string }> {
  return progress
    .filter((p): p is ProgressEntry & { weightKg: number } => typeof p.weightKg === 'number')
    .map((p) => ({ t: new Date(p.recordedAt).getTime(), kg: p.weightKg, at: p.recordedAt }))
    .sort((a, b) => a.t - b.t);
}

export const EMA_ALPHA = 0.25;

function emaSeries(entries: Array<{ t: number; kg: number; at: string }>): Array<{ t: number; ema: number; at: string }> {
  const out: Array<{ t: number; ema: number; at: string }> = [];
  let ema: number | null = null;
  for (const e of entries) {
    ema = ema === null ? e.kg : EMA_ALPHA * e.kg + (1 - EMA_ALPHA) * ema;
    out.push({ t: e.t, ema, at: e.at });
  }
  return out;
}

/** EMA (α≈0.25) and weekly rate (% of body weight / week) from the EMA over up to the last 28 days */
export function weightTrend(progress: ProgressEntry[]): { emaKg: number | null; weeklyRatePct: number | null } {
  const series = emaSeries(weightEntries(progress));
  const last = series[series.length - 1];
  if (!last) return { emaKg: null, weeklyRatePct: null };
  const windowStart = last.t - 28 * DAY_MS;
  const ref = series.find((s) => s.t >= windowStart) ?? series[0];
  let weeklyRatePct: number | null = null;
  if (ref && ref !== last) {
    const days = (last.t - ref.t) / DAY_MS;
    if (days >= 6) weeklyRatePct = round(((last.ema / ref.ema - 1) * 100 * 7) / days, 2);
  }
  return { emaKg: round(last.ema, 2), weeklyRatePct };
}

function signal(area: StatusSignal['area'], level: StatusLevel, headline: string, detail: string, value: number | null = null, unit: string | null = null): StatusSignal {
  return { area, level, headline, detail, value, unit };
}

const downgrade = (l: StatusLevel): StatusLevel => (l === 'on_track' ? 'attention' : l === 'attention' ? 'off_track' : l);

/* --------------------------- status signals --------------------------- */

function mealDayTotals(meals: Meal[], tz: string): Map<string, { kcal: number; protein: number; count: number }> {
  const map = new Map<string, { kcal: number; protein: number; count: number }>();
  for (const m of meals) {
    const d = localDate(m.eatenAt, tz);
    const cur = map.get(d) ?? { kcal: 0, protein: 0, count: 0 };
    cur.kcal += m.energyKcal;
    cur.protein += m.proteinGrams;
    cur.count += 1;
    map.set(d, cur);
  }
  return map;
}

function checkInScore(c: CheckIn): number {
  return (c.sleepQuality + c.energy + (6 - c.soreness)) / 3;
}

export function computeStatusSignals(input: HistoryInput): StatusSignal[] {
  const ctx = ctxOf(input);
  return [trainingSignal(input, ctx), nutritionSignal(input, ctx), recoverySignal(input, ctx), bodySignal(input)];
}

function trainingSignal(input: HistoryInput, ctx: Ctx): StatusSignal {
  const adh = adherence(input, ctx);
  if (!adh) {
    return signal('training', 'insufficient_data', input.activePlan ? 'Plano recém-iniciado' : 'Sem plano ativo', input.activePlan ? 'Ainda é cedo para medir aderência; registre seus treinos.' : 'Gere um plano para acompanharmos sua aderência.');
  }
  let level: StatusLevel = adh.pct >= 80 ? 'on_track' : adh.pct >= 60 ? 'attention' : 'off_track';
  let detail = `${adh.completed} de ${adh.planned} treinos planejados nos últimos 14 dias.`;
  const change = e1rmChange(input, 14, 28);
  if (change) {
    detail += ` Força dos principais: ${signedPct(change.pct)} vs. semanas anteriores.`;
    if (change.pct < -5) level = downgrade(level);
  }
  return signal('training', level, `Aderência ${adh.pct}% em 14 dias`, detail, adh.pct, '%');
}

function nutritionSignal(input: HistoryInput, ctx: Ctx): StatusSignal {
  const targets = input.nutritionTargets;
  if (!targets) return signal('nutrition', 'insufficient_data', 'Sem meta de nutrição', 'Defina suas metas para acompanharmos a alimentação.');
  const totals = mealDayTotals(input.meals, ctx.tz);
  const days: Array<{ kcal: number; protein: number }> = [];
  for (let k = 1; k <= 7; k++) {
    const d = totals.get(addDays(ctx.today, -k));
    if (d) days.push(d);
  }
  if (days.length < 3) return signal('nutrition', 'insufficient_data', 'Poucos dias registrados', `Registre refeições em pelo menos 3 dos últimos 7 dias (hoje: ${days.length}).`);
  const kcal = mean(days.map((d) => d.kcal)) ?? 0;
  const protein = mean(days.map((d) => d.protein)) ?? 0;
  const kcalRatio = kcal / targets.energyKcal;
  const protRatio = protein / targets.proteinGrams;
  const dev = Math.abs(kcalRatio - 1);
  const level: StatusLevel = dev <= 0.1 && protRatio >= 0.9 ? 'on_track' : dev <= 0.2 && protRatio >= 0.8 ? 'attention' : 'off_track';
  const pct = Math.round(kcalRatio * 100);
  const headline = level === 'on_track' ? 'Alimentação na meta' : kcalRatio > 1.1 ? 'Calorias acima da meta' : kcalRatio < 0.9 ? 'Calorias abaixo da meta' : 'Proteína abaixo da meta';
  const detail = `Média de ${days.length} dias: ${Math.round(kcal)} kcal (${pct}% da meta de ${targets.energyKcal}) e ${Math.round(protein)} g de proteína (meta ${targets.proteinGrams} g).`;
  return signal('nutrition', level, headline, detail, pct, '%');
}

function recoverySignal(input: HistoryInput, ctx: Ctx): StatusSignal {
  const recent = input.checkIns.filter((c) => { const d = ctx.todayN - dayNumber(c.date); return d >= 0 && d < 7; });
  if (recent.length < 2) return signal('recovery', 'insufficient_data', 'Poucos check-ins', 'Faça o check-in diário para acompanharmos sono, energia e dor.');
  const score = mean(recent.map(checkInScore)) ?? 0;
  const sleep = mean(recent.map((c) => c.sleepQuality)) ?? 0;
  const energy = mean(recent.map((c) => c.energy)) ?? 0;
  const painDays = recent.filter((c) => c.painLocations.length > 0).length;
  let level: StatusLevel = score >= 3.5 ? 'on_track' : score >= 2.5 ? 'attention' : 'off_track';
  if (painDays >= 2) level = downgrade(level);
  const headline = level === 'on_track' ? 'Recuperação boa' : painDays >= 2 ? 'Dor recorrente na semana' : sleep < 3 ? 'Sono abaixo do ideal' : 'Recuperação em atenção';
  const detail = `Últimos ${recent.length} check-ins: sono ${fmt(sleep)}/5, energia ${fmt(energy)}/5${painDays ? `, dor em ${painDays} dia(s)` : ''}.`;
  return signal('recovery', level, headline, detail, round(score, 1), '/5');
}

function bodySignal(input: HistoryInput): StatusSignal {
  const entries = weightEntries(input.progress);
  const span = entries.length >= 2 ? ((entries[entries.length - 1]?.t ?? 0) - (entries[0]?.t ?? 0)) / DAY_MS : 0;
  const trend = weightTrend(input.progress);
  if (entries.length < 3 || span < 10 || trend.weeklyRatePct === null) {
    return signal('body', 'insufficient_data', 'Poucas pesagens', 'Pese-se 2–3x por semana por pelo menos 10 dias para calcularmos a tendência.');
  }
  const rate = trend.weeklyRatePct;
  const [lo, hi] = weightRateBand(input.interview.goal);
  const level: StatusLevel = rate >= lo && rate <= hi ? 'on_track' : rate >= lo - 0.25 && rate <= hi + 0.25 ? 'attention' : 'off_track';
  const headline = `Peso ${signedPct(rate, 2)}/sem`;
  const detail = `Tendência (média móvel) ${fmt(trend.emaKg ?? 0)} kg. Faixa-alvo para seu objetivo: ${signedPct(lo, 2)} a ${signedPct(hi, 2)} por semana.`;
  return signal('body', level, headline, detail, rate, '%/sem');
}

/* ------------------------------ alerts -------------------------------- */

export function detectAlerts(input: HistoryInput): Alert[] {
  const ctx = ctxOf(input);
  const week = isoWeekKey(ctx.today);
  const key = (kind: Alert['kind'], subject: string): string => `${kind}:${subject}:${week}`;
  const alerts: Alert[] = [];
  const plan = input.activePlan;
  const planAge = plan ? daysAgo(ctx, plan.createdAt) : 0;

  // stagnation: no e1RM increase across the last 3 sessions spanning ≥ 14 days
  const planIds = plan ? [...new Set(plan.content.days.flatMap((d) => d.exercises.map((e) => e.exerciseId)))] : mainLifts(input.workouts);
  for (const id of planIds) {
    const sessions = exerciseSessions(id, input.workouts).map((s) => ({ date: s.date, e1rm: sessionE1rm(s.sets) })).filter((s): s is { date: string; e1rm: number } => s.e1rm !== null);
    if (sessions.length < 4) continue;
    const window = sessions.slice(-3);
    const before = sessions.slice(0, -3);
    const reference = Math.max(...before.map((s) => s.e1rm));
    const refSession = before[before.length - 1];
    const lastSession = window[window.length - 1];
    if (!refSession || !lastSession) continue;
    const spanDays = (new Date(lastSession.date).getTime() - new Date(refSession.date).getTime()) / DAY_MS;
    if (spanDays < 14) continue;
    if (Math.max(...window.map((s) => s.e1rm)) <= reference) {
      const name = findExercise(id)?.name ?? id;
      alerts.push({
        kind: 'stagnation', severity: 'warning', exerciseId: id,
        message: `Sem evolução em ${name} nas últimas 3 sessões.`,
        evidence: [`e1RM: ${[refSession, ...window].map((s) => `${fmt(s.e1rm)} kg`).join(' → ')}`, `Melhor e1RM anterior: ${fmt(reference)} kg`],
        dedupeKey: key('stagnation', id),
      });
    }
  }

  // high effort: average RPE ≥ 9 in both of the last two weeks, or e1RM drop > 5%
  const rpeWeek = (offset: number): number | null => {
    const vals: number[] = [];
    for (const w of completedWorkouts(input.workouts)) {
      const d = daysAgo(ctx, w.completedAt ?? w.startedAt);
      if (d < offset || d >= offset + 7) continue;
      const setRpes = w.sets.map((s) => s.rpe).filter((r): r is number => r !== null);
      if (setRpes.length) vals.push(...setRpes);
      else if (w.perceivedEffort !== null) vals.push(w.perceivedEffort);
    }
    return vals.length >= 3 ? mean(vals) : null;
  };
  const w1 = rpeWeek(0);
  const w2 = rpeWeek(7);
  const drop = e1rmChange(input, 14, 28);
  const highRpe = w1 !== null && w2 !== null && w1 >= 9 && w2 >= 9;
  const e1rmDrop = drop !== null && drop.pct < -5;
  if (highRpe || e1rmDrop) {
    const evidence: string[] = [];
    if (w1 !== null && w2 !== null) evidence.push(`RPE médio: ${fmt(w2)} (semana passada) e ${fmt(w1)} (esta semana)`);
    if (drop) evidence.push(`Força dos principais: ${signedPct(drop.pct)} vs. 2–6 semanas atrás`);
    alerts.push({ kind: 'high_effort', severity: 'warning', message: highRpe ? 'Esforço muito alto por 2 semanas seguidas.' : 'Queda de força acima de 5%.', evidence, dedupeKey: key('high_effort', 'all') });
  }

  // recurring pain: same location ≥ 2 times in 14 days
  const painCount = new Map<string, string[]>();
  for (const c of input.checkIns) {
    const d = ctx.todayN - dayNumber(c.date);
    if (d < 0 || d >= 14) continue;
    for (const p of c.painLocations) painCount.set(p, [...(painCount.get(p) ?? []), c.date]);
  }
  for (const [loc, dates] of painCount) {
    if (dates.length < 2) continue;
    const label = JOINT_LABELS[loc as keyof typeof JOINT_LABELS] ?? loc;
    const exercise = plan?.content.days.flatMap((d) => d.exercises).find((e) => findExercise(e.exerciseId)?.stresses.includes(loc as never));
    const alert: Alert = {
      kind: 'recurring_pain', severity: 'warning',
      message: `Dor no(a) ${label} relatada ${dates.length} vezes em 14 dias.`,
      evidence: [`Check-ins com dor: ${dates.sort().join(', ')}`, ...(exercise ? [`${exercise.name} sobrecarrega essa região`] : [])],
      dedupeKey: key('recurring_pain', `${loc}${exercise ? `-${exercise.exerciseId}` : ''}`),
    };
    if (exercise) alert.exerciseId = exercise.exerciseId;
    alerts.push(alert);
  }

  // block finished
  if (plan) {
    const blockWeeks = plan.content.deload ? plan.content.weeks : 6;
    if (planAge >= blockWeeks * 7) {
      alerts.push({
        kind: 'block_finished', severity: 'info',
        message: plan.content.deload ? 'Semana de deload concluída: hora de voltar ao treino normal.' : `Você completou ${Math.floor(planAge / 7)} semanas no mesmo plano.`,
        evidence: [`Plano iniciado em ${localDate(plan.createdAt, ctx.tz)}`], dedupeKey: key('block_finished', plan.id),
      });
    }
  }

  // low adherence (needs ≥ 14 days of plan)
  const adh = adherence(input, ctx);
  if (plan && planAge >= 14 && adh && adh.pct < 60) {
    alerts.push({
      kind: 'low_adherence', severity: 'warning', message: `Aderência de ${adh.pct}% nas últimas 2 semanas.`,
      evidence: [`${adh.completed} de ${adh.planned} treinos planejados`], dedupeKey: key('low_adherence', 'all'),
    });
  }

  // missed workouts: ≥ 5 days without training while a plan is active
  if (plan && planAge >= 7) {
    const done = completedWorkouts(input.workouts);
    const last = done[done.length - 1];
    const since = last ? daysAgo(ctx, last.completedAt ?? last.startedAt) : planAge;
    if (since >= 5) {
      alerts.push({
        kind: 'missed_workouts', severity: 'info', message: `${since} dias sem treinar.`,
        evidence: [last ? `Último treino: ${localDate(last.completedAt ?? last.startedAt, ctx.tz)}` : 'Nenhum treino registrado neste plano'],
        dedupeKey: key('missed_workouts', 'all'),
      });
    }
  }

  // weight off target
  const body = bodySignal(input);
  if (body.level === 'off_track' && body.value !== null) {
    const [lo, hi] = weightRateBand(input.interview.goal);
    alerts.push({
      kind: 'weight_off_target', severity: 'warning',
      message: body.value > hi ? 'Peso subindo mais rápido que o planejado.' : body.value < lo ? 'Peso caindo mais rápido que o planejado.' : 'Peso fora da faixa-alvo.',
      evidence: [`Taxa semanal: ${signedPct(body.value, 2)}`, `Faixa-alvo: ${signedPct(lo, 2)} a ${signedPct(hi, 2)}`],
      dedupeKey: key('weight_off_target', 'all'),
    });
  }

  return alerts;
}

/* --------------------------- muscle states ---------------------------- */

export function computeMuscleStates(input: HistoryInput, focus: string[] = []): MuscleState[] {
  const nowMs = input.now.getTime();
  const weekly = new Map<MuscleGroup, number>();
  const lastTrained = new Map<MuscleGroup, number>();
  let workoutsInWindow = 0;
  for (const w of completedWorkouts(input.workouts)) {
    const wt = workoutTime(w);
    if (wt > nowMs) continue;
    const inWindow = nowMs - wt <= 7 * DAY_MS;
    if (inWindow) workoutsInWindow++;
    for (const s of w.sets) {
      if (!s.repetitions) continue;
      const ex = findExercise(s.exerciseId);
      if (!ex) continue;
      const t = s.completedAt ? new Date(s.completedAt).getTime() : wt;
      lastTrained.set(ex.primary, Math.max(lastTrained.get(ex.primary) ?? 0, t));
      if (!inWindow) continue;
      weekly.set(ex.primary, (weekly.get(ex.primary) ?? 0) + 1);
      for (const m of ex.secondary) weekly.set(m, (weekly.get(m) ?? 0) + 0.5);
    }
  }
  return MUSCLE_GROUPS.map((muscle) => {
    const weeklySets = round(weekly.get(muscle) ?? 0, 1);
    const targetSets = weeklyTargetSets(muscle, input.interview.experience);
    const last = lastTrained.get(muscle);
    let state: MuscleState['state'];
    if (last !== undefined && nowMs - last < 48 * 3_600_000) state = 'recovering';
    else if (focus.includes(muscle) || (workoutsInWindow >= 2 && weeklySets < targetSets * 0.35)) state = 'focus';
    else if (weeklySets >= targetSets * 0.6) state = 'trained';
    else state = 'idle';
    return { muscle, state, weeklySets, targetSets, lastTrainedAt: last !== undefined ? new Date(last).toISOString() : null };
  });
}

/* ---------------------------- metric lines ---------------------------- */

function trendOf(values: number[], thresholdPct: number): MetricLine['trend'] {
  if (values.length < 2) return 'unknown';
  const recent = values.slice(-3);
  const prev = values.slice(-6, -3);
  const a = mean(prev.length ? prev : values.slice(0, 1)) ?? 0;
  const b = mean(recent) ?? 0;
  if (a === 0) return 'unknown';
  const pct = (b / a - 1) * 100;
  return pct > thresholdPct ? 'up' : pct < -thresholdPct ? 'down' : 'flat';
}

export function computeMetricLines(input: HistoryInput): MetricLine[] {
  const ctx = ctxOf(input);
  const goal = input.interview.goal;

  // strength: weekly sum of best e1RM of main lifts (carry forward last known value)
  const lifts = mainLifts(input.workouts);
  const perWeek = new Map<string, Map<string, number>>();
  for (const id of lifts) {
    for (const s of exerciseSessions(id, input.workouts)) {
      const e = sessionE1rm(s.sets);
      if (!e) continue;
      const wk = weekStart(localDate(s.date, ctx.tz));
      const m = perWeek.get(wk) ?? new Map<string, number>();
      m.set(id, Math.max(m.get(id) ?? 0, e));
      perWeek.set(wk, m);
    }
  }
  const known = new Map<string, number>();
  const strengthPoints: MetricPoint[] = [...perWeek.keys()].sort().map((wk) => {
    for (const [id, v] of perWeek.get(wk) ?? []) known.set(id, v);
    return { date: wk, value: round([...known.values()].reduce((a, b) => a + b, 0), 1) };
  }).slice(-12);
  const strengthTrend = trendOf(strengthPoints.map((p) => p.value), 1);
  const strengthFav = strengthTrend === 'up' ? true : strengthTrend === 'down' ? false : strengthTrend === 'flat' && goal === 'fat_loss' ? true : null;

  // weight: EMA per day
  const ema = emaSeries(weightEntries(input.progress));
  const byDay = new Map<string, number>();
  for (const e of ema) byDay.set(localDate(e.at, ctx.tz), round(e.ema, 2));
  const weightPoints: MetricPoint[] = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, value]) => ({ date, value })).slice(-60);
  const rate = weightTrend(input.progress).weeklyRatePct;
  const weightTrendDir: MetricLine['trend'] = rate === null ? 'unknown' : rate > 0.1 ? 'up' : rate < -0.1 ? 'down' : 'flat';
  let weightFav: boolean | null = null;
  if (rate !== null) {
    const [lo, hi] = weightRateBand(goal);
    weightFav = rate >= lo - 0.1 && rate <= hi + 0.1 ? true : (goal === 'fat_loss' && weightTrendDir === 'up') || ((goal === 'hypertrophy' || goal === 'strength') && weightTrendDir === 'down') ? false : null;
  }

  // nutrition: % of kcal target per logged day (last 28 days)
  const nutritionPoints: MetricPoint[] = [];
  const target = input.nutritionTargets?.energyKcal;
  if (target) {
    const totals = mealDayTotals(input.meals, ctx.tz);
    for (const [date, t] of [...totals.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      const d = ctx.todayN - dayNumber(date);
      if (d >= 0 && d < 28) nutritionPoints.push({ date, value: Math.round((t.kcal / target) * 100) });
    }
  }
  const recentNut = mean(nutritionPoints.slice(-7).map((p) => p.value));
  const nutritionTrend = trendOf(nutritionPoints.map((p) => p.value), 5);
  const nutritionFav = recentNut === null ? null : Math.abs(recentNut - 100) <= 10;

  // recovery: daily check-in score
  const recoveryPoints: MetricPoint[] = [...input.checkIns]
    .filter((c) => ctx.todayN - dayNumber(c.date) < 60)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((c) => ({ date: c.date, value: round(checkInScore(c), 2) }));
  const recoveryTrend = trendOf(recoveryPoints.map((p) => p.value), 5);
  const recAvg = mean(recoveryPoints.slice(-7).map((p) => p.value));
  const recoveryFav = recoveryTrend === 'up' ? true : recoveryTrend === 'down' ? false : recAvg !== null && recAvg >= 3.5 ? true : null;

  return [
    { id: 'strength', label: 'Força (e1RM dos principais)', unit: 'kg', trend: strengthTrend, favorable: strengthFav, points: strengthPoints },
    { id: 'weight', label: 'Peso (tendência)', unit: 'kg', trend: weightTrendDir, favorable: weightFav, points: weightPoints },
    { id: 'nutrition', label: 'Calorias vs. meta', unit: '%', trend: target ? nutritionTrend : 'unknown', favorable: nutritionFav, points: nutritionPoints },
    { id: 'recovery', label: 'Recuperação (check-ins)', unit: '/5', trend: recoveryTrend, favorable: recoveryFav, points: recoveryPoints },
  ];
}

/* ------------------------------ streak -------------------------------- */

/** consecutive ISO weeks with ≥ 2 completed workouts and ≥ 1 progress entry (weight/measurement) */
export function streakWeeks(input: HistoryInput): number {
  const ctx = ctxOf(input);
  const workoutsPerWeek = new Map<string, number>();
  for (const w of completedWorkouts(input.workouts)) {
    const wk = isoWeekKey(localDate(w.completedAt ?? w.startedAt, ctx.tz));
    workoutsPerWeek.set(wk, (workoutsPerWeek.get(wk) ?? 0) + 1);
  }
  const progressWeeks = new Set(
    input.progress
      .filter((p) => p.weightKg !== null || Object.keys(p.measurements ?? {}).length > 0)
      .map((p) => isoWeekKey(localDate(p.recordedAt, ctx.tz))),
  );
  const qualifies = (wk: string): boolean => (workoutsPerWeek.get(wk) ?? 0) >= 2 && progressWeeks.has(wk);
  let cursor = weekStart(ctx.today);
  let streak = 0;
  if (qualifies(isoWeekKey(cursor))) streak++;
  cursor = addDays(cursor, -7);
  while (qualifies(isoWeekKey(cursor))) { streak++; cursor = addDays(cursor, -7); }
  return streak;
}

