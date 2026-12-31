import type { ActivityKind, Alert, Exercise, LoadSuggestion, PlanDay, StatusSignal, Workout } from '@linesfit/contracts';
import type { CoachContext, CoachToolHandlers, NoteDraft, ProposalDraft } from '../types.js';
import { HOME_LABEL, homeVersion } from '../home-workout.js';
import { MEAL_NAME, parseMealMessage } from './meal-message.js';
import { alternativesFor, findExercise, searchExercises } from '../catalog.js';
import { atJoint, weightRateBand } from '../metrics.js';
import { energyFloorKcal } from '../nutrition.js';
import { exerciseSessions, formatPerformance, suggestLoads } from '../progression.js';
import { JOINT_LABELS, addDays, completedWorkouts, fmt, jointRegionsFromText, localDate, normalizeText, signedPct } from '../util.js';
import { proposalKey, validateActivity, validateNutritionFloor, validateProposal, type ToolRunState } from './tools.js';

/*
 * Modo offline: regras + templates pt-BR. Princípios dos textos:
 * curtos (celular), específicos com os números do usuário, sem culpa, sem diagnóstico, sempre com próximo passo.
 */

const MAX_PROPOSALS = 2;

/* ------------------------------- helpers ------------------------------- */

const lcFirst = (x: string): string => x.charAt(0).toLowerCase() + x.slice(1);

function firstName(ctx: CoachContext): string {
  return ctx.displayName?.trim().split(/\s+/)[0] ?? '';
}

function sig(ctx: CoachContext, area: StatusSignal['area']): StatusSignal | undefined {
  return ctx.signals.find((s) => s.area === area);
}

function alertsOf(ctx: CoachContext, kind: Alert['kind']): Alert[] {
  return ctx.alerts.filter((a) => a.kind === kind);
}

const ALERT_PRIORITY: Record<Alert['kind'], number> = {
  recurring_pain: 0, high_effort: 1, low_adherence: 2, weight_off_target: 3, block_finished: 4, stagnation: 5, missed_workouts: 6,
};
/** most important first: safety/pain, fatigue, plan fit, body, block, plateaus, gaps */
function byPriority(alerts: Alert[]): Alert[] {
  return [...alerts].sort((a, b) => ALERT_PRIORITY[a.kind] - ALERT_PRIORITY[b.kind]);
}

/** signal areas already explained by an alert (avoid saying the same thing twice) */
function coveredAreas(ctx: CoachContext): Set<StatusSignal['area']> {
  const out = new Set<StatusSignal['area']>();
  for (const a of ctx.alerts) {
    if (a.kind === 'weight_off_target') out.add('body');
    if (a.kind === 'low_adherence' || a.kind === 'missed_workouts') out.add('training');
    if (a.kind === 'recurring_pain') out.add('recovery');
  }
  return out;
}

const AREA_LABEL: Record<StatusSignal['area'], string> = { training: 'Treino', nutrition: 'Nutrição', recovery: 'Recuperação', body: 'Corpo' };
const LEVEL_WORD: Record<StatusSignal['level'], string> = { on_track: 'no caminho', attention: 'atenção', off_track: 'fora do caminho', insufficient_data: 'sem dados' };

/** "Treino: no caminho (Frequência 100% em 14 dias)" */
function signalLine(s: StatusSignal): string {
  return `- **${AREA_LABEL[s.area]}** — ${LEVEL_WORD[s.level]}: ${s.headline}`;
}

function nutritionRemaining(ctx: CoachContext): string | null {
  const t = ctx.nutritionToday.targets;
  if (!t) return null;
  if (ctx.nutritionToday.energyKcal <= 0) return `Meta de hoje: **${t.energyKcal} kcal** e **${t.proteinGrams} g de proteína**. Registre as refeições para eu ir fechando a conta.`;
  const kcalLeft = Math.round(t.energyKcal - ctx.nutritionToday.energyKcal);
  const protLeft = Math.round(t.proteinGrams - ctx.nutritionToday.proteinGrams);
  const kcalText = kcalLeft >= 0 ? `faltam **${kcalLeft} kcal**` : `você passou **${-kcalLeft} kcal** da meta`;
  const protText = protLeft > 0 ? `e **${protLeft} g de proteína**` : 'e a proteína já está batida';
  return `Hoje ${kcalText} ${protText} (meta ${t.energyKcal} kcal / ${t.proteinGrams} g).`;
}

function isDayOne(ctx: CoachContext): boolean {
  return ctx.signals.length > 0 && ctx.signals.every((s) => s.level === 'insufficient_data') && ctx.alerts.length === 0;
}

/** days since the last workout when the user is coming back from a real break (≥ 10 days), else null */
function breakDays(ctx: CoachContext): number | null {
  const m = alertsOf(ctx, 'missed_workouts')[0]?.message.match(/^(\d+) dias/);
  const days = m ? Number(m[1]) : null;
  return days !== null && days >= 10 ? days : null;
}

async function recentWorkouts(tools: CoachToolHandlers, state: ToolRunState): Promise<Workout[]> {
  try {
    const ws = await tools.getRecentWorkouts({ limit: 20 });
    state.toolCalls.push({ name: 'get_recent_workouts', ok: true });
    return ws;
  } catch {
    state.toolCalls.push({ name: 'get_recent_workouts', ok: false });
    return [];
  }
}

function nextDay(ctx: CoachContext, workouts: Workout[]): PlanDay | null {
  const days = ctx.activePlan?.content.days ?? [];
  if (days.length === 0) return null;
  const last = completedWorkouts(workouts).filter((w) => days.some((d) => d.key === w.dayKey)).pop();
  const idx = last ? days.findIndex((d) => d.key === last.dayKey) : -1;
  return days[(idx + 1) % days.length] ?? null;
}

function loadText(s: LoadSuggestion, name: string): string {
  return s.loadKg !== null ? `${name} ${fmt(s.loadKg, 2)} kg × ${s.repTarget}` : `${name} × ${s.repTarget}`;
}

/** "Hoje: **Superior A** — Supino 62,5 kg × 9, Remada 55 kg × 8, Desenvolvimento 37,5 kg × 9 (+4)." */
function todayWorkoutLine(ctx: CoachContext, workouts: Workout[]): string | null {
  const day = nextDay(ctx, workouts);
  if (!day) return null;
  const loads = suggestLoads(day.exercises, workouts, ctx.now);
  const shown = day.exercises.slice(0, 3).map((pe, k) => loadText(loads[k]!, pe.name));
  const rest = day.exercises.length - shown.length;
  return `Próximo treino: **${day.name}** — ${shown.join('; ')}${rest > 0 ? ` (+${rest} exercícios)` : ''}.`;
}

async function saveNote(note: NoteDraft, ctx: CoachContext, tools: CoachToolHandlers, state: ToolRunState): Promise<void> {
  const norm = normalizeText(note.content);
  if (ctx.notes.some((n) => normalizeText(n.content) === norm)) return;
  try {
    const { id } = await tools.saveMemoryNote(note);
    state.noteIds.push(id);
    state.toolCalls.push({ name: 'save_memory_note', ok: true });
  } catch {
    state.toolCalls.push({ name: 'save_memory_note', ok: false });
  }
}

/* -------------------------- decisões (propostas) -------------------------- */

interface Decision { drafts: ProposalDraft[]; lines: string[] }

/** a same-muscle alternative: compatible equipment, not already in the plan, sparing `avoid` regions; same kind and loaded first */
function pickAlternative(from: Exercise, ctx: CoachContext, avoid: string[] = []): Exercise | null {
  const inPlan = new Set(ctx.activePlan?.content.days.flatMap((d) => d.exercises.map((e) => e.exerciseId)) ?? []);
  const loaded = from.loadStepKg > 0;
  const candidates = alternativesFor(from.id, ctx.interview)
    .filter((a) => !inPlan.has(a.id) && !a.stresses.some((s) => avoid.includes(s)))
    .map((a, idx) => ({ a, idx, kind: a.kind === from.kind ? 0 : 1, load: loaded && a.loadStepKg === 0 ? 1 : 0 }))
    .sort((x, y) => x.kind - y.kind || x.load - y.load || x.idx - y.idx);
  return candidates[0]?.a ?? null;
}

function painRegion(alert: Alert): string {
  return alert.dedupeKey.split(':')[1]?.split('-')[0] ?? '';
}

function painDecision(alert: Alert, ctx: CoachContext): Decision {
  const plan = ctx.activePlan;
  const region = painRegion(alert);
  const label = JOINT_LABELS[region as keyof typeof JOINT_LABELS] ?? region;
  const out: Decision = { drafts: [], lines: [] };
  if (!plan) return out;
  const seen = new Set<string>();
  const noAlt: string[] = [];
  for (const day of plan.content.days) {
    for (const pe of day.exercises) {
      const ex = findExercise(pe.exerciseId);
      if (!ex || seen.has(ex.id) || !ex.stresses.includes(region as never)) continue;
      seen.add(ex.id);
      const alt = pickAlternative(ex, ctx, [region]);
      if (!alt) { noAlt.push(ex.name); continue; }
      const days = plan.content.days.filter((d) => d.exercises.some((e) => e.exerciseId === ex.id));
      out.drafts.push({
        kind: 'swap_exercise',
        title: `Trocar ${ex.name} por ${alt.name}`,
        rationale: `${alert.message} ${alt.name} trabalha o mesmo músculo sem carregar o ${label}. Se a dor continuar mesmo com a troca, procure um médico ou fisioterapeuta.`,
        evidence: alert.evidence,
        payload: { type: 'swap_exercise', dayKey: days.length > 1 ? '*' : day.key, fromExerciseId: ex.id, toExerciseId: alt.id },
      });
    }
  }
  if (noAlt.length) {
    out.lines.push(`Para ${noAlt.slice(0, 3).join(', ')} não há variação que poupe o ${label}: use uma carga que não doa (dor no máximo 3/10, durante e no dia seguinte) e amplitude confortável.`);
  }
  return out;
}

function deloadDraft(alert: Alert): ProposalDraft {
  return {
    kind: 'deload', title: 'Semana de deload (recuperação)',
    rationale: `${alert.message} Proposta: 1 semana com ~40% menos séries e ~10% menos carga, parando longe da falha. A fadiga baixa e você volta mais forte na semana seguinte.`,
    evidence: alert.evidence, payload: { type: 'deload' },
  };
}

function reduceDaysDraft(alert: Alert, ctx: CoachContext): ProposalDraft | null {
  const plan = ctx.activePlan;
  if (!plan) return null;
  const days = plan.content.days.length;
  if (days <= 2) return null;
  const pct = sig(ctx, 'training')?.value;
  // a frequency the user actually manages (rounded up), never more than days − 1
  const target = typeof pct === 'number' ? Math.min(days - 1, Math.max(2, Math.ceil((pct / 100) * days))) : days - 1;
  return {
    kind: 'reduce_days', title: `Plano de ${target} dias por semana`,
    rationale: `${alert.message} Um plano de ${target} dias que acontece rende mais do que um de ${days} que fica pela metade. Cada treino passa a cobrir mais músculos, então o volume semanal se mantém.`,
    evidence: alert.evidence, payload: { type: 'reduce_days', daysPerWeek: target },
  };
}

function newBlockDraft(alert: Alert): ProposalDraft {
  return {
    kind: 'new_block', title: 'Começar um novo bloco de treino',
    rationale: `${alert.message} Um bloco novo troca as variações dos exercícios e renova o estímulo; suas cargas de referência continuam salvas.`,
    evidence: alert.evidence, payload: { type: 'new_block' },
  };
}

function stagnationDraft(alert: Alert, ctx: CoachContext): ProposalDraft | null {
  const plan = ctx.activePlan;
  if (!plan || !alert.exerciseId) return null;
  const from = findExercise(alert.exerciseId);
  if (!from) return null;
  const day = plan.content.days.find((d) => d.exercises.some((e) => e.exerciseId === from.id));
  if (!day) return null;
  const alt = pickAlternative(from, ctx);
  if (!alt) return null;
  return {
    kind: 'swap_exercise', title: `Trocar ${from.name} por ${alt.name} no ${day.name}`,
    rationale: `${alert.message} Trocar a variação por 4–6 semanas costuma destravar a progressão do mesmo músculo. Comece no ${alt.name} com carga moderada (RPE ~7).`,
    evidence: alert.evidence,
    payload: { type: 'swap_exercise', dayKey: day.key, fromExerciseId: from.id, toExerciseId: alt.id },
  };
}

function round50(v: number): number {
  return Math.round(v / 50) * 50;
}

/** parses "(+0,69%/sem)" or "Taxa semanal: +0,69%" from our own alert evidence */
function rateFromAlert(alert: Alert): number | null {
  for (const e of alert.evidence) {
    const m = e.match(/([+−-]?)(\d+(?:,\d+)?)%(?:\/sem)?\)?$/) ?? e.match(/^Taxa semanal: ([+−-]?)(\d+(?:,\d+)?)%/);
    if (m) return (m[1] === '−' || m[1] === '-' ? -1 : 1) * Number(m[2]!.replace(',', '.'));
  }
  return null;
}

function nutritionDecision(alert: Alert, ctx: CoachContext): Decision {
  const out: Decision = { drafts: [], lines: [] };
  const t = ctx.nutritionToday.targets;
  const body = sig(ctx, 'body');
  const rate = rateFromAlert(alert) ?? body?.value ?? null;
  if (!t || rate === null) return out;
  const goal = ctx.interview.goal;
  const [lo, hi] = weightRateBand(goal);
  const dir = rate > hi ? -1 : rate < lo ? 1 : 0;
  if (dir === 0) return out;
  const nutrition = sig(ctx, 'nutrition');
  const pct = nutrition?.level !== 'insufficient_data' ? nutrition?.value ?? null : null;

  if (nutrition && nutrition.level === 'insufficient_data') {
    out.lines.push(`Antes de mexer na meta preciso de registros: anote tudo o que comer por 7 dias (inclusive óleo, molhos, bebidas e fim de semana). Com isso eu ajusto com segurança.`);
    return out;
  }
  if (pct !== null && dir < 0 && pct > 110) {
    out.lines.push(`Sua média está em ${pct}% da meta de ${t.energyKcal} kcal. O primeiro passo é ficar perto da meta atual por 2 semanas — sem mudar o número ainda.`);
    return out;
  }
  if (pct !== null && dir > 0 && pct < 90) {
    out.lines.push(`Sua média está em ${pct}% da meta de ${t.energyKcal} kcal. Antes de aumentar a meta, tente batê-la: um lanche extra (ex.: iogurte + fruta + aveia) costuma resolver.`);
    return out;
  }

  const gapPct = dir < 0 ? rate - hi : lo - rate;
  const kcalGap = (gapPct / 100) * ctx.interview.weightKg * 7700 / 7;
  const delta = Math.min(300, Math.max(100, round50(kcalGap * 0.5)));
  const floor = energyFloorKcal(ctx.interview, ctx.interview.weightKg, ctx.now);
  let energyKcal = Math.round(t.energyKcal + dir * delta);
  if (dir < 0 && energyKcal < floor) energyKcal = floor;
  energyKcal = Math.min(6000, Math.max(1000, energyKcal));
  // a cut smaller than 100 kcal (because of the safety floor) is noise: don't propose it
  if (dir < 0 && t.energyKcal - energyKcal < 100) {
    out.lines.push(`Sua meta (${t.energyKcal} kcal) já está no piso de segurança, então não vou reduzir. Vamos revisar o registro e aumentar o movimento do dia a dia (passos).`);
    return out;
  }
  const proteinGrams = Math.min(400, Math.max(40, t.proteinGrams));
  const change = energyKcal - t.energyKcal;
  const stalled = Math.abs(rate) < 0.15;
  const why = goal === 'fat_loss' || goal === 'recomposition'
    ? (stalled ? 'O peso parou' : dir < 0 ? 'O peso está subindo' : 'O peso está caindo rápido demais')
    : dir < 0 ? 'O peso está subindo mais rápido que o ideal (o excesso tende a virar gordura)' : 'O peso não está subindo';
  const logCheck = dir < 0 && (goal === 'fat_loss' || goal === 'recomposition')
    ? ' Antes de aceitar, vale conferir o registro por 3–4 dias pesando os alimentos (óleo, molhos e beliscos costumam somar 200–400 kcal escondidas).'
    : '';
  out.drafts.push({
    kind: 'nutrition_target',
    title: `${change > 0 ? 'Aumentar' : 'Reduzir'} a meta para ${energyKcal} kcal/dia`,
    rationale: `${why}: ${signedPct(rate, 2)}/semana, alvo ${signedPct(lo, 2)} a ${signedPct(hi, 2)}. Ajuste de ${change > 0 ? '+' : '−'}${Math.abs(change)} kcal/dia (${t.energyKcal} → ${energyKcal}), mantendo ${proteinGrams} g de proteína. Reavaliamos em 2 semanas.${logCheck}`,
    evidence: alert.evidence,
    payload: { type: 'nutrition_target', energyKcal, proteinGrams },
  });
  if (logCheck) out.lines.push('Antes de aceitar, confira o registro por 3–4 dias pesando os alimentos: óleo, molhos e beliscos costumam esconder 200–400 kcal.');
  return out;
}

/**
 * Turns alerts into a coherent, prioritized set of proposals:
 * pain → fatigue (deload) → fit (fewer days) → end of block → nutrition → stagnation.
 * Fatigue, low adherence and end of block each explain a plateau, so they suppress stagnation swaps;
 * reduce_days already builds a fresh plan, so it suppresses new_block; deload comes before a new block.
 */
export function decideProposals(ctx: CoachContext): Decision {
  const out: Decision = { drafts: [], lines: [] };
  const plan = ctx.activePlan;
  const has = (k: Alert['kind']) => alertsOf(ctx, k).length > 0;

  for (const a of alertsOf(ctx, 'recurring_pain')) {
    const d = painDecision(a, ctx);
    out.drafts.push(...d.drafts.slice(0, MAX_PROPOSALS));
    out.lines.push(...d.lines);
  }
  const fatigue = alertsOf(ctx, 'high_effort')[0];
  if (fatigue && plan && !plan.content.deload) {
    out.drafts.push(deloadDraft(fatigue));
    if (has('block_finished')) out.lines.push('Seu bloco também terminou: depois da semana leve, eu proponho o bloco novo.');
  }
  const adherence = alertsOf(ctx, 'low_adherence')[0];
  if (adherence && !fatigue) {
    const d = reduceDaysDraft(adherence, ctx);
    if (d) out.drafts.push(d);
    else out.lines.push('Se a semana estiver apertada, faça treinos mais curtos: os 3–4 primeiros exercícios do dia já valem.');
  }
  const block = alertsOf(ctx, 'block_finished')[0];
  if (block && plan && !fatigue && !adherence) out.drafts.push(newBlockDraft(block));
  const weight = alertsOf(ctx, 'weight_off_target')[0];
  if (weight) {
    const d = nutritionDecision(weight, ctx);
    out.drafts.push(...d.drafts);
    out.lines.push(...d.lines);
  }
  if (!fatigue && !adherence && !block && !breakDays(ctx)) {
    for (const a of alertsOf(ctx, 'stagnation')) {
      const d = stagnationDraft(a, ctx);
      if (d) out.drafts.push(d);
    }
  }
  return out;
}

async function createProposals(drafts: ProposalDraft[], ctx: CoachContext, tools: CoachToolHandlers, state: ToolRunState, max = MAX_PROPOSALS): Promise<ProposalDraft[]> {
  const created: ProposalDraft[] = [];
  for (const draft of drafts) {
    if (created.length >= max) break;
    if (validateProposal(draft, ctx.activePlan) ?? validateNutritionFloor(draft, ctx)) continue;
    const key = proposalKey(draft.payload);
    if (state.proposalKeys.has(key)) continue;
    try {
      const { id } = await tools.createProposal(draft);
      state.proposalKeys.add(key);
      state.proposalIds.push(id);
      state.toolCalls.push({ name: 'create_proposal', ok: true });
      created.push(draft);
    } catch {
      state.toolCalls.push({ name: 'create_proposal', ok: false });
    }
  }
  return created;
}

function proposalsLine(created: ProposalDraft[]): string | null {
  if (created.length === 0) return null;
  const list = created.map((p) => `**${p.title}**`).join(' e ');
  return `${created.length === 1 ? 'Deixei uma proposta' : 'Deixei 2 propostas'} para você aprovar em Propostas: ${list}. Nada muda sem o seu ok.`;
}

/** one action-oriented line per alert, for briefings and reviews */
function alertAction(a: Alert): string {
  switch (a.kind) {
    case 'stagnation': return a.message;
    case 'high_effort': return `${a.message} Esta semana pede recuperação.`;
    case 'recurring_pain': return `${a.message} Evite o que dói e, se persistir, procure um fisioterapeuta.`;
    case 'block_finished': return a.message;
    case 'low_adherence': return `${a.message} Vamos ajustar o plano à sua rotina.`;
    case 'missed_workouts': return `${a.message} Sem problema: o próximo treino é o que importa.`;
    case 'weight_off_target': return a.message;
    default: return a.message;
  }
}

/* --------------------------------- gatilhos --------------------------------- */

async function dailyBriefing(ctx: CoachContext, tools: CoachToolHandlers, state: ToolRunState): Promise<string> {
  const name = firstName(ctx);
  const workouts = await recentWorkouts(tools, state);
  const t = ctx.nutritionToday.targets;
  const today = todayWorkoutLine(ctx, workouts);

  if (isDayOne(ctx) && completedWorkouts(workouts).length === 0) {
    const plan = ctx.activePlan?.content;
    const steps = [
      `Bom dia${name ? `, ${name}` : ''}! Boas-vindas ao LinesFit. ${plan ? `Seu plano **${plan.split}** (${plan.days.length} treinos por semana) está pronto.` : 'Gere seu plano para começarmos.'}`,
      'Primeiros passos:',
      '1. **Check-in** de hoje (20 segundos: sono, energia e dor).',
      plan ? `2. **Treino ${plan.days[0]?.key ?? 'A'}**: escolha cargas confortáveis, sobrando 2–3 reps (RPE ~7), e registre cada série. Daí em diante eu sugiro as cargas.` : '2. Gere o plano de treino.',
      t ? `3. **Refeições**: registre o que comer hoje. Meta: ${t.energyKcal} kcal e ${t.proteinGrams} g de proteína.` : '3. Defina suas metas de nutrição.',
      '4. **Peso**: pese-se 2–3x por semana, em jejum.',
      'Em cerca de 2 semanas já consigo dizer se você está no caminho.',
    ];
    return steps.join('\n');
  }

  const lines = [`Bom dia${name ? `, ${name}` : ''}!`];
  const back = breakDays(ctx);
  if (back) {
    lines.push(`Que bom ter você de volta. Foram ${back} dias sem treinar — acontece, e o corpo recupera rápido. Já ajustei as cargas para recomeçar uns 10% mais leve.`);
  }
  if (today) lines.push(today);
  // coming back from a break: the 0% frequency line only adds guilt
  const known = ctx.signals.filter((s) => s.level !== 'insufficient_data' && !(back && s.area === 'training'));
  if (known.length) lines.push(...known.map(signalLine));
  const top = byPriority(ctx.alerts).find((a) => a.kind !== 'missed_workouts');
  if (top) lines.push(`Prioridade: ${alertAction(top)}`);
  if (t) lines.push(`Nutrição: **${t.energyKcal} kcal** e **${t.proteinGrams} g de proteína** hoje.`);
  if (!ctx.todayCheckIn) lines.push('Faça o check-in para eu ajustar o treino ao seu dia.');
  return lines.join('\n');
}

async function checkInMessage(ctx: CoachContext, tools: CoachToolHandlers, state: ToolRunState): Promise<string> {
  const c = ctx.event?.checkIn ?? ctx.todayCheckIn;
  if (!c) return 'Check-in recebido. Bom treino!';
  const parts: string[] = [];
  const pain = c.painLocations.filter((p) => p !== 'other');
  const recurring = alertsOf(ctx, 'recurring_pain');
  if (pain.length) {
    const where = pain.map((p) => atJoint(p)).join(' e ');
    const repeat = recurring.find((a) => pain.includes(painRegion(a) as never));
    parts.push(`Dor ${where}: tirei do treino de hoje os exercícios que carregam a região (troquei por variações quando havia).${repeat ? ` ${repeat.message} Se continuar, procure um médico ou fisioterapeuta.` : ' Se piorar ou persistir, procure um profissional de saúde.'}`);
  }
  if (c.sleepQuality <= 2 && c.energy <= 2) parts.push(`Sono ${c.sleepQuality}/5 e energia ${c.energy}/5: hoje o treino fica com 1 série a menos por exercício. Foque na técnica e pare 2–3 reps antes da falha.`);
  else if (c.sleepQuality <= 2) parts.push(`Sono ${c.sleepQuality}/5: mantenha o treino, mas pare 2–3 reps antes da falha.`);
  else if (c.energy <= 2) parts.push(`Energia ${c.energy}/5: comece o treino e avalie no aquecimento; se não engrenar, faça só os exercícios principais.`);
  if (parts.length === 0) {
    const back = breakDays(ctx);
    if (back) parts.push(`Check-in bom (sono ${c.sleepQuality}/5, energia ${c.energy}/5). Hoje é dia de voltar com cargas ~10% mais leves — já estão ajustadas no treino.`);
    else if (alertsOf(ctx, 'high_effort').length) parts.push(`Check-in bom (sono ${c.sleepQuality}/5, energia ${c.energy}/5), mas as últimas semanas foram puxadas: hoje mantenha as cargas e pare com 2 reps sobrando.`);
    else if (c.energy >= 4 && c.sleepQuality >= 4) parts.push(`Check-in ótimo (sono ${c.sleepQuality}/5, energia ${c.energy}/5): bom dia para buscar as cargas sugeridas.`);
    else parts.push('Check-in registrado. Treino do dia mantido.');
  }
  if (recurring.length) {
    const d: Decision = { drafts: [], lines: [] };
    for (const a of recurring) { const x = painDecision(a, ctx); d.drafts.push(...x.drafts); d.lines.push(...x.lines); }
    const created = await createProposals(d.drafts, ctx, tools, state, 1);
    const pl = proposalsLine(created);
    if (pl) parts.push(pl);
  }
  return parts.join('\n\n');
}

function bestScore(sets: Workout['sets']): number {
  return Math.max(0, ...sets.filter((s) => (s.loadKg ?? 0) > 0 && (s.repetitions ?? 0) > 0).map((s) => (s.loadKg ?? 0) * (1 + (s.repetitions ?? 0) / 30)));
}

async function postWorkout(ctx: CoachContext, tools: CoachToolHandlers, state: ToolRunState): Promise<string> {
  const w = ctx.event?.workout;
  if (!w) return 'Treino concluído. Boa! Registre como se sentiu para eu acompanhar a evolução.';
  const done = w.sets.filter((s) => (s.repetitions ?? 0) > 0);
  const exerciseIds = [...new Set(done.map((s) => s.exerciseId))];
  const rpes = done.map((s) => s.rpe).filter((r): r is number => r !== null);
  const avgRpe = rpes.length ? rpes.reduce((a, b) => a + b, 0) / rpes.length : null;
  const lines = [`**${w.name}** concluído: ${done.length} ${done.length === 1 ? 'série' : 'séries'} em ${exerciseIds.length} ${exerciseIds.length === 1 ? 'exercício' : 'exercícios'}${avgRpe !== null ? `, RPE médio ${fmt(avgRpe)}` : ''}.`];

  const history = (await recentWorkouts(tools, state)).filter((x) => x.id !== w.id);
  const records: string[] = [];
  for (const id of exerciseIds) {
    const sets = done.filter((s) => s.exerciseId === id);
    const prev = exerciseSessions(id, history);
    if (prev.length === 0) continue;
    const before = Math.max(...prev.map((p) => bestScore(p.sets)));
    const now = bestScore(sets);
    if (now > before * 1.001 && before > 0) records.push(`${sets[0]?.exerciseName || findExercise(id)?.name || id} (${formatPerformance(sets)})`);
  }
  if (records.length) lines.push(`Recorde em: ${records.slice(0, 3).join('; ')}.`);

  const planned = ctx.activePlan?.content.days.find((d) => d.key === w.dayKey)?.exercises ?? w.plannedExercises;
  if (planned.length) {
    const sug = suggestLoads(planned, [...history, w], new Date((Date.parse(w.completedAt ?? w.startedAt) || ctx.now.getTime()) + 3_600_000));
    const ups = sug.map((s, k) => ({ s, pe: planned[k]! })).filter(({ s, pe }) => {
      const lastLoad = exerciseSessions(pe.exerciseId, [w])[0]?.sets.reduce((m, x) => Math.max(m, x.loadKg ?? 0), 0) ?? 0;
      return s.loadKg !== null && s.loadKg > lastLoad;
    });
    if (ups.length) lines.push(`Na próxima ${w.name}, a carga sobe em: ${ups.slice(0, 3).map(({ s, pe }) => loadText(s, pe.name)).join('; ')}.`);
  }
  if (avgRpe !== null && avgRpe >= 9.5) lines.push('Treino no limite: na próxima, mantenha as cargas e deixe 1–2 reps sobrando. Sono e comida contam muito agora.');
  else if (avgRpe !== null && avgRpe >= 9) lines.push('Esforço alto: ótimo de vez em quando, mas deixe 1–2 reps sobrando na maior parte das séries.');
  else if (!records.length && !lines.some((l) => l.startsWith('Na próxima'))) lines.push('Consistência é o que faz a carga subir: as sugestões da próxima sessão já consideram este treino.');
  const t = ctx.nutritionToday.targets;
  if (t && ctx.nutritionToday.energyKcal > 0) {
    const protLeft = Math.round(t.proteinGrams - ctx.nutritionToday.proteinGrams);
    if (protLeft > 20) lines.push(`Faltam ${protLeft} g de proteína hoje: uma refeição com frango, ovos ou iogurte grego fecha a conta.`);
  }
  return lines.join('\n\n');
}

function mealLogged(ctx: CoachContext): string {
  const rem = nutritionRemaining(ctx);
  if (!rem) return 'Refeição registrada. Defina suas metas para eu dizer quanto falta no dia.';
  const t = ctx.nutritionToday.targets;
  const protLeft = t ? t.proteinGrams - ctx.nutritionToday.proteinGrams : 0;
  const tip = protLeft > 30 ? ' Para fechar a proteína: frango, ovos, iogurte grego ou um scoop de whey.' : '';
  return `Refeição registrada. ${rem}${tip}`;
}

async function weeklyReview(ctx: CoachContext, tools: CoachToolHandlers, state: ToolRunState): Promise<string> {
  const name = firstName(ctx);
  const lines = [`**Revisão da semana**${name ? ` — ${name}` : ''}`];
  const covered = coveredAreas(ctx);
  const good = ctx.signals.filter((s) => s.level === 'on_track');
  const bad = ctx.signals.filter((s) => (s.level === 'attention' || s.level === 'off_track') && !covered.has(s.area));
  const missing = ctx.signals.filter((s) => s.level === 'insufficient_data');
  if (missing.length === ctx.signals.length && ctx.alerts.length === 0) {
    lines.push('', 'Semana de começo: ainda não há dados para avaliar, e tudo bem.', '', '**Próximo passo**',
      'Nesta semana, o objetivo é só registrar: cada treino (carga e reps), 1 check-in por dia, as refeições e 2–3 pesagens. Na próxima revisão eu já trago números.');
    return lines.join('\n');
  }
  if (good.length) lines.push('', '**Foi bem**', ...good.map((s) => `- ${s.headline}`));
  const attention = [...bad.map((s) => `${s.headline}. ${s.detail}`), ...byPriority(ctx.alerts).slice(0, 3).map(alertAction)];
  if (attention.length) lines.push('', '**Atenção**', ...attention.slice(0, 4).map((x) => `- ${x}`));
  if (missing.length) lines.push('', `**Faltam dados** (${missing.map((s) => AREA_LABEL[s.area].toLowerCase()).join(', ')}): ${missing.map((s) => s.detail).join(' ')}`);

  const decision = decideProposals(ctx);
  const created = await createProposals(decision.drafts, ctx, tools, state);
  const next: string[] = [];
  const pl = proposalsLine(created);
  if (pl) next.push(pl);
  next.push(...decision.lines);
  if (next.length === 0) {
    next.push(ctx.alerts.length === 0 && bad.length === 0
      ? 'Nada para mudar: mantenha o plano e continue buscando as cargas sugeridas.'
      : 'Mantenha o plano e registre treinos, check-ins e refeições para eu acompanhar de perto.');
  }
  lines.push('', '**Próximo passo**', ...next);
  return lines.join('\n');
}

async function alertMessage(ctx: CoachContext, tools: CoachToolHandlers, state: ToolRunState): Promise<string> {
  if (ctx.alerts.length === 0) return 'Nenhum alerta ativo no momento.';
  const back = breakDays(ctx);
  const out: string[] = [];
  if (back && ctx.alerts.every((a) => a.kind === 'missed_workouts')) {
    return `Faz ${back} dias desde o último treino. Sem culpa — pausas acontecem. Quando voltar, as cargas já estarão ~10% mais leves para recomeçar com segurança. Que tal marcar o próximo treino para amanhã?`;
  }
  out.push('Olhei seus dados e encontrei:', ...byPriority(ctx.alerts).slice(0, 3).map((a) => `- ${alertAction(a)}`));
  const decision = decideProposals(ctx);
  const created = await createProposals(decision.drafts, ctx, tools, state);
  const pl = proposalsLine(created);
  if (pl || decision.lines.length) out.push('');
  if (pl) out.push(pl);
  out.push(...decision.lines);
  return out.join('\n');
}

/* ------------------------------ user_message ------------------------------ */

const ACTIVITY_WORDS: Array<[RegExp, ActivityKind]> = [
  [/\b(corri|fiz|andei|caminhei)\b.*\besteira\b/, 'treadmill'], [/\b(corri|fiz (uma )?corrida)\b/, 'run'], [/\b(caminhei|fiz (uma )?caminhada)\b/, 'walk'],
  [/\b(pedalei|fiz bike|fiz bicicleta)\b/, 'bike'], [/\b(nadei|fiz natacao)\b/, 'swim'], [/\b(joguei)\b.*\b(bola|futebol|volei|tenis|basquete|futsal)\b/, 'sport'],
];

/** "corri 5 km em 30 min ontem" → proposta de registro; sem o tempo, payload null */
export function parseActivity(raw: string, today: string): { payload: ProposalDraft | null } | null {
  const text = normalizeText(raw);
  if (/\bnao (corri|fiz|andei|caminhei|pedalei|nadei|joguei)\b/.test(text)) return null;
  const kind = ACTIVITY_WORDS.find(([re]) => re.test(text))?.[1];
  if (!kind) return null;
  const num = (re: RegExp) => { const m = re.exec(text); return m ? Number(m[1]!.replace(',', '.')) : null; };
  const hours = num(/(\d+(?:[.,]\d+)?) ?(?:h(?=\d|\b)|horas?\b)/) ?? 0;
  const minutes = Math.round(hours * 60 + (num(/(\d+) ?(?:min|minutos?)\b/) ?? 0));
  if (minutes < 1 || minutes > 600) return { payload: null };
  const distanceKm = num(/(\d+(?:[.,]\d+)?) ?km\b/);
  const date = /\bontem\b/.test(text) ? addDays(today, -1) : today;
  const intensity = /\b(forte|pesad\w*|puxad\w*|tiros?)\b/.test(text) ? 'hard' : /\b(leve|tranquil\w*)\b/.test(text) ? 'light' : 'moderate';
  return { payload: {
    kind: 'other', title: `Registrar ${ACTIVITY_NAME[kind]}: ${minutes} min${distanceKm ? `, ${fmt(distanceKm)} km` : ''}`,
    rationale: 'Confirme para entrar no seu histórico e nas calorias do dia.', evidence: [raw.slice(0, 200)],
    payload: { type: 'log_activity', date, kind, minutes, distanceKm, intensity },
  } };
}
const ACTIVITY_NAME: Record<ActivityKind, string> = { run: 'corrida', treadmill: 'esteira', walk: 'caminhada', bike: 'bike', elliptical: 'elíptico', swim: 'natação', sport: 'esporte', other: 'atividade' };

async function userMessage(ctx: CoachContext, tools: CoachToolHandlers, state: ToolRunState, cautionRules: string[]): Promise<string> {
  const raw = ctx.userText ?? '';
  const t = normalizeText(raw);
  if (ctx.photoCount && !state.toolCalls.some((c) => c.name === 'log_meal' && c.ok)) return 'Estou sem a IA agora e não consigo ver a foto, então **nada foi registrado**. Me conte por texto o que comeu (ex.: "no almoço comi 100 g de arroz e 2 ovos") ou tente a foto de novo mais tarde.';
  const parts: string[] = [];
  const excerpt = raw.trim().replace(/\s+/g, ' ').slice(0, 200);
  const has = (re: RegExp) => re.test(t);

  const regions = jointRegionsFromText(raw);
  const mentionsPain = has(/\b(dor|dores|doi|doeu|doendo|dolorid[oa]s?|lesao|lesionei|machuquei|incomod\w*|tendinite|contusao)\b/);
  if (mentionsPain || cautionRules.includes('joint_pain')) {
    const where = regions.length ? regions.map((r) => JOINT_LABELS[r]).join(' e ') : 'a região';
    const recurring = alertsOf(ctx, 'recurring_pain').find((a) => regions.includes(painRegion(a) as never));
    parts.push(`Entendi${regions.length ? ` a dor no ${where}` : ' o relato de dor'}. Hoje, evite os exercícios que carregam ${regions.length ? `o ${where}` : 'a região'} e fique só no que não dói (no máximo 3/10, durante e no dia seguinte). Marque a dor no check-in que eu ajusto o treino do dia.${recurring ? ` ${recurring.message}` : ''} Se persistir por mais de alguns dias, piorar ou inchar, procure um médico ou fisioterapeuta.`);
    await saveNote({ category: 'injury', content: `Relatou dor${regions.length ? ` (${where})` : ''}: "${excerpt}"` }, ctx, tools, state);
    if (recurring) {
      const d = painDecision(recurring, ctx);
      const pl = proposalsLine(await createProposals(d.drafts, ctx, tools, state, 1));
      if (pl) parts.push(pl);
      parts.push(...d.lines);
    }
  }
  if (cautionRules.includes('dizziness') || cautionRules.includes('breathlessness') || cautionRules.includes('chest_muscle_pain')) {
    parts.push('Fique atento: se o sintoma voltar, for intenso ou vier com dor no peito ou desmaio, pare o treino e procure atendimento médico.');
  }
  if (cautionRules.includes('clinical_request')) {
    parts.push('Sobre medicamentos e hormônios: isso é decisão médica, não consigo orientar. Converse com um médico.');
  }

  const atHome = has(/\b(treino|treinar|treina)\b.*\b(em casa|no hotel)\b|\b(em casa|no hotel)\b.*\b(treino|treinar)\b|\bacademia\b.*\b(fechad[ao]|fechou|nao abre)\b/);
  if (atHome && !mentionsPain) {
    const day = nextDay(ctx, await tools.getRecentWorkouts({ limit: 20 }));
    if (day) {
      const at = has(/\bhalter(es)?\b/) && !has(/\bsem halter(es)?\b/) || ctx.interview.equipment === 'home_dumbbells' ? 'home_dumbbells' : 'bodyweight';
      const home = homeVersion(day, at, ctx.interview);
      const pl = proposalsLine(await createProposals([{
        kind: 'other', title: `Treino de hoje ${HOME_LABEL[at]}`, rationale: `Os mesmos músculos do Treino ${day.key}. Vale só para hoje: seu plano não muda.`, evidence: [excerpt],
        payload: { type: 'today_workout', name: home.name.slice(0, 60), dayKey: day.key, exercises: home.exercises.map((e) => ({ exerciseId: e.exerciseId, sets: Math.min(6, e.sets) })) },
      }], ctx, tools, state, 1));
      if (pl) parts.push(`Montei seu treino ${HOME_LABEL[at]}: ${home.exercises.map((e) => e.name).join(', ')}. Toque em **Iniciar treino** e registre as séries normalmente.${at === 'bodyweight' ? ' Se tiver halteres, me diga que eu refaço.' : ''}`);
    }
  }

  const returning = has(/\b(voltei|retomar|retomando|voltando a treinar|fiquei (\w+ ){0,3}(parad[oa]|sem treinar)|sem treinar)\b/);
  if (returning) {
    const back = breakDays(ctx);
    parts.push(`Que bom que voltou${back ? ` — foram ${back} dias` : ''}! Sem culpa: 2 semanas parado custam pouco e voltam rápido. Já baixei as cargas sugeridas em ~10% para o primeiro treino; pare com 2–3 reps sobrando e, em 2–3 sessões, você volta ao nível anterior.`);
  }

  const fatigue = has(/\b(dormi mal|nao dormi|sono ruim|insonia|pouco sono|dormi pouco|dormindo mal|cansad[oa]|exaust[oa]|sem energia|pesad[oa]s? demais|esgotad[oa])\b/);
  if (fatigue) {
    const high = alertsOf(ctx, 'high_effort')[0];
    if (high) {
      parts.push(`Seus dados confirmam: ${lcFirst(high.message)}${high.evidence[0] ? ` (${high.evidence[0]})` : ''}. Isso é fadiga acumulada, não falta de força de vontade.`);
      const pl = proposalsLine(await createProposals([deloadDraft(high)], ctx, tools, state, 1));
      parts.push(pl ? `${pl} Até lá, pare 2–3 reps antes da falha e priorize 7–9 h de sono.` : 'O ideal agora é uma semana leve: ~40% menos séries, ~10% menos carga e 7–9 h de sono.');
    } else {
      parts.push('Com sono ruim, treine com menos volume hoje: tire 1 série de cada exercício e pare 2–3 reps antes da falha. Priorize dormir cedo — recuperação também é treino.');
    }
  }

  if (has(/\b(viagem|viajar|viajando|hotel|ferias|fora de casa)\b/) && !returning) {
    parts.push('Na viagem, dá para manter o estímulo com 2–3 treinos curtos de peso corporal (flexão, agachamento búlgaro, remada invertida, prancha). Não precisa ser perfeito: manter a frequência já preserva o progresso.');
    await saveNote({ category: 'routine', content: `Viagem/rotina fora de casa: "${excerpt}"` }, ctx, tools, state);
  }

  const busy = has(/\b(corrid[oa]|sem tempo|falta de tempo|nao consegui treinar|nao deu para treinar|nao deu pra treinar|rotina apertada)\b/);
  if (busy && !returning) {
    const low = alertsOf(ctx, 'low_adherence')[0];
    const draft = low ? reduceDaysDraft(low, ctx) : null;
    const pl = draft ? proposalsLine(await createProposals([draft], ctx, tools, state, 1)) : null;
    parts.push(`Acontece — e o plano precisa caber na sua vida, não o contrário.${low ? ` ${low.message}` : ''} ${pl ?? 'Nos dias corridos, faça só os 3–4 primeiros exercícios do treino: 30 minutos já mantêm o progresso.'}`);
  }

  const askPlanChange = has(/\b(trocar|mudar|novo|renovar) (o |de |meu )?(treino|plano|ficha)\b|\bquando (devo |vou )?(trocar|mudar)\b/);
  if (askPlanChange) {
    const plan = ctx.activePlan;
    const block = alertsOf(ctx, 'block_finished')[0];
    const weeks = plan ? Math.floor((ctx.now.getTime() - Date.parse(plan.createdAt)) / (7 * 86_400_000)) : 0;
    if (block && plan) {
      const pl = proposalsLine(await createProposals([newBlockDraft(block)], ctx, tools, state, 1));
      parts.push(`Agora é uma boa hora: ${block.message.toLowerCase()} ${pl ?? 'Posso gerar um bloco novo quando você quiser.'}`);
    } else {
      parts.push(`Eu proponho a troca quando: o bloco chega a 6 semanas${plan ? ` (você está na semana ${weeks + 1})` : ''}, um exercício fica 3 semanas sem evoluir, ou algo dói de forma recorrente. Até lá, manter os mesmos exercícios é o que permite medir e progredir carga.`);
    }
  } else if (has(/\b(trocar|substituir|troca|alternativa|nao gosto|odeio|enjoei)\b/)) {
    const words = t.replace(/[^a-z0-9 ]/g, ' ').replace(/\b(trocar|substituir|troca|alternativa|nao gosto|odeio|enjoei|do|da|de|o|a|por|pelo|quero|exercicio|para|pra|com|barra)\b/g, ' ').replace(/\s+/g, ' ').trim();
    const found = words ? searchExercises(words)[0] ?? searchExercises(t.replace(/[^a-z0-9 ]/g, ' ').replace(/\b(trocar|substituir|nao gosto|quero|de|do|da|o|a)\b/g, ' ').trim())[0] : undefined;
    if (found) {
      const alts = alternativesFor(found.id, ctx.interview).slice(0, 3).map((a) => a.name);
      parts.push(alts.length
        ? `Para **${found.name}**, boas alternativas com seu equipamento: ${alts.join(', ')}. Diga qual prefere que eu deixo a troca como proposta.`
        : `Não encontrei alternativas para ${found.name} com o seu equipamento.`);
      if (has(/\b(nao gosto|odeio|enjoei)\b/)) await saveNote({ category: 'preference', content: `Não gosta de ${found.name}` }, ctx, tools, state);
    } else {
      parts.push('Me diga qual exercício você quer trocar (ex.: "trocar agachamento livre") que eu sugiro alternativas com o seu equipamento.');
    }
  } else if (has(/\b(prefiro|gosto de|adoro)\b/)) {
    await saveNote({ category: 'preference', content: excerpt }, ctx, tools, state);
    parts.push('Anotado! Vou considerar essa preferência nos próximos ajustes.');
  }

  const plateau = has(/\b(travei|travado|estagn\w*|nao evolu\w*|nao sai de|nao sai do lugar|nao progrid\w*|parad[oa] n[oa])\b/);
  if (plateau) {
    const mentioned = (a: Alert) => {
      const name = normalizeText(findExercise(a.exerciseId ?? '')?.name ?? '');
      return name.split(' ').some((w) => w.length >= 5 && t.includes(w));
    };
    const st = alertsOf(ctx, 'stagnation').sort((a, b) => Number(mentioned(b)) - Number(mentioned(a)));
    const fatigueAlert = alertsOf(ctx, 'high_effort')[0];
    if (st.length) {
      parts.push(`Confirmo nos seus dados: ${lcFirst(st[0]!.message)}`);
      if (!fatigueAlert) {
        const drafts = st.map((a) => stagnationDraft(a, ctx)).filter((d): d is ProposalDraft => !!d);
        const pl = proposalsLine(await createProposals(drafts, ctx, tools, state));
        parts.push(pl ?? 'Uma troca de variação por 4–6 semanas costuma destravar.');
      } else {
        parts.push('Mas o motivo provável é fadiga, não o exercício: primeiro uma semana leve, depois avaliamos a troca.');
      }
    } else {
      parts.push('Pelos registros, ainda não vejo 3 semanas sem evolução em nenhum exercício. Continue registrando carga e reps de todas as séries: se travar de verdade, eu aviso e proponho uma variação.');
    }
  }

  const weightQ = has(/\b(peso|balanca|emagrec\w*|engord\w*|ganhando peso|perdendo peso)\b/) && !plateau;
  if (weightQ) {
    const body = sig(ctx, 'body');
    const weight = alertsOf(ctx, 'weight_off_target')[0];
    if (weight) {
      parts.push(`${weight.message} ${weight.evidence.join('. ')}.`);
      const d = nutritionDecision(weight, ctx);
      const pl = proposalsLine(await createProposals(d.drafts, ctx, tools, state, 1));
      if (pl) parts.push(pl);
      parts.push(...d.lines);
    } else if (body && body.level !== 'insufficient_data') {
      parts.push(`${body.headline}: ${body.detail} ${body.level === 'on_track' ? 'Está dentro do esperado — siga assim.' : 'Ainda perto da faixa; vamos acompanhar mais 1–2 semanas antes de mudar algo.'}`);
    } else {
      parts.push('Ainda não tenho pesagens suficientes para ver a tendência. Pese-se 2–3x por semana, em jejum, e em ~10 dias eu te digo se está no ritmo certo.');
    }
  }

  if (has(/\b(dieta|cardapio|comer|comida|caloria|calorias|kcal|proteina|carbo|carboidrato|macro|macros|fome|refeicao|lanche)\b/) && !weightQ) {
    const rem = nutritionRemaining(ctx);
    if (has(/\b(troc\w+|mud\w+|mont\w+|fix\w+)\b/)) parts.push('Estou sem a IA agora, então não consigo mudar o cardápio pela conversa. Em **Dieta**, toque em **Trocar** na refeição para ver outras opções.');
    parts.push(rem ? `${rem} Distribua a proteína em 3–5 refeições (ex.: ovos, frango, iogurte, feijão).` : 'Defina suas metas de nutrição no app para eu acompanhar calorias e proteína.');
  }
  if (has(/\b(desanimad\w*|sem vontade|preguica|desmotivad\w*|motivacao|desistir|cansei)\b/)) {
    parts.push('Normal ter dias assim. Combine com você mesmo só começar: 10 minutos de treino. Na maioria das vezes, o resto vem. Consistência vence intensidade.');
  }
  if (has(/\b(trabalho|turno|horario|rotina|acordo|madrugada)\b/) && !has(/\b(viagem|viajar)\b/)) {
    await saveNote({ category: 'routine', content: excerpt }, ctx, tools, state);
  }

  if (state.toolCalls.some((c) => c.name === 'log_meal' && c.ok)) parts.push('Refeição registrada. Confira os itens em **Dieta**.');
  else {
    const today = localDate(ctx.now, ctx.timezone);
    const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: ctx.timezone, hour: 'numeric', hourCycle: 'h23' }).format(ctx.now)) % 24;
    const meal = parseMealMessage(raw, today, hour);
    if (meal === 'several') parts.push('Estou sem a IA agora: me conte uma refeição por mensagem que eu registro cada uma.');
    else if (meal && (meal.unresolved.length || !meal.items.length)) {
      parts.push(`Não registrei: sem a IA, não reconheci ${meal.unresolved.length ? `"${meal.unresolved.join('", "').slice(0, 120)}"` : 'os alimentos'}. Escreva com a quantidade (ex.: "2 ovos, 100 g de arroz") ou use a tela **Dieta**.`);
    } else if (meal) {
      const { duplicate } = await tools.logMeal({ mealType: meal.mealType, date: meal.date, items: meal.items, source: 'manual' });
      state.toolCalls.push({ name: 'log_meal', ok: !duplicate });
      const total = (k: 'energyKcal' | 'proteinGrams') => fmt(meal.items.reduce((s, i) => s + i[k], 0), 0);
      const when = meal.date === today ? 'hoje' : `${meal.date.slice(8)}/${meal.date.slice(5, 7)}`;
      parts.push(duplicate ? 'Essa refeição já estava registrada.'
        : `Registrei em **${MEAL_NAME[meal.mealType]}** (${when}): ${meal.items.map((i) => `${i.name} (${i.portionDescription})`).join(', ')}. Total: **${total('energyKcal')} kcal** e **${total('proteinGrams')} g de proteína**. Se algo estiver errado, ajuste em **Dieta**.`);
    }
  }

  const act = parseActivity(raw, localDate(ctx.now, ctx.timezone));
  if (act) {
    if (act.payload) {
      const error = validateActivity(act.payload, ctx);
      const line = error ? null : proposalsLine(await createProposals([act.payload], ctx, tools, state, 1));
      parts.push(line ? `Boa! ${line}` : 'Boa! Essa atividade já está no seu registro ou os números não bateram; confira em **Hoje → Fiz outra atividade**.');
    } else parts.push('Boa! Me diga quantos minutos foram, ou registre em **Hoje → Fiz outra atividade**, para eu ajustar as calorias do dia.');
  }

  const progressQ = has(/\b(estou no caminho|to no caminho|como estou|como to|estou evoluindo|to evoluindo|estou progredindo|aumentar a carga|subir a carga|posso aumentar|posso subir)\b/);
  const startQ = has(/\b(por onde comec\w*|como comec\w*|primeiro treino|primeiros passos|comecar)\b/);
  if (startQ && isDayOne(ctx)) {
    const plan = ctx.activePlan?.content;
    const tg = ctx.nutritionToday.targets;
    parts.push([
      'Bora começar! Três coisas para hoje:',
      '1. Faça o **check-in** (sono, energia e dor).',
      plan ? `2. Faça o **Treino ${plan.days[0]?.key ?? 'A'}** com cargas confortáveis, sobrando 2–3 reps, e registre cada série. Depois disso eu sugiro as cargas.` : '2. Gere seu plano de treino.',
      tg ? `3. Registre as **refeições** (meta ${tg.energyKcal} kcal e ${tg.proteinGrams} g de proteína) e pese-se 2–3x por semana.` : '3. Registre as refeições e pese-se 2–3x por semana.',
    ].join('\n'));
  }
  if (progressQ || (parts.length === 0 && !startQ)) {
    const known = ctx.signals.filter((s) => s.level !== 'insufficient_data');
    if (known.length) {
      const offTrack = known.filter((s) => s.level !== 'on_track');
      parts.push(offTrack.length === 0
        ? `${firstName(ctx) ? `${firstName(ctx)}, v` : 'V'}ocê está no caminho:\n${known.map(signalLine).join('\n')}`
        : `Resumo de agora:\n${known.map(signalLine).join('\n')}`);
      if (progressQ && has(/\b(carga|aumentar|subir)\b/)) {
        parts.push('Sobre a carga: suba quando fizer o topo da faixa de reps em todas as séries com folga (RPE ≤ 8). As cargas sugeridas no treino já fazem essa conta para você.');
      }
    } else if (!startQ) {
      parts.push('Ainda tenho poucos dados para avaliar. Registre treinos, check-ins, refeições e peso por ~2 semanas e eu te digo exatamente como está.');
    }
    if (parts.length === 1 && !progressQ) parts.push('Posso ajudar com: treino de hoje, dor, sono, viagem, troca de exercício, dieta, peso e motivação.');
  }
  return parts.join('\n\n');
}

/* --------------------------------- entrada --------------------------------- */

export async function runOffline(ctx: CoachContext, tools: CoachToolHandlers, state: ToolRunState, cautionRules: string[] = []): Promise<string> {
  switch (ctx.trigger) {
    case 'user_message': return userMessage(ctx, tools, state, cautionRules);
    case 'daily_briefing': return dailyBriefing(ctx, tools, state);
    case 'check_in': return checkInMessage(ctx, tools, state);
    case 'post_workout': return postWorkout(ctx, tools, state);
    case 'meal_logged': return mealLogged(ctx);
    case 'weekly_review': return weeklyReview(ctx, tools, state);
    case 'alert': return alertMessage(ctx, tools, state);
  }
}
