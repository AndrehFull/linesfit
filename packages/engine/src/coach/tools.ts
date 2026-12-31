import { z } from 'zod';
import { basicProposalPayloadSchema, checkInRequestSchema, coachNoteSchema, createActivityRequestSchema, isoDate, mealTypeSchema, measurementsSchema, muscleGroupSchema, proposalKindSchema, safetySeveritySchema } from '@linesfit/contracts';
import type { CheckInRequest, ProposalPayload, SafetySeverity, TrainingPlan, Workout } from '@linesfit/contracts';
import type { CoachContext, CoachToolHandlers, LlmToolDefinition, ProposalDraft } from '../types.js';
import { EXERCISES, findExercise, isAvoided, isEquipmentCompatible, searchExercises } from '../catalog.js';
import { mapItem } from '../meal-analysis.js';
import { formatPerformance } from '../progression.js';
import { worksAtHome } from '../home-workout.js';
import { addDays, dayNumber, localDate } from '../util.js';
import { looksGarbled } from './text-quality.js';
import { energyFloorKcal } from '../nutrition.js';

const menuMeal = mealTypeSchema.exclude(['other']);
/** palavra em vez de null: o provedor descarta argumentos nulos e a chamada chegava incompleta */
const dayOr = (word: string) => z.string().regex(new RegExp(`^(\\d{4}-\\d{2}-\\d{2}|${word})$`), `use YYYY-MM-DD ou "${word}"`);

export const toolArgSchemas = {
  get_recent_workouts: z.object({ limit: z.number().int().min(1).max(20).default(5) }),
  get_exercise_history: z.object({ exerciseId: z.string().min(1).max(80), limit: z.number().int().min(1).max(20).default(8) }),
  get_progress: z.object({ days: z.number().int().min(1).max(365).default(30) }),
  get_nutrition_day: z.object({ date: isoDate.optional().describe('YYYY-MM-DD; padrão: hoje') }),
  get_check_ins: z.object({ days: z.number().int().min(1).max(60).default(7) }),
  get_period_summary: z.object({
    months: z.number().int().min(1).max(18).default(6),
    endMonthsAgo: z.number().int().min(0).max(120).default(0).describe('0 = até hoje; 12 = período que terminou há 12 meses'),
    bucket: z.enum(['week', 'month']).default('month').describe('week só até 3 meses'),
  }),
  search_history: z.object({ query: z.string().trim().min(3).max(60), limit: z.number().int().min(1).max(20).default(10) }),
  search_exercises: z.object({ query: z.string().trim().max(60).default('').describe('nome em português, ex.: "leg press 180"; vazio lista o músculo'), muscle: muscleGroupSchema.optional(), at: z.enum(['home_dumbbells', 'bodyweight']).optional().describe('só o que dá para fazer em casa: com halteres ou só com o corpo') }),
  get_active_plan: z.object({}),
  get_metrics: z.object({}),
  save_memory_note: z.object({
    category: coachNoteSchema.shape.category,
    content: z.string().trim().min(3).max(300),
    replaces: z.string().regex(/^n\d+$/).optional().describe('código da nota de memory que ficou desatualizada, ex.: n3'),
  }),
  create_proposal: z.object({
    kind: proposalKindSchema,
    title: z.string().trim().min(3).max(120),
    rationale: z.string().trim().min(3).max(1000),
    evidence: z.array(z.string().max(300)).min(1).max(8),
    payload: basicProposalPayloadSchema,
  }),
  get_menu: z.object({ days: z.number().int().min(1).max(7).default(7) }),
  change_menu: z.object({
    title: z.string().trim().min(3).max(120).describe('ex.: "Jantar de quinta: omelete"'),
    rationale: z.string().trim().min(3).max(500),
    changes: z.array(z.object({
      mealType: menuMeal,
      when: dayOr('always').describe('YYYY-MM-DD do dia da troca, ou "always" para todos os dias'),
      title: z.string().trim().min(2).max(80).describe('nome curto do prato'),
      foods: z.array(z.object({
        name: z.string().trim().min(2).max(80),
        grams: z.number().positive().max(2000).optional().describe('SÓ se ele disse a quantidade ("3 ovos" = 150); sem isso o app calcula para bater a meta'),
        estimate: z.object({
          grams: z.number().positive().max(2000), energyKcal: z.number().min(0).max(4000), proteinGrams: z.number().min(0).max(300), carbohydrateGrams: z.number().min(0).max(500), fatGrams: z.number().min(0).max(300),
        }).optional().describe('porção comum e seus valores; só para prato ou alimento incomum, que pode não estar na tabela'),
      })).min(1).max(10),
    })).max(8).optional(),
    resets: z.array(z.object({ mealType: z.enum([...menuMeal.options, 'all']).describe('all = cardápio todo'), when: dayOr('all').describe('YYYY-MM-DD ou "all" = todas as trocas') })).max(8).optional().describe('volta ao cardápio automático'),
    mealsPerDay: z.number().int().min(2).max(6).optional(),
  }),
  get_meal_history: z.object({
    from: isoDate.optional().describe('padrão: 13 dias antes de to'), to: isoDate.optional().describe('padrão: hoje'),
    food: z.string().trim().min(3).max(40).optional().describe('só refeições com este alimento, ex.: "pizza"'),
  }),
  delete_meal: z.object({ mealId: z.string().uuid() }),
  cancel_workout: z.object({}),
  log_progress: z.object({
    date: isoDate.optional().describe('padrão: hoje'), weightKg: z.number().min(30).max(300).optional(),
    measurements: measurementsSchema.optional().describe('em cm'),
    confirmed: z.boolean().default(false).describe('true só depois que ele confirmar um peso que o app estranhou'),
  }),
  log_check_in: checkInRequestSchema.omit({ stress: true, painLocations: true, notes: true }).partial().extend({
    stress: z.number().int().min(1).max(5).optional(), painLocations: checkInRequestSchema.shape.painLocations.unwrap().optional(), notes: z.string().max(500).optional(),
  }),
  log_workout: z.object({
    date: isoDate.optional().describe('dia em que treinou; padrão: hoje'), name: z.string().trim().min(3).max(60),
    dayKey: z.string().max(4).nullable().default(null).describe('dia do plano que ele fez; omita se foi treino livre'),
    perceivedEffort: z.number().min(1).max(10).nullable().default(null).describe('só se ele disse, de 1 a 10'),
    exercises: z.array(z.object({
      exerciseId: z.string().min(1).max(80),
      sets: z.array(z.object({ loadKg: z.number().min(0).max(1000).nullable().default(null).describe('omita se foi só o peso do corpo ou ele não disse'), repetitions: z.number().int().min(1).max(100) })).min(1).max(10),
    })).min(1).max(15),
  }),
  log_meal: z.object({
    mealType: mealTypeSchema,
    date: isoDate.optional().describe('dia em que comeu; padrão: hoje'),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional().describe('HH:MM, só se ele disse a hora'),
    items: z.array(z.object({
      name: z.string().trim().min(2).max(80), grams: z.number().positive().max(3000).describe('peso pronto para comer; estime pela medida caseira'),
      portionDescription: z.string().max(120).default('').describe('ex.: 2 unidades, 4 colheres de sopa'),
      energyKcal: z.number().min(0).max(5000), proteinGrams: z.number().min(0).max(500), carbohydrateGrams: z.number().min(0).max(800), fatGrams: z.number().min(0).max(400),
      quantityStated: z.boolean().describe('true se ele disse a quantidade; false se você estimou'),
    })).min(1).max(20),
    replacesMealId: z.string().uuid().optional().describe('id da refeição registrada que esta corrige; mande a refeição inteira já corrigida'),
  }),
  flag_safety: z.object({
    rule: z.string().min(1).max(80),
    severity: safetySeveritySchema,
    context: z.string().max(300).default(''),
  }),
} as const;

export type ToolName = keyof typeof toolArgSchemas;

const DESCRIPTIONS: Record<ToolName, string> = {
  get_recent_workouts: 'Lista os treinos mais recentes do usuário com séries (carga × reps @RPE).',
  get_exercise_history: 'Histórico de um exercício (id do catálogo): melhor série e e1RM por sessão.',
  get_progress: 'Pesagens e medidas corporais dos últimos N dias.',
  get_nutrition_day: 'Totais de calorias/macros de um dia e as metas. Para hoje traz também suggestedMenu: o cardápio que o app mostra para as refeições que faltam (use-o ao sugerir o que comer).',
  get_check_ins: 'Check-ins diários (sono, energia, dor muscular, estresse, locais de dor) dos últimos N dias.',
  get_period_summary: 'Resumo por mês ou semana: treinos, melhores e1RM, peso médio, calorias/proteína médias, sono, energia e dias com dor. Use para comparar com meses atrás.',
  search_history: 'Busca uma palavra-chave (ex.: "ombro") nas mensagens antigas do usuário e nas anotações de check-ins e treinos, dos registros mais antigos aos mais novos.',
  search_exercises: 'Procura exercícios no catálogo do app, por nome e/ou músculo, e devolve os exerciseIds. Use antes de propor troca ou inclusão, e antes de dizer que um exercício não existe.',
  get_active_plan: 'Plano de treino ativo completo (dias, exercícios, séries e faixas de reps).',
  get_metrics: 'Sinais de status, alertas e estado de cada grupo muscular calculados pelo engine.',
  save_memory_note: 'Salva uma nota de memória durável sobre o usuário (lesão, preferência, rotina, objetivo, nutrição). Use só para fatos relevantes e duradouros. Se o fato muda algo que já está em memory, informe replaces.',
  create_proposal: 'Cria uma proposta de mudança para o usuário aprovar. Nunca altere o plano sem proposta. payload.type deve corresponder a kind (none, log_activity, add_exercise e today_workout → other). Para incluir um exercício num dia do plano, use add_exercise; para pôr no lugar de outro, swap_exercise. Para registrar corrida, esteira ou outra atividade que ele contou, use log_activity. exerciseIds devem existir no catálogo e no plano.',
  log_meal: 'Registra na hora uma refeição que o usuário contou que comeu (1 chamada por refeição). O app recalcula os valores pela tabela de alimentos.',
  get_menu: 'Cardápio de hoje e dos próximos dias que o app mostra em Plano alimentar, com as trocas já combinadas (custom). Use antes de falar do cardápio.',
  change_menu: 'Cria a proposta de mudança no cardápio: trocar uma refeição de um dia, fixar uma refeição para sempre, montar vários dias, mudar quantas refeições por dia ou voltar ao automático. Você escolhe os alimentos; o app calcula as quantidades. Junte tudo numa chamada só.',
  get_meal_history: 'O que ele registrou de comida num período (até 92 dias): total por dia, médias, alimentos mais comuns e, em até 5 dias ou buscando um alimento, as refeições com id e itens.',
  delete_meal: 'Cria a proposta de apagar uma refeição registrada (ele confirma com um toque). Pegue o id em mealsToday, mealsRecent ou get_meal_history.',
  cancel_workout: 'Cria a proposta de cancelar o treino que está aberto agora no app (apaga o treino e as séries dele; ele confirma com um toque). O app acha o treino sozinho. Não serve para treino concluído.',
  log_progress: 'Registra na hora o peso e/ou medidas que ele informou. Um registro por dia: se já houver, corrige.',
  log_check_in: 'Registra ou corrige o check-in de hoje (sono, energia, dor muscular e estresse de 1 a 5; dores). Mande só o que ele disse.',
  log_workout: 'Cria a proposta de registrar um treino que ele JÁ fez fora do app (exercícios, cargas e repetições), para ele confirmar. exerciseIds do catálogo.',
  flag_safety: 'Registra um sinal de segurança (dor aguda, sintomas, transtorno alimentar etc.).',
};

export function toolDefinitions(): LlmToolDefinition[] {
  return (Object.keys(toolArgSchemas) as ToolName[]).map((name) => {
    const schema = z.toJSONSchema(toolArgSchemas[name], { io: 'input' }) as Record<string, unknown>;
    delete schema.$schema;
    return { name, description: DESCRIPTIONS[name], parameters: schema };
  });
}

/* ------------------------- compact serializers ------------------------- */

export function compactWorkout(w: Workout, timezone: string): Record<string, unknown> {
  const byExercise = new Map<string, Workout['sets']>();
  for (const s of w.sets) byExercise.set(s.exerciseName || s.exerciseId, [...(byExercise.get(s.exerciseName || s.exerciseId) ?? []), s]);
  const sets = [...byExercise.entries()].map(([name, ss]) => {
    const perf = formatPerformance(ss);
    const rpes = ss.map((s) => s.rpe).filter((r): r is number => r !== null);
    return `${name}: ${perf ?? '—'}${rpes.length ? ` @RPE ${rpes.join('/')}` : ''}`;
  });
  return { date: localDate(w.completedAt ?? w.startedAt, timezone), name: w.name, status: w.status, effort: w.perceivedEffort, notes: w.notes, sets };
}

export function compactPlan(plan: TrainingPlan | null): Record<string, unknown> | null {
  if (!plan) return null;
  return {
    name: plan.content.name, split: plan.content.split, deload: plan.content.deload, weeks: plan.content.weeks,
    startedAt: plan.createdAt.slice(0, 10),
    days: plan.content.days.map((d) => ({ key: d.key, name: d.name, exercises: d.exercises.map((e) => `${e.exerciseId} (${e.name}) ${e.sets}x${e.repMin}-${e.repMax}`) })),
  };
}

/* ---------------------------- validation ------------------------------- */

const PAYLOAD_KIND: Record<ProposalPayload['type'], ProposalDraft['kind']> = {
  swap_exercise: 'swap_exercise', adjust_volume: 'adjust_volume', deload: 'deload', new_block: 'new_block',
  reduce_days: 'reduce_days', nutrition_target: 'nutrition_target', log_activity: 'other', add_exercise: 'other', today_workout: 'other', menu_change: 'other', delete_meal: 'other', cancel_workout: 'other', log_workout: 'other', none: 'other',
};

/** semantic checks beyond the zod schema; returns an error message or null */
export function validateProposal(p: ProposalDraft, plan: TrainingPlan | null): string | null {
  if (PAYLOAD_KIND[p.payload.type] !== p.kind) return `kind "${p.kind}" não corresponde a payload.type "${p.payload.type}" (esperado kind "${PAYLOAD_KIND[p.payload.type]}")`;
  const payload = p.payload;
  if (payload.type === 'swap_exercise') {
    const from = findExercise(payload.fromExerciseId);
    const to = findExercise(payload.toExerciseId);
    if (!from) return `fromExerciseId "${payload.fromExerciseId}" não existe no catálogo`;
    if (!to) return `toExerciseId "${payload.toExerciseId}" não existe no catálogo; use search_exercises`;
    if (from.id === to.id) return 'fromExerciseId e toExerciseId são iguais';
    if (from.primary !== to.primary && !to.secondary.includes(from.primary)) return `${to.id} não trabalha o mesmo músculo principal de ${from.id}`;
    if (plan) {
      if (payload.dayKey === '*') {
        // '*' = every day of the plan that contains the exercise (used for pain swaps)
        if (!plan.content.days.some((d) => d.exercises.some((e) => e.exerciseId === from.id))) return `${from.id} não está no plano ativo`;
      } else {
        const day = plan.content.days.find((d) => d.key === payload.dayKey);
        if (!day) return `dayKey "${payload.dayKey}" não existe no plano ativo (dias: ${plan.content.days.map((d) => d.key).join(', ')}; use "*" para todos os dias com o exercício)`;
        if (!day.exercises.some((e) => e.exerciseId === from.id)) return `${from.id} não está no dia ${payload.dayKey}`;
      }
    }
  }
  if (payload.type === 'today_workout') {
    const ids = payload.exercises.map((e) => e.exerciseId);
    const missing = ids.filter((id) => !findExercise(id));
    if (missing.length) return `exerciseIds fora do catálogo: ${missing.join(', ')}; use search_exercises`;
    if (new Set(ids).size !== ids.length) return 'há exercício repetido na lista';
    if (payload.dayKey && !plan?.content.days.some((d) => d.key === payload.dayKey)) return `dayKey "${payload.dayKey}" não existe no plano ativo (use null para treino extra)`;
  }
  if (payload.type === 'add_exercise') {
    if (!findExercise(payload.exerciseId)) return `exerciseId "${payload.exerciseId}" não existe no catálogo; use search_exercises`;
    const day = plan?.content.days.find((d) => d.key === payload.dayKey);
    if (plan && !day) return `dayKey "${payload.dayKey}" não existe no plano ativo (dias: ${plan.content.days.map((d) => d.key).join(', ')})`;
    if (day?.exercises.some((e) => e.exerciseId === payload.exerciseId)) return `${payload.exerciseId} já está no dia ${payload.dayKey}`;
    if (day && day.exercises.length >= 12) return `o dia ${payload.dayKey} já tem 12 exercícios; proponha uma troca`;
  }
  if (payload.type === 'adjust_volume') {
    if (!findExercise(payload.exerciseId)) return `exerciseId "${payload.exerciseId}" não existe no catálogo`;
    if (plan) {
      const day = plan.content.days.find((d) => d.key === payload.dayKey);
      if (!day) return `dayKey "${payload.dayKey}" não existe no plano ativo`;
      if (!day.exercises.some((e) => e.exerciseId === payload.exerciseId)) return `${payload.exerciseId} não está no dia ${payload.dayKey}`;
    }
  }
  if (payload.type === 'reduce_days' && plan && payload.daysPerWeek >= plan.content.days.length) {
    return `reduce_days exige menos dias que o plano atual (${plan.content.days.length})`;
  }
  if (['swap_exercise', 'add_exercise', 'adjust_volume', 'deload', 'new_block', 'reduce_days'].includes(payload.type) && !plan) {
    return 'não há plano ativo para aplicar esta proposta';
  }
  return null;
}

/** metas de energia abaixo do piso de segurança nunca viram proposta (ex.: pedido "me passa 900 kcal") */
export function validateNutritionFloor(p: ProposalDraft, context: Pick<CoachContext, 'interview' | 'now'>): string | null {
  if (p.payload.type !== 'nutrition_target') return null;
  const floor = energyFloorKcal(context.interview, context.interview.weightKg, context.now);
  if (p.payload.energyKcal < floor) return `energyKcal ${p.payload.energyKcal} abaixo do piso de segurança (${floor} kcal); não proponha metas abaixo disso`;
  return null;
}

/** registro de atividade: nada no futuro, muito antigo ou repetido */
export function validateActivity(p: ProposalDraft, context: Pick<CoachContext, 'now' | 'timezone' | 'activities'>): string | null {
  const a = p.payload;
  if (a.type !== 'log_activity') return null;
  const age = dayNumber(localDate(context.now, context.timezone)) - dayNumber(a.date);
  if (age < 0 || age > 30) return `date ${a.date} precisa estar entre hoje e 30 dias atrás`;
  const { type: _type, ...request } = a;
  const parsed = createActivityRequestSchema.safeParse(request);
  if (!parsed.success) return parsed.error.issues[0]?.message ?? 'atividade inválida';
  if (context.activities?.some((x) => x.date === a.date && x.kind === a.kind && x.minutes === a.minutes)) return 'essa atividade já está registrada';
  return null;
}

export function proposalKey(payload: ProposalPayload): string {
  return JSON.stringify(payload, (_key, value: unknown) => (value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) : value));
}

/* ----------------------------- executor -------------------------------- */

export interface ToolRunState {
  proposalIds: string[];
  noteIds: string[];
  proposalKeys: Set<string>;
  safety: SafetySeverity | null;
  toolCalls: Array<{ name: string; ok: boolean }>;
}

const SEV_RANK: Record<SafetySeverity, number> = { info: 0, warning: 1, blocking: 2, urgent: 3 };
export function maxSeverity(a: SafetySeverity | null, b: SafetySeverity | null): SafetySeverity | null {
  if (!a) return b;
  if (!b) return a;
  return SEV_RANK[a] >= SEV_RANK[b] ? a : b;
}

/** sem isto o modelo escreve "sono 4/10" para uma nota 4 de 5 */
export const CHECK_IN_SCALES = 'sono, energia, dor muscular e estresse vão de 1 a 5';

const MAX_RESULT_CHARS = 6000;

/**
 * Limites de escrita por execução do agente. Mesmo com prompt injection (texto do usuário, notas de memória),
 * uma execução não consegue inundar a memória, as propostas ou os sinais de segurança.
 */
export const MAX_WRITES_PER_RUN = { save_memory_note: 3, create_proposal: 2, flag_safety: 2, log_meal: 6, change_menu: 2, delete_meal: 2, cancel_workout: 2, log_workout: 2, log_progress: 3, log_check_in: 2 } as const;
/** todas criam proposta e dividem o mesmo limite */
const PROPOSAL_TOOLS: readonly string[] = ['create_proposal', 'change_menu', 'delete_meal', 'cancel_workout', 'log_workout'];
function serialize(value: unknown): string {
  const s = JSON.stringify(value);
  return s.length > MAX_RESULT_CHARS ? `${s.slice(0, MAX_RESULT_CHARS)}…(truncado)` : s;
}

/** runs one tool call; always resolves to the string content of the tool message */
export async function executeTool(name: string, rawArgs: string, tools: CoachToolHandlers, context: CoachContext, state: ToolRunState): Promise<string> {
  const fail = (error: string, extra: Record<string, unknown> = {}): string => {
    state.toolCalls.push({ name, ok: false });
    return serialize({ ok: false, error, ...extra });
  };
  if (!(name in toolArgSchemas)) return fail(`ferramenta desconhecida: ${name}`);
  const toolName = name as ToolName;
  let json: unknown;
  try {
    json = rawArgs.trim() ? JSON.parse(rawArgs) : {};
  } catch {
    return fail('argumentos não são JSON válido; corrija e tente novamente');
  }
  const parsed = toolArgSchemas[toolName].safeParse(json);
  if (!parsed.success) {
    return fail('argumentos inválidos; corrija e chame novamente', { issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) });
  }
  if (toolName in MAX_WRITES_PER_RUN) {
    if (looksGarbled(JSON.stringify(parsed.data), JSON.stringify(context))) return fail('o texto veio com caracteres corrompidos; reescreva em português e chame de novo');
    const limit = MAX_WRITES_PER_RUN[toolName as keyof typeof MAX_WRITES_PER_RUN];
    const used = toolName === 'save_memory_note' ? state.noteIds.length
      : PROPOSAL_TOOLS.includes(toolName) ? state.proposalIds.length
        : state.toolCalls.filter((c) => c.name === toolName && c.ok).length;
    if (used >= limit) return fail(`limite de ${limit} chamada(s) de ${toolName} por execução atingido; não tente de novo`);
  }
  try {
    const result = await runParsed(toolName, parsed.data, tools, context, state);
    if (result && typeof result === 'object' && 'ok' in result && result.ok === false) {
      state.toolCalls.push({ name, ok: false });
      return serialize(result);
    }
    state.toolCalls.push({ name, ok: true });
    return serialize(result);
  } catch (err) {
    return fail(`erro ao executar ferramenta: ${err instanceof Error ? err.message.slice(0, 200) : 'desconhecido'}`);
  }
}

async function propose(draft: ProposalDraft, tools: CoachToolHandlers, state: ToolRunState): Promise<{ ok: true; id: string; status: string } | { ok: false; error: string }> {
  const key = proposalKey(draft.payload);
  if (state.proposalKeys.has(key)) return { ok: false, error: 'proposta duplicada nesta conversa' };
  const { id } = await tools.createProposal(draft);
  state.proposalKeys.add(key);
  state.proposalIds.push(id);
  return { ok: true, id, status: 'AGUARDANDO o toque dele no cartão: nada foi gravado ainda. Não diga que salvou, registrou, apagou ou mudou.' };
}

async function runParsed(name: ToolName, args: unknown, tools: CoachToolHandlers, context: CoachContext, state: ToolRunState): Promise<unknown> {
  const tz = context.timezone;
  switch (name) {
    case 'get_recent_workouts': {
      const a = args as z.infer<typeof toolArgSchemas.get_recent_workouts>;
      const ws = await tools.getRecentWorkouts({ limit: a.limit });
      return { workouts: ws.map((w) => compactWorkout(w, tz)) };
    }
    case 'get_exercise_history': {
      const a = args as z.infer<typeof toolArgSchemas.get_exercise_history>;
      if (!findExercise(a.exerciseId)) return { ok: false, error: `exerciseId "${a.exerciseId}" não existe no catálogo` };
      return { exerciseId: a.exerciseId, history: await tools.getExerciseHistory({ exerciseId: a.exerciseId, limit: a.limit }) };
    }
    case 'get_progress': {
      const a = args as z.infer<typeof toolArgSchemas.get_progress>;
      const entries = await tools.getProgress({ days: a.days });
      return { entries: entries.map((p) => ({ date: localDate(p.recordedAt, tz), weightKg: p.weightKg, measurements: p.measurements })) };
    }
    case 'get_nutrition_day': {
      const a = args as z.infer<typeof toolArgSchemas.get_nutrition_day>;
      return tools.getNutritionDay({ date: a.date ?? localDate(context.now, tz) });
    }
    case 'get_check_ins': {
      const a = args as z.infer<typeof toolArgSchemas.get_check_ins>;
      const list = await tools.getCheckIns({ days: a.days });
      return { scales: CHECK_IN_SCALES, checkIns: list.map((c) => ({ date: c.date, sleep: c.sleepQuality, sleepHours: c.sleepHours, energy: c.energy, soreness: c.soreness, stress: c.stress, pain: c.painLocations, notes: c.notes })) };
    }
    case 'get_period_summary': {
      const a = args as z.infer<typeof toolArgSchemas.get_period_summary>;
      const bucket = a.months > 3 ? 'month' : a.bucket;
      return { bucket, scales: 'sono e energia de 1 a 5', periods: await tools.getPeriodSummary({ months: a.months, endMonthsAgo: a.endMonthsAgo, bucket }) };
    }
    case 'search_history': {
      const a = args as z.infer<typeof toolArgSchemas.search_history>;
      return { hits: await tools.searchHistory({ query: a.query, limit: a.limit }) };
    }
    case 'search_exercises': {
      const a = args as z.infer<typeof toolArgSchemas.search_exercises>;
      const inMuscle = (e: (typeof EXERCISES)[number]): boolean => (!a.muscle || e.primary === a.muscle || e.secondary.includes(a.muscle)) && (!a.at || worksAtHome(e, a.at));
      let found = searchExercises(a.query).filter(inMuscle);
      // nada com todas as palavras: mostra os que têm mais palavras em comum
      const approximate = found.length === 0;
      if (approximate) {
        const score = new Map<(typeof EXERCISES)[number], number>();
        for (const word of a.query.split(/\s+/).filter((w) => w.length >= 4)) for (const e of searchExercises(word)) score.set(e, (score.get(e) ?? 0) + 1);
        found = [...score.entries()].filter(([e]) => inMuscle(e)).sort((x, y) => y[1] - x[1]).map(([e]) => e);
      }
      const list = found.map((e) => ({
        exerciseId: e.id, name: e.name, muscle: e.primary, stresses: e.stresses,
        ...(a.at || isEquipmentCompatible(e, context.interview.equipment) ? {} : { semEquipamento: true }),
        ...(isAvoided(e, context.interview) ? { evitado: true } : {}),
      }));
      return { approximate, total: list.length, exercises: list.slice(0, 20) };
    }
    case 'get_active_plan':
      return { plan: compactPlan(await tools.getActivePlan()) };
    case 'get_metrics':
      return tools.getMetrics();
    case 'save_memory_note': {
      const a = args as z.infer<typeof toolArgSchemas.save_memory_note>;
      const dup = context.notes.some((n) => n.content.trim().toLowerCase() === a.content.trim().toLowerCase());
      if (dup) return { ok: false, error: 'nota já existe na memória' };
      const replaced = a.replaces ? context.notes[Number(a.replaces.slice(1)) - 1] : undefined;
      if (a.replaces && !replaced) return { ok: false, error: `nota ${a.replaces} não existe em memory` };
      const { id } = await tools.saveMemoryNote({ category: a.category, content: a.content, ...(replaced ? { replacesId: replaced.id } : {}) });
      state.noteIds.push(id);
      return { ok: true, id };
    }
    case 'create_proposal': {
      const a = args as z.infer<typeof toolArgSchemas.create_proposal>;
      const draft: ProposalDraft = { kind: a.kind, title: a.title, rationale: a.rationale, evidence: a.evidence, payload: a.payload };
      const error = validateProposal(draft, context.activePlan) ?? validateNutritionFloor(draft, context) ?? validateActivity(draft, context);
      if (error) return { ok: false, error };
      return propose(draft, tools, state);
    }
    case 'get_menu': {
      const a = args as z.infer<typeof toolArgSchemas.get_menu>;
      return { days: await tools.getMenu({ days: a.days }) };
    }
    case 'change_menu': {
      const a = args as z.infer<typeof toolArgSchemas.change_menu>;
      const draft = await tools.draftMenuChange({
        mealsPerDay: a.mealsPerDay,
        resets: a.resets?.map((r) => ({ mealType: r.mealType === 'all' ? null : r.mealType, date: r.when === 'all' ? null : r.when })),
        changes: a.changes?.map(({ when, ...c }) => ({ ...c, date: when === 'always' ? null : when })),
      });
      if (!draft.ok) return draft;
      const made = await propose({ kind: 'other', title: a.title, rationale: a.rationale, evidence: [], payload: draft.payload }, tools, state);
      return made.ok ? { ...made, meals: draft.meals, mealsPerDay: draft.payload.mealsPerDay } : made;
    }
    case 'get_meal_history': {
      const a = args as z.infer<typeof toolArgSchemas.get_meal_history>;
      const today = localDate(context.now, tz);
      const to = a.to && a.to < today ? a.to : today;
      const from = a.from ?? addDays(to, a.food ? -91 : -13);
      const span = dayNumber(to) - dayNumber(from) + 1;
      if (span < 1) return { ok: false, error: 'from precisa ser antes de to' };
      if (span > 92) return { ok: false, error: 'período de no máximo 92 dias; para mais, use get_period_summary' };
      const h = await tools.getMealHistory({ from, to, ...(a.food ? { food: a.food } : {}) });
      if (a.food) return { from, to, food: a.food, times: h.days.reduce((n, d) => n + d.meals.length, 0), meals: h.days.flatMap((d) => d.meals.map((m) => ({ date: d.date, ...m }))).slice(-20) };
      return { from, to, daysLogged: h.daysLogged, avgKcal: h.avgKcal, avgProteinG: h.avgProteinG, topFoods: h.topFoods, days: span <= 5 ? h.days : h.days.map((d) => `${d.date}: ${d.kcal} kcal, ${d.proteinG} g prot, ${d.meals.length} refeições`) };
    }
    case 'delete_meal': {
      const a = args as z.infer<typeof toolArgSchemas.delete_meal>;
      const meal = await tools.findMeal({ id: a.mealId });
      if (!meal) return { ok: false, error: 'refeição não encontrada; confira o id' };
      const summary = meal.items.join(', ').slice(0, 400);
      const made = await propose({ kind: 'other', title: `Apagar refeição de ${meal.date.slice(8)}/${meal.date.slice(5, 7)}`, rationale: `Sai do dia: ${meal.kcal} kcal e ${meal.proteinG} g de proteína.`, evidence: [], payload: { type: 'delete_meal', mealId: a.mealId, date: meal.date, mealType: meal.mealType, summary } }, tools, state);
      return made.ok ? { ...made, meal } : made;
    }
    case 'cancel_workout': {
      const open = await tools.findOpenWorkout();
      if (!open) return { ok: false, error: 'não há treino em andamento; diga isso a ele. Treino concluído não pode ser cancelado' };
      const n = open.sets.length;
      const made = await propose({
        kind: 'other', title: `Cancelar treino: ${open.name}`.slice(0, 120), evidence: [],
        rationale: n ? `As séries registradas nele (${n} até agora) serão apagadas. Para guardar o que já fez, recuse e use “Concluir treino”.` : 'Nada foi registrado nele. O treino é apagado e você pode começar outro.',
        payload: { type: 'cancel_workout', workoutId: open.id, name: open.name.slice(0, 200) },
      }, tools, state);
      return made.ok ? { ...made, name: open.name, startedOn: localDate(open.startedAt, tz), setsLogged: n } : made;
    }
    case 'log_progress': {
      const a = args as z.infer<typeof toolArgSchemas.log_progress>;
      const measurements = a.measurements ?? {};
      if (a.weightKg === undefined && !Object.keys(measurements).length) return { ok: false, error: 'informe o peso ou alguma medida' };
      const today = localDate(context.now, tz);
      const date = a.date ?? today;
      const age = dayNumber(today) - dayNumber(date);
      if (age < 0 || age > 60) return { ok: false, error: `date ${date} precisa estar entre hoje e 60 dias atrás` };
      const r = await tools.logProgress({ date, weightKg: a.weightKg, measurements, confirmed: a.confirmed });
      if ('suspicious' in r) return { ok: false, error: `peso muito diferente do último registrado (${r.lastKg} kg); pergunte se está certo e, se ele confirmar, mande confirmed true` };
      return { ok: true, ...r, date, weightKg: a.weightKg, measurements };
    }
    case 'log_check_in': {
      const a = args as Partial<CheckInRequest>;
      if (!Object.keys(a).length) return { ok: false, error: 'nada para registrar' };
      const r = await tools.logCheckIn(a);
      if ('missing' in r) return { ok: false, error: `nada foi gravado (ainda não há check-in hoje); não diga que anotou. Pergunte em uma frase (nota de 1 a 5): ${r.missing.join(', ')}` };
      const c = r.checkIn;
      return { ok: true, scales: CHECK_IN_SCALES, checkIn: { sleep: c.sleepQuality, sleepHours: c.sleepHours, energy: c.energy, soreness: c.soreness, stress: c.stress, pain: c.painLocations, notes: c.notes } };
    }
    case 'log_workout': {
      const a = args as z.infer<typeof toolArgSchemas.log_workout>;
      const today = localDate(context.now, tz);
      const date = a.date ?? today;
      const age = dayNumber(today) - dayNumber(date);
      if (age < 0 || age > 30) return { ok: false, error: `date ${date} precisa estar entre hoje e 30 dias atrás` };
      const ids = a.exercises.map((e) => e.exerciseId);
      const missing = ids.filter((id) => !findExercise(id));
      if (missing.length) return { ok: false, error: `exerciseIds fora do catálogo: ${missing.join(', ')}; use search_exercises` };
      if (new Set(ids).size !== ids.length) return { ok: false, error: 'há exercício repetido na lista; junte as séries' };
      if (a.dayKey && !context.activePlan?.content.days.some((d) => d.key === a.dayKey)) return { ok: false, error: `dayKey "${a.dayKey}" não existe no plano ativo (use null para treino livre)` };
      const sets = a.exercises.reduce((n, e) => n + e.sets.length, 0);
      const made = await propose({
        kind: 'other', title: `Registrar treino: ${a.name}`, rationale: 'Confira as cargas e repetições. Ao aceitar, entra no seu histórico e na progressão.', evidence: [],
        payload: { type: 'log_workout', date, name: a.name, dayKey: a.dayKey, perceivedEffort: a.perceivedEffort, exercises: a.exercises },
      }, tools, state);
      return made.ok ? { ...made, date, totalSets: sets } : made;
    }
    case 'log_meal': {
      const a = args as z.infer<typeof toolArgSchemas.log_meal>;
      const today = localDate(context.now, tz);
      const date = a.date ?? today;
      const age = dayNumber(today) - dayNumber(date);
      if (age < 0 || age > 30) return { ok: false, error: `date ${date} precisa estar entre hoje e 30 dias atrás` };
      const items = a.items.map(({ quantityStated, ...i }) => mapItem({ ...i, confidence: quantityStated ? 'high' : 'low' }));
      const { id, duplicate } = await tools.logMeal({ mealType: a.mealType, date, time: a.time, items, source: context.photoCount ? 'photo' : 'manual', replacesMealId: a.replacesMealId });
      if (duplicate) return { ok: false, error: `essa refeição já está registrada (id ${id}); não registre de novo` };
      const day = await tools.getNutritionDay({ date });
      const sum = (k: 'energyKcal' | 'proteinGrams'): number => Math.round(items.reduce((s, i) => s + i[k], 0));
      return {
        ok: true, id, date, items: items.map((i) => ({ name: i.name, grams: i.grams, kcal: Math.round(i.energyKcal), proteinG: Math.round(i.proteinGrams) })),
        mealKcal: sum('energyKcal'), mealProteinG: sum('proteinGrams'),
        day: { kcal: Math.round(day.energyKcal), proteinG: Math.round(day.proteinGrams), targetKcal: day.targets?.energyKcal ?? null, targetProteinG: day.targets?.proteinGrams ?? null },
      };
    }
    case 'flag_safety': {
      const a = args as z.infer<typeof toolArgSchemas.flag_safety>;
      await tools.flagSafety({ rule: a.rule, severity: a.severity, context: a.context });
      state.safety = maxSeverity(state.safety, a.severity);
      return { ok: true };
    }
  }
}
