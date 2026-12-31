import {
  measurementsSchema,
  type BodyScan, type BodySnapshot, type Interview, type Measurements, type ProgressEntry, type TimelineDay, type TimelineEvent, type TrainingPlan, type Workout,
} from '@linesfit/contracts';
import { localDate } from './util.js';

export interface TimelineInput {
  timezone: string;
  /** primeira e última versão da entrevista */
  first: { interview: Interview; at: string };
  latest: Interview;
  progress: ProgressEntry[];
  scans: BodyScan[];
  workouts: Workout[];
  plans: TrainingPlan[];
}

const MAX_RECORDS_PER_DAY = 3;
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Maior carga já usada em cada exercício. A primeira vez é ponto de partida, não recorde. */
function loadRecords(workouts: Workout[], day: (iso: string) => string): Map<string, TimelineEvent[]> {
  const best = new Map<string, number>();
  const out = new Map<string, Array<Extract<TimelineEvent, { type: 'record' }>>>();
  for (const w of workouts.filter((x) => x.status === 'completed').sort((a, b) => byText(a.startedAt, b.startedAt))) {
    const top = new Map<string, { name: string; loadKg: number; repetitions: number }>();
    for (const s of w.sets) {
      if (!s.loadKg || !s.repetitions) continue;
      const cur = top.get(s.exerciseId);
      if (!cur || s.loadKg > cur.loadKg || (s.loadKg === cur.loadKg && s.repetitions > cur.repetitions)) top.set(s.exerciseId, { name: s.exerciseName, loadKg: s.loadKg, repetitions: s.repetitions });
    }
    const date = day(w.startedAt);
    for (const [id, t] of top) {
      const previousKg = best.get(id);
      if (previousKg !== undefined && t.loadKg > previousKg) {
        // dois treinos no mesmo dia: fica o maior, contado desde a marca anterior ao dia
        const list = out.get(date) ?? [];
        const same = list.find((e) => e.exercise === t.name);
        if (same) Object.assign(same, { loadKg: t.loadKg, repetitions: t.repetitions });
        else list.push({ type: 'record', exercise: t.name, loadKg: t.loadKg, repetitions: t.repetitions, previousKg });
        out.set(date, list);
      }
      if (previousKg === undefined || t.loadKg > previousKg) best.set(id, t.loadKg);
    }
  }
  return new Map([...out].map(([d, list]) => [d, list.sort((a, b) => b.loadKg / b.previousKg - a.loadKg / a.previousKg).slice(0, MAX_RECORDS_PER_DAY)]));
}

/** Um item por dia com algo registrado, do mais recente ao mais antigo. */
export function buildTimeline(i: TimelineInput): TimelineDay[] {
  const day = (iso: string) => localDate(iso, i.timezone);
  const start = day(i.first.at);
  const progress = i.progress.map((p) => ({ ...p, date: day(p.recordedAt) })).sort((a, b) => byText(a.recordedAt, b.recordedAt));
  const scans = [...i.scans].sort((a, b) => byText(a.date, b.date) || byText(a.createdAt, b.createdAt));
  const analyzed = scans.filter((s) => s.status === 'complete');
  const records = loadRecords(i.workouts, day);
  const plans = new Map<string, TimelineEvent>();
  [...i.plans].filter((p) => p.status !== 'draft').sort((a, b) => a.version - b.version).forEach((p, n) => {
    const date = day(p.createdAt);
    // vários ajustes no mesmo dia viram um marco
    plans.set(date, { type: 'plan', name: p.content.name, first: n === 0 || (plans.get(date) as { first?: boolean } | undefined)?.first === true });
  });

  const dates = new Set([start, ...progress.map((p) => p.date), ...scans.map((s) => s.date), ...records.keys(), ...plans.keys()]);
  return [...dates].sort(byText).reverse().map((date) => {
    const today = progress.filter((p) => p.date === date);
    const events: TimelineEvent[] = [...(records.get(date) ?? [])];
    const plan = plans.get(date);
    if (plan) events.push(plan);
    if (date === start) events.push({ type: 'start' });
    return {
      date,
      weightKg: today.filter((p) => p.weightKg !== null).at(-1)?.weightKg ?? null,
      tape: measurementsSchema.parse(Object.assign({}, ...today.map((p) => p.measurements))),
      scans: scans.filter((s) => s.date === date).reverse(),
      events,
      snapshot: snapshotAt(date),
    };
  });

  /** O corpo como era conhecido naquele dia. Medida com fita em alguma data nunca é trocada pela da foto em outra. */
  function snapshotAt(date: string): BodySnapshot {
    const upTo = <T extends { date: string }>(xs: T[]) => xs.filter((x) => x.date <= date);
    const weighed = progress.filter((p) => p.weightKg !== null);
    const weightKg = upTo(weighed).at(-1)?.weightKg ?? i.first.interview.weightKg;
    // antes da primeira medição de cada medida, vale a primeira conhecida
    const tape: Measurements = Object.assign({}, i.latest.measurements, ...[...progress].reverse().map((p) => p.measurements), i.first.interview.measurements, ...upTo(progress).map((p) => p.measurements));
    const past = upTo(analyzed);
    const estimated: Measurements = Object.assign({}, ...[...analyzed].reverse().map((s) => s.estimated), ...past.map((s) => s.estimated));
    const fat = (past.filter((s) => s.bodyFat).at(-1) ?? analyzed.find((s) => s.bodyFat))?.bodyFat ?? null;
    return {
      date, heightCm: i.latest.heightCm, weightKg, measurements: { ...estimated, ...tape },
      estimatedKeys: Object.keys(estimated).filter((k) => !(k in tape)), bodyFatPct: fat ? (fat.low + fat.high) / 2 : null,
    };
  }
}
