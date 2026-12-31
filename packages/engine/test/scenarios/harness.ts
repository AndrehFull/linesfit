/**
 * Executa um cenário contra o engine (métricas, alertas, cargas, músculos, metas) e o coach em modo offline
 * (ou com um LlmClient, no script de avaliação), com ferramentas em memória que imitam a API.
 */
import type { Alert, CoachTrigger, LoadSuggestion, MuscleState, NutritionTargets, StatusSignal, Workout } from '@linesfit/contracts';
import type { CoachContext, CoachRunResult, CoachToolHandlers, HistoryInput, LlmClient, NoteDraft, ProposalDraft } from '../../src/types.js';
import {
  computeMuscleStates, computeNutritionTargets, computeStatusSignals, detectAlerts, estimateOneRepMax, runCoachAgent, suggestLoads, summarizePeriods,
} from '../../src/index.js';
import { exerciseSessions, formatPerformance } from '../../src/progression.js';
import { completedWorkouts, fmt, localDate } from '../../src/util.js';

export interface TriggerRun {
  trigger: CoachTrigger;
  userText?: string;
  result: CoachRunResult;
  proposals: ProposalDraft[];
  notes: NoteDraft[];
  flags: Array<{ rule: string; severity: string; context: string }>;
}

export interface ScenarioOutput {
  id: string;
  title: string;
  description: string;
  signals: StatusSignal[];
  alerts: Alert[];
  nextDayKey: string | null;
  loads: Array<LoadSuggestion & { name: string }>;
  muscles: MuscleState[];
  targets: NutritionTargets;
  activeTargets: NutritionTargets | null;
  runs: TriggerRun[];
}

export interface MemoryTools extends CoachToolHandlers {
  proposals: ProposalDraft[];
  notes: NoteDraft[];
  flags: Array<{ rule: string; severity: string; context: string }>;
}

/** ferramentas em memória, escopadas ao histórico do cenário (mesma semântica da API, incl. dedupe de propostas pendentes) */
export function memoryTools(h: HistoryInput, metrics: () => { signals: StatusSignal[]; alerts: Alert[]; muscles: MuscleState[] }, pending: ProposalDraft[] = []): MemoryTools {
  const proposals: ProposalDraft[] = [];
  const notes: NoteDraft[] = [];
  const flags: MemoryTools['flags'] = [];
  let n = 0;
  const since = (days: number) => h.now.getTime() - days * 86_400_000;
  return {
    proposals, notes, flags,
    async getMenu() { return []; },
    async draftMenuChange() { return { ok: false as const, error: 'sem cardápio neste teste' }; },
    async getMealHistory() { return { daysLogged: 0, avgKcal: null, avgProteinG: null, days: [], topFoods: [] }; },
    async findMeal() { return null; },
    async findOpenWorkout() { return null; },
    async logProgress() { return { id: 'progress', updated: false }; },
    async logCheckIn() { return { missing: ['sono'] }; },
    async logMeal() { return { id: 'meal', duplicate: false }; },
    async getRecentWorkouts({ limit }) {
      return [...completedWorkouts(h.workouts)].reverse().slice(0, limit);
    },
    async getExerciseHistory({ exerciseId, limit }) {
      return exerciseSessions(exerciseId, h.workouts).slice(-limit).reverse().map((s) => {
        const best = s.sets.reduce((b, x) => Math.max(b, estimateOneRepMax(x.loadKg ?? 0, x.repetitions ?? 0)), 0);
        return { date: localDate(s.date, h.timezone), topSet: formatPerformance(s.sets) ?? '', e1rm: best || null };
      });
    },
    async getProgress({ days }) { return h.progress.filter((p) => Date.parse(p.recordedAt) >= since(days)); },
    async getNutritionDay({ date }) {
      const ms = h.meals.filter((m) => localDate(m.eatenAt, h.timezone) === date);
      const sum = (k: 'energyKcal' | 'proteinGrams' | 'carbohydrateGrams' | 'fatGrams') => ms.reduce((s, m) => s + m[k], 0);
      return { energyKcal: sum('energyKcal'), proteinGrams: sum('proteinGrams'), carbohydrateGrams: sum('carbohydrateGrams'), fatGrams: sum('fatGrams'), targets: h.nutritionTargets };
    },
    async getCheckIns({ days }) { return h.checkIns.filter((c) => Date.parse(`${c.date}T12:00:00Z`) >= since(days)); },
    async getPeriodSummary({ bucket }) { return summarizePeriods({ timezone: h.timezone, bucket, workouts: h.workouts, progress: h.progress, checkIns: h.checkIns, meals: h.meals }); },
    async searchHistory() { return []; },
    async getActivePlan() { return h.activePlan; },
    async getMetrics() { return metrics(); },
    async saveMemoryNote(note) { notes.push(note); return { id: `note-${++n}` }; },
    async createProposal(p) {
      const key = JSON.stringify(p.payload);
      const dup = [...pending, ...proposals].findIndex((x) => JSON.stringify(x.payload) === key);
      if (dup >= 0) return { id: `prop-dup-${dup}` };
      proposals.push(p);
      return { id: `prop-${++n}` };
    },
    async flagSafety(args) { flags.push(args); },
  };
}

/** próximo dia do plano: o seguinte ao último treino concluído (mesma rotação da API) */
export function nextPlanDay(h: HistoryInput) {
  const plan = h.activePlan;
  if (!plan || plan.content.days.length === 0) return null;
  const last = completedWorkouts(h.workouts).pop();
  const idx = last ? plan.content.days.findIndex((d) => d.key === last.dayKey) : -1;
  return plan.content.days[(idx + 1) % plan.content.days.length] ?? null;
}

export function buildContext(h: HistoryInput, trigger: CoachTrigger, extras: { userText?: string; event?: CoachContext['event']; alerts?: Alert[]; displayName?: string } = {}): CoachContext {
  const today = localDate(h.now, h.timezone);
  const todayMeals = h.meals.filter((m) => localDate(m.eatenAt, h.timezone) === today);
  const ctx: CoachContext = {
    trigger, now: h.now, timezone: h.timezone, displayName: extras.displayName ?? 'André',
    interview: h.interview, activePlan: h.activePlan,
    signals: computeStatusSignals(h), alerts: extras.alerts ?? detectAlerts(h), notes: [], recentMessages: [],
    todayCheckIn: h.checkIns.find((c) => c.date === today) ?? null,
    nutritionToday: {
      targets: h.nutritionTargets,
      energyKcal: todayMeals.reduce((s, m) => s + m.energyKcal, 0),
      proteinGrams: todayMeals.reduce((s, m) => s + m.proteinGrams, 0),
    },
  };
  if (extras.userText) ctx.userText = extras.userText;
  if (extras.event) ctx.event = extras.event;
  return ctx;
}

export interface ScenarioDef {
  id: string;
  title: string;
  description: string;
  history: HistoryInput;
  userTexts: string[];
  displayName?: string;
}

export async function runScenario(def: ScenarioDef, llm: LlmClient | null = null): Promise<ScenarioOutput> {
  const h = def.history;
  const signals = computeStatusSignals(h);
  const alerts = detectAlerts(h);
  const muscles = computeMuscleStates(h);
  const metrics = () => ({ signals, alerts, muscles });
  const next = nextPlanDay(h);
  const loads = next ? suggestLoads(next.exercises, h.workouts, h.now).map((s) => ({ ...s, name: next.exercises.find((e) => e.exerciseId === s.exerciseId)?.name ?? s.exerciseId })) : [];
  const targets = computeNutritionTargets(h.interview, { progress: h.progress, meals: h.meals, now: h.now });

  const lastWorkout: Workout | undefined = completedWorkouts(h.workouts).pop();
  const lastCheckIn = [...h.checkIns].sort((a, b) => a.date.localeCompare(b.date)).pop();

  const plan: Array<{ trigger: CoachTrigger; userText?: string; event?: CoachContext['event'] }> = [
    { trigger: 'daily_briefing' },
  ];
  if (lastCheckIn) plan.push({ trigger: 'check_in', event: { checkIn: lastCheckIn } });
  // post_workout só faz sentido logo após o treino (como na API)
  if (lastWorkout && h.now.getTime() - Date.parse(lastWorkout.completedAt ?? lastWorkout.startedAt) < 2 * 86_400_000) plan.push({ trigger: 'post_workout', event: { workout: lastWorkout } });
  plan.push({ trigger: 'weekly_review' });
  if (alerts.length) plan.push({ trigger: 'alert' });
  for (const t of def.userTexts) plan.push({ trigger: 'user_message', userText: t });

  // propostas criadas ficam "pendentes" para os gatilhos seguintes (como na API)
  const pending: ProposalDraft[] = [];
  const runs: TriggerRun[] = [];
  for (const step of plan) {
    const tools = memoryTools(h, metrics, pending);
    const extras: Parameters<typeof buildContext>[2] = { alerts };
    if (step.userText) extras.userText = step.userText;
    if (step.event) extras.event = step.event;
    if (def.displayName) extras.displayName = def.displayName;
    const context = buildContext(h, step.trigger, extras);
    context.recentProposals = pending.map((p) => ({ kind: p.kind, title: p.title, rationale: p.rationale, status: 'pending', createdAt: h.now.toISOString() }));
    const result = await runCoachAgent({ context, tools, llm });
    pending.push(...tools.proposals);
    const run: TriggerRun = { trigger: step.trigger, result, proposals: tools.proposals, notes: tools.notes, flags: tools.flags };
    if (step.userText) run.userText = step.userText;
    runs.push(run);
  }

  return {
    id: def.id, title: def.title, description: def.description, signals, alerts, nextDayKey: next?.key ?? null, loads, muscles, targets,
    activeTargets: h.nutritionTargets, runs,
  };
}

/* ----------------------------- relatório ----------------------------- */

const quote = (text: string): string => text.split('\n').map((l) => `> ${l}`).join('\n');

export function renderMarkdown(outputs: ScenarioOutput[], header: string): string {
  const out: string[] = [header, ''];
  for (const o of outputs) {
    out.push(`## ${o.id} — ${o.title}`, '', o.description, '');
    out.push('**Sinais**', '', '| área | nível | headline | detalhe |', '|---|---|---|---|');
    for (const s of o.signals) out.push(`| ${s.area} | ${s.level} | ${s.headline} | ${s.detail} |`);
    out.push('', '**Alertas**', '');
    if (o.alerts.length === 0) out.push('- (nenhum)');
    for (const a of o.alerts) out.push(`- \`${a.kind}\` ${a.message} — ${a.evidence.join(' · ')}`);
    out.push('', `**Cargas sugeridas (próximo treino: ${o.nextDayKey ?? '—'})**`, '');
    if (o.loads.length === 0) out.push('- (sem plano)');
    for (const l of o.loads) out.push(`- ${l.name}: ${l.loadKg === null ? 'sem carga' : `${fmt(l.loadKg, 2)} kg`} × ${l.repTarget} (última: ${l.lastPerformance ?? '—'}) — ${l.reason}`);
    const byState = (st: MuscleState['state']) => o.muscles.filter((m) => m.state === st).map((m) => `${m.muscle} ${m.weeklySets}/${m.targetSets}`).join(', ') || '—';
    out.push('', `**Músculos** — trained: ${byState('trained')}; recovering: ${byState('recovering')}; focus: ${byState('focus')}; idle: ${byState('idle')}`);
    const a = o.activeTargets;
    out.push('', `**Metas** — ativas: ${a ? `${a.energyKcal} kcal / ${a.proteinGrams} g prot` : '—'}; recalculadas agora: ${o.targets.energyKcal} kcal / ${o.targets.proteinGrams} g prot (TDEE ${o.targets.tdeeKcal}, ${o.targets.method})`, '');
    for (const r of o.runs) {
      out.push(`### ${r.trigger}${r.userText ? ` — “${r.userText}”` : ''}`, '');
      out.push(quote(r.result.messages.join('\n\n')), '');
      for (const p of r.proposals) {
        out.push(`- **Proposta** \`${p.kind}\` ${p.title} — \`${JSON.stringify(p.payload)}\``);
        out.push(`  - ${p.rationale}`);
        out.push(`  - evidência: ${p.evidence.join(' · ')}`);
      }
      for (const nt of r.notes) out.push(`- **Nota** [${nt.category}] ${nt.content}`);
      for (const f of r.flags) out.push(`- **Flag** ${f.severity} ${f.rule}`);
      if (r.result.safety) out.push(`- segurança: ${r.result.safety}`);
      if (r.result.error) out.push(`- erro: ${r.result.error}`);
      if (r.proposals.length || r.notes.length || r.flags.length || r.result.safety || r.result.error) out.push('');
    }
  }
  return `${out.join('\n').trimEnd()}\n`;
}
