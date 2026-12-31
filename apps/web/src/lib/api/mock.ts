import {
  checkInRequestSchema, createMealRequestSchema, createActivityRequestSchema, interviewSchema, logSetRequestSchema, progressEntryRequestSchema,
  completeWorkoutRequestSchema, registerRequestSchema, loginRequestSchema,
} from '@linesfit/contracts';
import type { BodyScan, TimelineDay } from '@linesfit/contracts';
import type {
  Activity, CheckIn, CoachMessage, CoachNote, CoachProposal, Consent, ConsentRequest, Interview, Me, Meal, MealItemInput, MealType,
  MetricLine, MetricPoint, MuscleGroup, MuscleState, NutritionTargets, PlanDay, Profile, ProgressEntry,
  ProposalPayload, StatusSignal, TrainingPlan, TrainingPlanContent, Workout, WorkoutSet, LoadSuggestion,
  SendCoachMessageResponse, MealAnalysis, BodySnapshot, Measurements,
} from '@linesfit/contracts';
import { MUSCLE_GROUPS, mealItemFromFood } from '@linesfit/contracts';
import { ApiError } from './errors';
import type { LinesFitApi } from './types';
import {
  EXERCISES, EXERCISE_BY_ID, FOOD_BY_ID, abcPlanContent, homePlanContent, macrosFor, normalizeText, prng,
  searchFoods, uuid,
} from './mock-catalog';
import { MUSCLE_LABEL } from '../labels';
import { formatKg, formatNumber, formatShortDate, localIsoDate } from '../format';

/* ================================================================== */
/* Estado                                                              */
/* ================================================================== */

export interface MockState {
  version: 1;
  session: boolean;
  password: string;
  me: Me;
  profile: Profile;
  /** `decidedAt` ausente em estados antigos do localStorage */
  consents: Array<ConsentRequest & { decidedAt?: string }>;
  bodyScans?: BodyScan[];
  plans: TrainingPlan[];
  workouts: Workout[];
  progress: ProgressEntry[];
  checkIns: CheckIn[];
  meals: Meal[];
  targets: NutritionTargets | null;
  messages: CoachMessage[];
  proposals: CoachProposal[];
  notes: CoachNote[];
  focusMuscles: MuscleGroup[];
  activities?: Activity[];
}

const STORAGE_KEY = 'linesfit-mock-v1';
const DAY = 86_400_000;

export interface MockApiOptions {
  /** latência simulada (ms). Padrão: 120–380 ms aleatório. Use 0 em testes. */
  latencyMs?: number;
  /** persistência (padrão: localStorage no navegador; nada no servidor). */
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  /** relógio injetável para testes. */
  now?: () => Date;
  /** estado inicial ('demo' semeia usuário com 6 semanas; 'empty' começa deslogado sem conta). */
  initial?: 'demo' | 'empty';
  seed?: number;
}

/* ================================================================== */
/* Helpers de data                                                     */
/* ================================================================== */

function atDaysAgo(now: Date, days: number, hour: number, minute = 0): Date {
  const d = new Date(now.getTime() - days * DAY);
  d.setHours(hour, minute, 0, 0);
  return d;
}
const iso = (d: Date) => d.toISOString();
const sameLocalDay = (a: string | Date, b: Date) => localIsoDate(new Date(a)) === localIsoDate(b);
const round1 = (n: number) => Math.round(n * 10) / 10;
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const epley = (load: number, reps: number) => load * (1 + reps / 30);

/* ================================================================== */
/* Seed                                                                */
/* ================================================================== */

const BASE_LOADS: Record<string, number> = {
  bench_press: 62.5, incline_db_press: 22, incline_bench_press: 50, db_shoulder_press: 18, lateral_raise: 8,
  machine_fly: 35, triceps_rope: 25, lat_pulldown: 55, barbell_row: 55, seated_row: 50, face_pull: 20,
  barbell_curl: 25, hammer_curl: 12, back_squat: 80, leg_press: 160, romanian_deadlift: 70, leg_curl: 40,
  standing_calf: 60, cable_crunch: 30,
};

interface MealTemplate { type: MealType; hour: number; items: Array<[string, number]> }
const MEAL_TEMPLATES: MealTemplate[][] = [
  [
    { type: 'breakfast', hour: 7, items: [['pao_frances', 50], ['ovo_mexido', 100], ['mamao', 160], ['cafe', 100]] },
    { type: 'breakfast', hour: 7, items: [['tapioca', 60], ['queijo_minas', 30], ['ovo_cozido', 100], ['cafe', 100]] },
    { type: 'breakfast', hour: 7, items: [['iogurte_grego', 100], ['aveia', 30], ['banana', 70], ['pasta_amendoim', 15]] },
    { type: 'breakfast', hour: 7, items: [['cuscuz', 120], ['ovo_cozido', 100], ['cafe', 100]] },
  ],
  [
    { type: 'lunch', hour: 12, items: [['arroz_branco', 150], ['feijao_carioca', 100], ['frango_grelhado', 140], ['salada_folhas', 60], ['azeite', 8]] },
    { type: 'lunch', hour: 12, items: [['arroz_branco', 140], ['feijao_preto', 100], ['patinho_moido', 120], ['brocolis', 60]] },
    { type: 'lunch', hour: 12, items: [['arroz_integral', 150], ['feijao_carioca', 90], ['alcatra', 130], ['salada_folhas', 60], ['tomate', 80]] },
    { type: 'lunch', hour: 12, items: [['macarrao', 180], ['patinho_moido', 120], ['salada_folhas', 50]] },
  ],
  [
    { type: 'snack', hour: 16, items: [['whey', 30], ['banana', 70], ['aveia', 20]] },
    { type: 'snack', hour: 16, items: [['iogurte_natural', 170], ['granola', 40]] },
    { type: 'snack', hour: 16, items: [['pao_integral', 50], ['peito_peru', 45], ['requeijao', 20]] },
  ],
  [
    { type: 'dinner', hour: 20, items: [['arroz_branco', 120], ['feijao_carioca', 80], ['tilapia', 140], ['salada_folhas', 60]] },
    { type: 'dinner', hour: 20, items: [['batata_doce', 200], ['frango_grelhado', 150], ['brocolis', 80], ['azeite', 8]] },
    { type: 'dinner', hour: 20, items: [['mandioca', 150], ['alcatra', 120], ['salada_folhas', 60]] },
    { type: 'dinner', hour: 20, items: [['ovo_mexido', 150], ['pao_integral', 50], ['abacate', 60]] },
  ],
];

function buildMealItems(items: Array<[string, number]>, rand: () => number, scale = 1): Meal['items'] {
  return items.map(([foodId, base]) => {
    const grams = base * scale;
    const food = FOOD_BY_ID.get(foodId);
    if (!food) throw new Error(`food ${foodId}`);
    const g = Math.round(grams * (0.88 + rand() * 0.24));
    return {
      id: uuid(rand), name: food.name, foodId, grams: g, portionDescription: `${g} g`, confidence: 'high' as const,
      ...macrosFor(food, g),
    };
  });
}

function mealFrom(items: Meal['items'], mealType: MealType, eatenAt: Date, source: 'manual' | 'photo', rand: () => number): Meal {
  return { id: uuid(rand), eatenAt: iso(eatenAt), mealType, source, ...sumMacros(items), items };
}

function sumMacros(items: Array<Pick<MealItemInput, 'energyKcal' | 'proteinGrams' | 'carbohydrateGrams' | 'fatGrams'>>) {
  const t = items.reduce(
    (a, i) => ({ energyKcal: a.energyKcal + i.energyKcal, proteinGrams: a.proteinGrams + i.proteinGrams, carbohydrateGrams: a.carbohydrateGrams + i.carbohydrateGrams, fatGrams: a.fatGrams + i.fatGrams }),
    { energyKcal: 0, proteinGrams: 0, carbohydrateGrams: 0, fatGrams: 0 },
  );
  return { energyKcal: Math.round(t.energyKcal), proteinGrams: round1(t.proteinGrams), carbohydrateGrams: round1(t.carbohydrateGrams), fatGrams: round1(t.fatGrams) };
}

export function computeTargets(interview: Interview): NutritionTargets {
  const age = new Date().getFullYear() - interview.birthYear;
  const bmr = 10 * interview.weightKg + 6.25 * interview.heightCm - 5 * age + (interview.sex === 'male' ? 5 : -161);
  const factor = { sedentary: 1.2, light: 1.375, moderate: 1.55, high: 1.725, very_high: 1.9 }[interview.activityLevel];
  const tdee = Math.round(bmr * factor);
  const delta = { hypertrophy: 250, fat_loss: -450, recomposition: 0, strength: 150, health: 0 }[interview.goal];
  const energyKcal = Math.round((tdee + delta) / 10) * 10;
  const proteinGrams = Math.round(interview.weightKg * (interview.goal === 'fat_loss' ? 2.2 : 2));
  const fatGrams = Math.round(interview.weightKg * 0.9);
  const carbohydrateGrams = Math.max(0, Math.round((energyKcal - proteinGrams * 4 - fatGrams * 9) / 4));
  return {
    energyKcal, proteinGrams, carbohydrateGrams, fatGrams, tdeeKcal: tdee, method: 'formula',
    explanation: `Gasto estimado de ${formatNumber(tdee, 0)} kcal (Mifflin-St Jeor × atividade) ${delta >= 0 ? '+' : '−'} ${Math.abs(delta)} kcal para o objetivo. Proteína ${interview.goal === 'fat_loss' ? '2,2' : '2'} g/kg.`,
  };
}

const DEMO_INTERVIEW: Interview = {
  goal: 'hypertrophy', experience: 'intermediate', daysPerWeek: 4, sessionMinutes: 60, equipment: 'full_gym',
  preferredExercises: ['Supino reto com barra', 'Agachamento livre'], avoidedExercises: ['Desenvolvimento atrás da nuca'],
  injuries: 'Ombro direito incomoda em movimentos acima da cabeça com carga alta.', hasMedicalClearance: true,
  sex: 'male', birthYear: 1993, heightCm: 178, weightKg: 77.2, activityLevel: 'moderate',
  dietaryRestrictions: 'Não gosto de peixe cru.', mealsPerDay: 4,
  measurements: { chestCm: 98, waistCm: 84, hipCm: 97, armCm: 34, thighCm: 56, calfCm: 37, neckCm: 38, shouldersCm: 116 },
};

function makeSets(day: PlanDay, start: Date, weekIndex: number, rand: () => number): WorkoutSet[] {
  const sets: WorkoutSet[] = [];
  let t = start.getTime() + 5 * 60_000;
  day.exercises.forEach((pex, position) => {
    const exDef = EXERCISE_BY_ID.get(pex.exerciseId);
    const step = exDef?.loadStepKg ?? 2.5;
    const base = BASE_LOADS[pex.exerciseId] ?? 20;
    // estagnação proposital na remada curvada após a semana 2
    const progression = pex.exerciseId === 'barbell_row' ? Math.min(1, Math.floor(weekIndex / 2)) : Math.floor(weekIndex / 2);
    const load = round1(base + step * progression);
    for (let s = 1; s <= pex.sets; s++) {
      const reps = pex.repMin + Math.floor(rand() * (pex.repMax - pex.repMin + 1)) - (s > 2 && rand() < 0.4 ? 1 : 0);
      const rpe = [7, 7.5, 8, 8, 8.5, 9][Math.floor(rand() * 6)] ?? 8;
      t += (pex.restSeconds + 40) * 1000;
      sets.push({
        id: uuid(rand), exerciseId: pex.exerciseId, exerciseName: pex.name, position, setNumber: s,
        loadKg: exDef?.loadStepKg === 0 ? null : load, repetitions: Math.max(pex.repMin - 1, reps), rpe, completedAt: iso(new Date(t)),
      });
    }
  });
  return sets;
}

export function seedDemo(now: Date, seed = 7, email = 'demo@linesfit.app'): MockState {
  const rand = prng(seed);
  const userId = uuid(rand);
  const interview = DEMO_INTERVIEW;

  const planV1: TrainingPlan = {
    id: uuid(rand), version: 1, status: 'archived', createdAt: iso(atDaysAgo(now, 43, 9)),
    rationale: 'Intermediário, 4 dias/semana, academia completa e foco em hipertrofia: divisão ABC rotativa com 10–16 séries semanais por grupo e progressão dupla.',
    content: abcPlanContent('v1'),
  };
  const planV2: TrainingPlan = {
    id: uuid(rand), version: 2, status: 'active', createdAt: iso(atDaysAgo(now, 12, 21)),
    rationale: 'Versão 2: supino inclinado com barra trocado por halteres para reduzir estresse no ombro direito (proposta aceita).',
    content: abcPlanContent('v2'),
  };

  // Treinos: seg, ter, qui, sex nas últimas 6 semanas
  const workouts: Workout[] = [];
  const keys = ['A', 'B', 'C'];
  let k = 0;
  for (let d = 42; d >= 1; d--) {
    const date = atDaysAgo(now, d, 19, 10);
    const wd = date.getDay();
    if (![1, 2, 4, 5].includes(wd)) continue;
    if (rand() < 0.08) continue; // falta ocasional
    const plan = d > 12 ? planV1 : planV2;
    const day = plan.content.days[k % 3]!;
    k++;
    const weekIndex = Math.floor((42 - d) / 7);
    const sets = makeSets(day, date, weekIndex, rand);
    const end = new Date(new Date(sets[sets.length - 1]!.completedAt!).getTime() + 3 * 60_000);
    workouts.push({
      id: uuid(rand), planId: plan.id, dayKey: day.key, name: `Treino ${day.key} · ${day.name}`, status: 'completed',
      startedAt: iso(date), completedAt: iso(end), perceivedEffort: 7 + Math.floor(rand() * 3),
      notes: null, sets, plannedExercises: day.exercises, suggestions: [],
    });
    void keys;
  }

  // Check-ins
  const checkIns: CheckIn[] = [];
  for (let d = 41; d >= 1; d--) {
    if (rand() > 0.86 && d !== 9 && d !== 4) continue;
    const date = atDaysAgo(now, d, 7, 30);
    const pain = d === 9 || d === 4 ? (['shoulder'] as const) : [];
    checkIns.push({
      id: uuid(rand), date: localIsoDate(date), createdAt: iso(date),
      sleepQuality: 2 + Math.floor(rand() * 4), sleepHours: round1(5.5 + rand() * 3), energy: 2 + Math.floor(rand() * 4),
      soreness: 1 + Math.floor(rand() * 4), stress: 1 + Math.floor(rand() * 4), painLocations: [...pain],
      notes: pain.length ? 'Ombro direito incomodou no aquecimento.' : '',
    });
  }

  // Progresso: peso a cada ~3 dias, medidas no início, meio e agora
  const progress: ProgressEntry[] = [];
  const firstM = interview.measurements;
  const midM: Measurements = { chestCm: 99.2, waistCm: 83.6, hipCm: 97.2, armCm: 34.8, thighCm: 56.8, calfCm: 37.2, neckCm: 38.2, shouldersCm: 117.3 };
  const nowM: Measurements = { chestCm: 100.6, waistCm: 83.1, hipCm: 97.6, armCm: 35.6, thighCm: 57.6, calfCm: 37.5, neckCm: 38.4, shouldersCm: 118.6 };
  for (let d = 42; d >= 1; d -= rand() < 0.5 ? 2 : 3) {
    const w = 77.2 + 0.031 * (42 - d) + (rand() - 0.5) * 0.7;
    const measurements = d === 42 ? firstM : d <= 22 && d >= 20 ? midM : {};
    progress.push({ id: uuid(rand), recordedAt: iso(atDaysAgo(now, d, 7, 5)), weightKg: round1(w), measurements, notes: null });
  }
  progress.push({ id: uuid(rand), recordedAt: iso(atDaysAgo(now, 0, 7, 2)), weightKg: 78.6, measurements: nowM, notes: 'Medidas com fita, em jejum.' });
  if (!progress.some((p) => Object.keys(p.measurements).length && p !== progress[0] && p !== progress[progress.length - 1])) {
    const mid = progress[Math.floor(progress.length / 2)];
    if (mid) mid.measurements = midM;
  }

  // Refeições
  const meals: Meal[] = [];
  for (let d = 41; d >= 0; d--) {
    const hourNow = now.getHours();
    MEAL_TEMPLATES.forEach((group) => {
      const tpl = group[Math.floor(rand() * group.length)]!;
      if (d === 0 && tpl.hour > Math.max(8, hourNow)) return; // hoje: só o que já passou
      if (d > 0 && rand() < 0.06) return;
      const eatenAt = atDaysAgo(now, d, tpl.hour, Math.floor(rand() * 50));
      meals.push(mealFrom(buildMealItems(tpl.items, rand, 1.95), tpl.type, eatenAt, rand() < 0.15 ? 'photo' : 'manual', rand));
    });
  }

  const targets: NutritionTargets = {
    ...computeTargets(interview), method: 'adaptive', tdeeKcal: 2690, energyKcal: 2940,
    explanation: 'TDEE adaptativo de 2.690 kcal (peso médio vs consumo das últimas 4 semanas) + 250 kcal para ganho de massa magra. Proteína 2 g/kg.',
  };
  targets.carbohydrateGrams = Math.round((targets.energyKcal - targets.proteinGrams * 4 - targets.fatGrams * 9) / 4);

  // Propostas
  const pAccepted: CoachProposal = {
    id: uuid(rand), kind: 'swap_exercise', title: 'Trocar supino inclinado com barra por halteres',
    rationale: 'Halteres permitem trajetória mais natural e reduzem o estresse no ombro direito.',
    evidence: ['Ombro direito citado na entrevista', 'Dor relatada no check-in após treino A'],
    payload: { type: 'swap_exercise', dayKey: 'A', fromExerciseId: 'incline_bench_press', toExerciseId: 'incline_db_press' },
    status: 'accepted', createdAt: iso(atDaysAgo(now, 13, 20)), decidedAt: iso(atDaysAgo(now, 12, 21)),
  };
  const rowSessions = workouts.filter((w) => w.sets.some((s) => s.exerciseId === 'barbell_row')).slice(-3);
  const pRow: CoachProposal = {
    id: uuid(rand), kind: 'swap_exercise', title: 'Variar a remada curvada por remada unilateral',
    rationale: 'A remada curvada não evolui há 3 sessões. Uma variação unilateral renova o estímulo das costas e alivia a lombar.',
    evidence: rowSessions.map((w) => {
      const best = w.sets.filter((s) => s.exerciseId === 'barbell_row').reduce((m, s) => Math.max(m, epley(s.loadKg ?? 0, s.repetitions ?? 0)), 0);
      return `${formatShortDate(w.startedAt)}: e1RM ${formatNumber(best, 1)} kg`;
    }).concat('Regra: sem aumento de e1RM em 3 sessões → propor variação'),
    payload: { type: 'swap_exercise', dayKey: 'B', fromExerciseId: 'barbell_row', toExerciseId: 'one_arm_db_row' },
    status: 'pending', createdAt: iso(atDaysAgo(now, 5, 20)), decidedAt: null,
  };
  const painDates = checkIns.filter((c) => c.painLocations.includes('shoulder')).map((c) => formatShortDate(c.date));
  const pShoulder: CoachProposal = {
    id: uuid(rand), kind: 'swap_exercise', title: 'Trocar desenvolvimento por landmine press',
    rationale: 'Dor no ombro apareceu 2 vezes em 14 dias. O landmine mantém o estímulo de ombros com trajetória em arco, mais amigável à articulação. Se a dor persistir, procure um fisioterapeuta.',
    evidence: [`Dor no ombro nos check-ins de ${painDates.join(' e ')}`, 'Nota de memória: ombro direito sensível acima da cabeça', 'Regra: dor ≥ 2× em 14 dias no mesmo local'],
    payload: { type: 'swap_exercise', dayKey: 'A', fromExerciseId: 'db_shoulder_press', toExerciseId: 'landmine_press' },
    status: 'pending', createdAt: iso(atDaysAgo(now, 3, 8)), decidedAt: null,
  };

  const lastSunday = atDaysAgo(now, ((now.getDay() + 7) % 7) || 7, 20);
  const lastWorkout = workouts[workouts.length - 1];
  const messages: CoachMessage[] = [
    msg(rand, 'coach', 'weekly_review', lastSunday, [pRow.id],
      '**Revisão da semana**\n\n- 4 de 4 treinos feitos — aderência perfeita.\n- Supino reto: e1RM subiu para **84 kg** (+2,5%).\n- Peso médio **+0,2 kg/semana**, dentro da faixa para hipertrofia.\n- Proteína média de 151 g (meta 154 g).\n\nUm ponto de atenção: a **remada curvada** não evolui há 3 sessões. Deixei uma proposta de variação para você decidir.'),
    msg(rand, 'user', 'user_message', atDaysAgo(now, 3, 7, 50), [], 'Senti o ombro direito de novo no desenvolvimento ontem.'),
    msg(rand, 'coach', 'user_message', atDaysAgo(now, 3, 8), [pShoulder.id],
      'Obrigado por avisar. É a **segunda vez em 14 dias** que o ombro aparece, então anotei na sua memória e preparei uma troca:\n\n- **Desenvolvimento com halteres → landmine press**, mesma função, trajetória mais amigável.\n- Até lá, reduza a carga do desenvolvimento em ~20% e pare se a dor passar de 3/10.\n\nSe doer em repouso ou piorar, procure um fisioterapeuta.'),
    ...(lastWorkout ? [msg(rand, 'coach', 'post_workout', new Date(new Date(lastWorkout.completedAt!).getTime() + 60_000), [],
      `**${lastWorkout.name}** concluído: ${lastWorkout.sets.length} séries.\n\nBoa execução — no próximo, tente **+1 repetição** nas séries que ficaram abaixo do topo da faixa antes de subir carga.`)] : []),
    msg(rand, 'coach', 'daily_briefing', atDaysAgo(now, 0, 7), [],
      'Bom dia! Hoje é dia de treino. Faça o check-in rápido para eu ajustar a sessão ao seu sono e à sua recuperação.\n\nVocê tem **2 propostas** esperando decisão.', false),
  ];

  const notes: CoachNote[] = [
    { id: uuid(rand), category: 'injury', content: 'Ombro direito sensível em movimentos acima da cabeça com carga alta. Dor relatada 2× em dezembro.', createdAt: iso(atDaysAgo(now, 3, 8)) },
    { id: uuid(rand), category: 'routine', content: 'Prefere treinar à noite, por volta das 19h, de segunda a sexta.', createdAt: iso(atDaysAgo(now, 40, 10)) },
    { id: uuid(rand), category: 'nutrition', content: 'Não gosta de peixe cru; aceita tilápia e salmão grelhados.', createdAt: iso(atDaysAgo(now, 38, 13)) },
    { id: uuid(rand), category: 'goal', content: 'Quer ganhar massa sem passar de 82 kg até o meio do ano.', createdAt: iso(atDaysAgo(now, 30, 20)) },
  ];

  return {
    version: 1, session: true, password: 'linesfit',
    me: { id: userId, email, displayName: 'Alex', timezone: 'America/Sao_Paulo', onboardingCompleted: true, createdAt: iso(atDaysAgo(now, 44, 9)) },
    profile: { interview, version: 1, updatedAt: iso(atDaysAgo(now, 44, 9)) },
    consents: [{ purpose: 'terms', decision: 'granted', documentVersion: '1.0' }, { purpose: 'ai_analysis', decision: 'granted', documentVersion: '1.0' }],
    plans: [planV1, planV2], workouts, progress, checkIns, meals, targets, messages,
    proposals: [pAccepted, pRow, pShoulder], notes, focusMuscles: ['shoulders'],
  };
}

/** Última decisão por finalidade (mesma regra do GET /v1/consents). */
export function latestConsents(s: Pick<MockState, 'consents' | 'me'>): Consent[] {
  const latest = new Map<Consent['purpose'], Consent>();
  for (const c of s.consents) {
    latest.set(c.purpose, { purpose: c.purpose, decision: c.decision, documentVersion: c.documentVersion ?? '1.0', decidedAt: c.decidedAt ?? s.me.createdAt });
  }
  return [...latest.values()];
}

function msg(rand: () => number, role: CoachMessage['role'], trigger: CoachMessage['trigger'], at: Date, proposalIds: string[], content: string, read = true, safety: CoachMessage['safety'] = null): CoachMessage {
  return { id: uuid(rand), role, trigger, content, proposalIds, safety, createdAt: iso(at), readAt: read ? iso(at) : null };
}

export function seedFresh(now: Date, email: string, displayName: string, password: string, seed = 11): MockState {
  const rand = prng(seed);
  return {
    version: 1, session: true, password,
    me: { id: uuid(rand), email, displayName, timezone: 'America/Sao_Paulo', onboardingCompleted: false, createdAt: iso(now) },
    profile: { interview: null, version: null, updatedAt: null },
    consents: [{ purpose: 'terms', decision: 'granted', documentVersion: '1.0' }],
    plans: [], workouts: [], progress: [], checkIns: [], meals: [], targets: null, messages: [], proposals: [], notes: [], focusMuscles: [],
  };
}

/* ================================================================== */
/* Regras (imitação simplificada do packages/engine)                   */
/* ================================================================== */

function activePlanOf(s: MockState) {
  return s.plans.find((p) => p.status === 'active') ?? null;
}

function completedWorkouts(s: MockState) {
  return s.workouts.filter((w) => w.status === 'completed').sort((a, b) => a.startedAt.localeCompare(b.startedAt));
}

function describeSets(sets: WorkoutSet[]): string {
  const load = sets.find((x) => x.loadKg !== null)?.loadKg ?? null;
  const reps = sets.map((x) => x.repetitions ?? 0).join(' · ');
  return load === null ? `${reps} reps` : `${formatKg(load)} × ${reps}`;
}

export function suggestionsFor(s: MockState, day: PlanDay): LoadSuggestion[] {
  const done = completedWorkouts(s);
  return day.exercises.map((pex) => {
    const exDef = EXERCISE_BY_ID.get(pex.exerciseId);
    let lastSets: WorkoutSet[] = [];
    for (let i = done.length - 1; i >= 0 && !lastSets.length; i--) {
      lastSets = done[i]!.sets.filter((x) => x.exerciseId === pex.exerciseId);
    }
    if (!lastSets.length) {
      return { exerciseId: pex.exerciseId, loadKg: null, repTarget: pex.repMin, reason: 'Primeira vez: escolha uma carga que deixe ~2 repetições na reserva.', lastPerformance: null };
    }
    const load = Math.max(...lastSets.map((x) => x.loadKg ?? 0));
    const allTop = lastSets.every((x) => (x.repetitions ?? 0) >= pex.repMax);
    const maxRpe = Math.max(...lastSets.map((x) => x.rpe ?? 10));
    const step = exDef?.loadStepKg ?? 2.5;
    const lastPerformance = describeSets(lastSets);
    if (exDef?.loadStepKg === 0) {
      return { exerciseId: pex.exerciseId, loadKg: null, repTarget: Math.min(pex.repMax, Math.min(...lastSets.map((x) => x.repetitions ?? 0)) + 1), reason: 'Peso corporal: busque +1 repetição por série.', lastPerformance };
    }
    if (allTop && maxRpe <= 8) {
      return { exerciseId: pex.exerciseId, loadKg: round1(load + step), repTarget: pex.repMin, reason: `Topo da faixa com RPE ≤ 8 na última sessão: +${formatNumber(step)} kg.`, lastPerformance };
    }
    const minReps = Math.min(...lastSets.map((x) => x.repetitions ?? 0));
    return { exerciseId: pex.exerciseId, loadKg: load, repTarget: Math.min(pex.repMax, minReps + 1), reason: 'Mantenha a carga e busque +1 repetição nas séries abaixo do topo.', lastPerformance };
  });
}

function nextDay(s: MockState): PlanDay | null {
  const plan = activePlanOf(s);
  if (!plan) return null;
  const done = completedWorkouts(s);
  const last = done[done.length - 1];
  const idx = last ? plan.content.days.findIndex((d) => d.key === last.dayKey) : -1;
  return plan.content.days[(idx + 1) % plan.content.days.length] ?? plan.content.days[0] ?? null;
}

function checkInAdjustment(c: CheckIn | null): string | null {
  if (!c) return null;
  if (c.painLocations.length) return `Dor relatada (${c.painLocations.length > 1 ? 'vários locais' : c.painLocations[0] === 'shoulder' ? 'ombro' : 'articulação'}): evite exercícios que doam e reduza a carga em 20% onde houver desconforto.`;
  if (c.sleepQuality <= 2 || c.energy <= 2) return 'Sono/energia baixos: faça 1 série a menos nos compostos e pare a 2 repetições da falha.';
  if (c.soreness >= 4) return 'Dor muscular alta: aqueça mais e mantenha as cargas da última sessão.';
  return null;
}

function dayTotals(s: MockState, date: string) {
  return sumMacros(s.meals.filter((m) => localIsoDate(new Date(m.eatenAt)) === date));
}

function recoveryScore(c: CheckIn): number {
  return Math.round(((c.sleepQuality + c.energy + (6 - c.soreness) + (6 - c.stress)) / 20) * 100);
}

function ema(values: number[], alpha = 0.25): number[] {
  const out: number[] = [];
  values.forEach((v, i) => out.push(i === 0 ? v : alpha * v + (1 - alpha) * out[i - 1]!));
  return out;
}

export function computeSignals(s: MockState, now: Date): StatusSignal[] {
  const interview = s.profile.interview;
  const signals: StatusSignal[] = [];
  // treino
  const since14 = now.getTime() - 14 * DAY;
  const done14 = completedWorkouts(s).filter((w) => new Date(w.startedAt).getTime() >= since14).length;
  const planned = (interview?.daysPerWeek ?? 3) * 2;
  if (!activePlanOf(s) || completedWorkouts(s).length < 2) {
    signals.push({ area: 'training', level: 'insufficient_data', headline: 'Comece pelo primeiro treino', detail: 'Precisamos de pelo menos 2 sessões para avaliar.', value: null, unit: null });
  } else {
    const pct = Math.round((done14 / planned) * 100);
    signals.push({ area: 'training', level: pct >= 80 ? 'on_track' : pct >= 60 ? 'attention' : 'off_track', headline: `${done14} de ${planned} treinos em 14 dias`, detail: pct >= 80 ? 'Constância ótima. Cargas subindo nos principais.' : 'Algumas faltas recentes: tente manter os dias fixos.', value: Math.min(100, pct), unit: '%' });
  }
  // nutrição
  const days: string[] = [];
  for (let i = 1; i <= 7; i++) days.push(localIsoDate(new Date(now.getTime() - i * DAY)));
  const withMeals = days.map((d) => dayTotals(s, d)).filter((t) => t.energyKcal > 0);
  if (!s.targets || withMeals.length < 3) {
    signals.push({ area: 'nutrition', level: 'insufficient_data', headline: 'Registre suas refeições', detail: 'Com 3 dias de registro mostramos a média.', value: null, unit: null });
  } else {
    const kcal = avg(withMeals.map((t) => t.energyKcal));
    const prot = avg(withMeals.map((t) => t.proteinGrams));
    const dev = Math.abs(kcal / s.targets.energyKcal - 1);
    const pdev = Math.max(0, 1 - prot / s.targets.proteinGrams);
    const worst = Math.max(dev, pdev);
    signals.push({ area: 'nutrition', level: worst <= 0.1 ? 'on_track' : worst <= 0.2 ? 'attention' : 'off_track', headline: `${Math.round((kcal / s.targets.energyKcal) * 100)}% da meta calórica (7 dias)`, detail: `Média ${formatNumber(kcal, 0)} kcal e ${formatNumber(prot, 0)} g de proteína por dia.`, value: Math.round((kcal / s.targets.energyKcal) * 100), unit: '%' });
  }
  // recuperação
  const recent = s.checkIns.filter((c) => new Date(c.createdAt).getTime() >= now.getTime() - 7 * DAY);
  if (recent.length < 3) {
    signals.push({ area: 'recovery', level: 'insufficient_data', headline: 'Faça check-ins diários', detail: 'Leva 30 segundos e ajusta o treino do dia.', value: null, unit: null });
  } else {
    const score = Math.round(avg(recent.map(recoveryScore)));
    signals.push({ area: 'recovery', level: score >= 65 ? 'on_track' : score >= 50 ? 'attention' : 'off_track', headline: `Recuperação ${score}/100`, detail: `Sono médio ${formatNumber(avg(recent.map((c) => c.sleepQuality)), 1)}/5 nos últimos 7 dias.`, value: score, unit: '/100' });
  }
  // corpo
  const weights = s.progress.filter((p) => p.weightKg !== null).sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
  if (weights.length < 4) {
    signals.push({ area: 'body', level: 'insufficient_data', headline: 'Pese-se 2× por semana', detail: 'A tendência aparece após algumas pesagens.', value: null, unit: null });
  } else {
    const e = ema(weights.map((w) => w.weightKg!));
    const spanDays = (new Date(weights[weights.length - 1]!.recordedAt).getTime() - new Date(weights[0]!.recordedAt).getTime()) / DAY;
    const ratePct = ((e[e.length - 1]! - e[0]!) / e[0]!) * 100 / Math.max(1, spanDays / 7);
    const goal = interview?.goal ?? 'health';
    const [lo, hi] = goal === 'hypertrophy' ? [0.1, 0.35] : goal === 'fat_loss' ? [-1, -0.5] : [-0.25, 0.25];
    const inRange = ratePct >= lo && ratePct <= hi;
    const near = ratePct >= lo - 0.15 && ratePct <= hi + 0.15;
    signals.push({ area: 'body', level: inRange ? 'on_track' : near ? 'attention' : 'off_track', headline: `${ratePct >= 0 ? '+' : '−'}${formatNumber(Math.abs(ratePct), 2)}% de peso/semana`, detail: `Faixa ideal para o objetivo: ${formatNumber(lo, 2)}% a ${formatNumber(hi, 2)}% por semana (tendência EMA).`, value: round1(e[e.length - 1]!), unit: 'kg' });
  }
  return signals;
}

const TARGET_SETS: Record<MuscleGroup, number> = { chest: 12, back: 14, shoulders: 10, biceps: 8, triceps: 8, forearms: 4, core: 6, glutes: 8, quads: 12, hamstrings: 8, calves: 8 };

export function computeMuscles(s: MockState, now: Date): MuscleState[] {
  const since = now.getTime() - 7 * DAY;
  const weekly = new Map<MuscleGroup, number>();
  const last = new Map<MuscleGroup, string>();
  for (const w of completedWorkouts(s)) {
    for (const set of w.sets) {
      const e = EXERCISE_BY_ID.get(set.exerciseId);
      if (!e) continue;
      const at = set.completedAt ?? w.startedAt;
      const recentEnough = new Date(at).getTime() >= since;
      const apply = (m: MuscleGroup, f: number) => {
        if (recentEnough) weekly.set(m, (weekly.get(m) ?? 0) + f);
        if (f >= 1 && (!last.get(m) || last.get(m)! < at)) last.set(m, at);
      };
      apply(e.primary, 1);
      e.secondary.forEach((m) => apply(m, 0.5));
    }
  }
  return MUSCLE_GROUPS.map((muscle) => {
    const weeklySets = round1(weekly.get(muscle) ?? 0);
    const lastTrainedAt = last.get(muscle) ?? null;
    const hoursSince = lastTrainedAt ? (now.getTime() - new Date(lastTrainedAt).getTime()) / 3_600_000 : Infinity;
    let state: MuscleState['state'] = 'idle';
    if (s.focusMuscles.includes(muscle)) state = 'focus';
    else if (hoursSince < 48) state = 'recovering';
    else if (weeklySets >= TARGET_SETS[muscle] * 0.5) state = 'trained';
    return { muscle, state, weeklySets, targetSets: TARGET_SETS[muscle], lastTrainedAt };
  });
}

function trendOf(points: MetricPoint[], tolerance: number): MetricLine['trend'] {
  if (points.length < 3) return 'unknown';
  const third = Math.max(1, Math.floor(points.length / 3));
  const a = avg(points.slice(0, third).map((p) => p.value));
  const b = avg(points.slice(-third).map((p) => p.value));
  const rel = (b - a) / Math.max(1e-6, Math.abs(a));
  return rel > tolerance ? 'up' : rel < -tolerance ? 'down' : 'flat';
}

export function computeLines(s: MockState): MetricLine[] {
  const goal = s.profile.interview?.goal ?? 'health';
  // força: soma dos melhores e1RM dos levantamentos principais, por semana (carry-forward)
  const main = ['bench_press', 'back_squat', 'lat_pulldown', 'barbell_row', 'one_arm_db_row', 'goblet_squat', 'push_up'];
  const best = new Map<string, number>();
  const byWeek = new Map<string, number>();
  for (const w of completedWorkouts(s)) {
    for (const set of w.sets) {
      if (!main.includes(set.exerciseId) || set.loadKg === null || !set.repetitions) continue;
      best.set(set.exerciseId, Math.max(best.get(set.exerciseId) ?? 0, epley(set.loadKg, set.repetitions)));
    }
    const d = new Date(w.startedAt);
    const sunday = new Date(d.getTime() + ((7 - d.getDay()) % 7) * DAY);
    byWeek.set(localIsoDate(sunday), Math.round([...best.values()].reduce((a, b) => a + b, 0)));
  }
  const strength = [...byWeek.entries()].map(([date, value]) => ({ date, value })).sort((a, b) => a.date.localeCompare(b.date));
  const weight = s.progress.filter((p) => p.weightKg !== null).map((p) => ({ date: localIsoDate(new Date(p.recordedAt)), value: p.weightKg! })).sort((a, b) => a.date.localeCompare(b.date));
  const dates = [...new Set(s.meals.map((m) => localIsoDate(new Date(m.eatenAt))))].sort();
  const nutrition = s.targets ? dates.slice(0, -1).map((date) => ({ date, value: Math.round((dayTotals(s, date).energyKcal / s.targets!.energyKcal) * 100) })) : [];
  const recovery = [...s.checkIns].sort((a, b) => a.date.localeCompare(b.date)).map((c) => ({ date: c.date, value: recoveryScore(c) }));

  const sT = trendOf(strength, 0.02);
  const wT = trendOf(weight, 0.004);
  const nT = trendOf(nutrition, 0.05);
  const rT = trendOf(recovery, 0.05);
  const lastN = avg(nutrition.slice(-7).map((p) => p.value));
  return [
    { id: 'strength', label: 'Força', unit: 'kg (e1RM somado)', trend: sT, favorable: sT === 'unknown' ? null : sT === 'up', points: strength },
    { id: 'weight', label: 'Peso', unit: 'kg', trend: wT, favorable: wT === 'unknown' ? null : goal === 'hypertrophy' || goal === 'strength' ? wT === 'up' : goal === 'fat_loss' ? wT === 'down' : wT === 'flat', points: weight },
    { id: 'nutrition', label: 'Nutrição', unit: '% da meta', trend: nT, favorable: nutrition.length < 3 ? null : Math.abs(lastN - 100) <= 10, points: nutrition },
    { id: 'recovery', label: 'Recuperação', unit: '/100', trend: rT, favorable: rT === 'unknown' ? null : rT !== 'down', points: recovery },
  ];
}

function bodySnapshots(s: MockState): { first: BodySnapshot | null; current: BodySnapshot | null } {
  const iv = s.profile.interview;
  if (!iv) return { first: null, current: null };
  const sorted = [...s.progress].sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
  const firstEntry = sorted.find((p) => Object.keys(p.measurements).length > 0) ?? sorted[0];
  const first: BodySnapshot = firstEntry
    ? { date: localIsoDate(new Date(firstEntry.recordedAt)), heightCm: iv.heightCm, weightKg: firstEntry.weightKg ?? iv.weightKg, measurements: firstEntry.measurements, estimatedKeys: [], bodyFatPct: null }
    : { date: localIsoDate(new Date(s.profile.updatedAt ?? Date.now())), heightCm: iv.heightCm, weightKg: iv.weightKg, measurements: iv.measurements, estimatedKeys: [], bodyFatPct: null };
  let measurements: Measurements = { ...iv.measurements };
  let weightKg = iv.weightKg;
  let date = first.date;
  for (const p of sorted) {
    measurements = { ...measurements, ...p.measurements };
    if (p.weightKg !== null) weightKg = p.weightKg;
    date = localIsoDate(new Date(p.recordedAt));
  }
  return { first, current: { date, heightCm: iv.heightCm, weightKg, measurements, estimatedKeys: [], bodyFatPct: null } };
}

function buildPlanFor(interview: Interview): TrainingPlanContent {
  const base = interview.equipment === 'full_gym' ? abcPlanContent('v2') : homePlanContent();
  const avoided = interview.avoidedExercises.map(normalizeText);
  const days = base.days.map((d) => ({
    ...d,
    exercises: d.exercises.filter((e) => !avoided.some((a) => a && normalizeText(e.name).includes(a))).map((e) => ({
      ...e,
      sets: interview.experience === 'beginner' ? Math.max(2, e.sets - 1) : interview.experience === 'advanced' ? e.sets + (e.sets >= 4 ? 0 : 1) : e.sets,
    })),
  })).map((d, i) => (d.exercises.length ? d : base.days[i]!));
  const name = `${{ hypertrophy: 'Hipertrofia', fat_loss: 'Definição', recomposition: 'Recomposição', strength: 'Força', health: 'Saúde' }[interview.goal]} ${base.split}`;
  return { ...base, name, days };
}

function applyPayload(content: TrainingPlanContent, payload: ProposalPayload): TrainingPlanContent {
  const c: TrainingPlanContent = structuredClone(content);
  if (payload.type === 'swap_exercise') {
    const to = EXERCISE_BY_ID.get(payload.toExerciseId);
    for (const d of c.days) if (d.key === payload.dayKey) {
      d.exercises = d.exercises.map((e) => (e.exerciseId === payload.fromExerciseId ? { ...e, exerciseId: payload.toExerciseId, name: to?.name ?? payload.toExerciseId } : e));
    }
  } else if (payload.type === 'adjust_volume') {
    for (const d of c.days) if (d.key === payload.dayKey) d.exercises = d.exercises.map((e) => (e.exerciseId === payload.exerciseId ? { ...e, sets: payload.sets } : e));
  } else if (payload.type === 'deload') {
    c.deload = true;
    c.weeks = 1;
    c.name = `${content.name} · deload`;
    for (const d of c.days) d.exercises = d.exercises.map((e) => ({ ...e, sets: Math.max(1, Math.round(e.sets * 0.6)), notes: 'Deload: −10% de carga' }));
  }
  return c;
}

/* ================================================================== */
/* Coach offline (modo sem IA)                                         */
/* ================================================================== */

function coachReply(s: MockState, text: string, now: Date, rand: () => number): { content: string; safety: CoachMessage['safety']; proposals: CoachProposal[]; notes: CoachNote[] } {
  const t = normalizeText(text);
  const proposals: CoachProposal[] = [];
  const notes: CoachNote[] = [];
  if (/(dor no peito|aperto no peito|falta de ar|desmai|palpita)/.test(t)) {
    return {
      content: '**Pare o treino agora.** Dor no peito, falta de ar ou desmaio podem ser sinais sérios. Procure atendimento médico imediatamente (SAMU **192**). Não vou prescrever treino até você ter liberação médica.',
      safety: 'urgent', proposals, notes,
    };
  }
  if (/(dormi mal|nao dormi|sono ruim|insonia|cansad)/.test(t)) {
    notes.push({ id: uuid(rand), category: 'routine', content: `Relatou sono ruim em ${formatShortDate(now)}.`, createdAt: iso(now) });
    return {
      content: 'Entendido — sono ruim derruba força e recuperação. Para hoje:\n\n- Faça **1 série a menos** nos exercícios compostos.\n- Pare a **2–3 repetições da falha** (RPE ≤ 7).\n- Se a energia estiver muito baixa, troque por 30 min de caminhada.\n\nAnotei isso na memória para acompanhar se vira padrão.',
      safety: null, proposals, notes,
    };
  }
  if (/dor|doeu|doendo|machuc|lesao/.test(t)) {
    const area = /ombro/.test(t) ? 'ombro' : /joelho/.test(t) ? 'joelho' : /lombar|costas/.test(t) ? 'lombar' : /cotovelo/.test(t) ? 'cotovelo' : 'articulação';
    notes.push({ id: uuid(rand), category: 'injury', content: `Dor no ${area} relatada em ${formatShortDate(now)}: "${text.slice(0, 120)}"`, createdAt: iso(now) });
    const pendingShoulder = s.proposals.find((p) => p.status === 'pending' && p.payload.type === 'swap_exercise' && p.payload.fromExerciseId === 'db_shoulder_press');
    if (area === 'ombro' && !pendingShoulder) {
      const plan = activePlanOf(s);
      const hasPress = plan?.content.days.some((d) => d.exercises.some((e) => e.exerciseId === 'db_shoulder_press'));
      if (hasPress) {
        proposals.push({
          id: uuid(rand), kind: 'swap_exercise', title: 'Trocar desenvolvimento por landmine press', status: 'pending', createdAt: iso(now), decidedAt: null,
          rationale: 'Trajetória em arco reduz o estresse no ombro mantendo o estímulo dos deltoides.',
          evidence: [`Relato no chat em ${formatShortDate(now)}`, 'Exercício atual estressa o ombro acima da cabeça'],
          payload: { type: 'swap_exercise', dayKey: 'A', fromExerciseId: 'db_shoulder_press', toExerciseId: 'landmine_press' },
        });
      }
    }
    return {
      content: `Sinto muito pelo ${area}. Registrei na sua memória.\n\n- Evite movimentos que reproduzam a dor; dor até **3/10** que não piora costuma ser tolerável.\n- Reduza a carga em ~20% nos exercícios que envolvem o ${area}.\n${proposals.length ? '- Preparei uma **proposta de troca** — veja abaixo.\n' : pendingShoulder && area === 'ombro' ? '- Já existe uma proposta de troca pendente para isso.\n' : ''}\nSe doer em repouso, inchar ou piorar, procure um fisioterapeuta ou médico.`,
      safety: 'warning', proposals, notes,
    };
  }
  if (/troc|substitu|nao gosto|enjoei/.test(t)) {
    const plan = activePlanOf(s);
    const all = plan?.content.days.flatMap((d) => d.exercises.map((e) => ({ day: d.key, e }))) ?? [];
    const hit = all.find(({ e }) => t.includes(normalizeText(e.name).split(' ')[0]!) && normalizeText(e.name).split(' ')[0]!.length > 4 && t.includes(normalizeText(e.name).split(' ').slice(0, 2).join(' ')));
    if (hit && plan) {
      const from = EXERCISE_BY_ID.get(hit.e.exerciseId);
      const used = new Set(all.map((x) => x.e.exerciseId));
      const alt = EXERCISES.find((x) => x.primary === from?.primary && !used.has(x.id) && x.equipment.includes(s.profile.interview?.equipment ?? 'full_gym'));
      if (alt) {
        proposals.push({
          id: uuid(rand), kind: 'swap_exercise', title: `Trocar ${hit.e.name.toLowerCase()} por ${alt.name.toLowerCase()}`, status: 'pending', createdAt: iso(now), decidedAt: null,
          rationale: `Mesmo músculo principal (${MUSCLE_LABEL[alt.primary].toLowerCase()}), séries e faixa de repetições mantidas.`,
          evidence: ['Pedido no chat'],
          payload: { type: 'swap_exercise', dayKey: hit.day, fromExerciseId: hit.e.exerciseId, toExerciseId: alt.id },
        });
        return { content: `Claro. Sugiro **${alt.name}** no lugar de **${hit.e.name}** (treino ${hit.day}). Aceite a proposta abaixo para aplicar no plano.`, safety: null, proposals, notes };
      }
    }
    const names = all.slice(0, 6).map((x) => `- ${x.e.name} (treino ${x.day})`).join('\n');
    return { content: `Posso trocar sim. Qual exercício? Escreva o nome, por exemplo:\n\n${names}`, safety: null, proposals, notes };
  }
  if (/semana|resumo|como estou|progresso/.test(t)) {
    const sig = computeSignals(s, now);
    const lines = sig.map((x) => `- **${{ training: 'Treino', nutrition: 'Nutrição', recovery: 'Recuperação', body: 'Corpo' }[x.area]}:** ${x.headline}`).join('\n');
    const pending = s.proposals.filter((p) => p.status === 'pending').length;
    return { content: `Resumo dos últimos dias:\n\n${lines}\n\n${pending ? `Você tem **${pending} proposta(s)** pendente(s).` : 'Nenhuma proposta pendente.'}`, safety: null, proposals, notes };
  }
  if (/viaj|ferias|sem academia/.test(t)) {
    notes.push({ id: uuid(rand), category: 'routine', content: `Viagem/sem academia mencionada em ${formatShortDate(now)}.`, createdAt: iso(now) });
    return { content: 'Boa viagem! Sem academia, faça 3×/semana: flexões, agachamento búlgaro, remada com mochila e prancha — 3 séries perto da falha. Mantenha a proteína alta (~2 g/kg) e não se preocupe com pequenas oscilações de peso.', safety: null, proposals, notes };
  }
  return {
    content: 'Anotado. Estou no **modo offline** (sem IA conectada), então respondo a relatos como "dormi mal", "senti dor no ombro", "quero trocar um exercício" ou "como está minha semana?".',
    safety: null, proposals, notes,
  };
}

/* ================================================================== */
/* API mock                                                            */
/* ================================================================== */

function defaultStorage(): MockApiOptions['storage'] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {
    /* acesso negado */
  }
  return null;
}

export function createMockApi(options: MockApiOptions = {}): LinesFitApi & { _state: () => MockState | null; _reset: (s: MockState | null) => void } {
  const now = options.now ?? (() => new Date());
  const storage = options.storage === undefined ? defaultStorage() : options.storage;
  const rand = prng((options.seed ?? Date.now()) & 0xffffffff);

  let state: MockState | null = null;
  const stored = storage?.getItem(STORAGE_KEY);
  if (stored) {
    try {
      const parsed = JSON.parse(stored) as MockState;
      if (parsed.version === 1) state = parsed;
    } catch {
      state = null;
    }
  }
  if (!state && (options.initial ?? 'demo') === 'demo') state = seedDemo(now(), options.seed ?? 7);

  const save = () => {
    if (!storage) return;
    try {
      if (state) storage.setItem(STORAGE_KEY, JSON.stringify(state));
      else storage.removeItem(STORAGE_KEY);
    } catch {
      /* cota cheia: segue só em memória */
    }
  };
  save();

  const delay = () => {
    const ms = options.latencyMs ?? 120 + Math.random() * 260;
    return ms > 0 ? new Promise<void>((r) => setTimeout(r, ms)) : Promise.resolve();
  };
  const fail = (status: number, error: string, message: string): never => {
    throw new ApiError({ status, code: 'http_error', error, message });
  };
  const authed = (): MockState => {
    if (!state || !state.session) return fail(401, 'Unauthorized', 'Sessão ausente ou expirada');
    return state;
  };
  const clone = <T,>(v: T): T => structuredClone(v);

  async function run<T>(fn: () => T, mutate = false): Promise<T> {
    await delay();
    const out = fn();
    if (mutate) save();
    return clone(out);
  }

  const findWorkout = (s: MockState, id: string) => s.workouts.find((w) => w.id === id) ?? fail(404, 'Not Found', 'Treino não encontrado');

  function pushCoach(s: MockState, trigger: CoachMessage['trigger'], content: string, proposalIds: string[] = [], safety: CoachMessage['safety'] = null): CoachMessage {
    const m = msg(rand, 'coach', trigger, now(), proposalIds, content, false, safety);
    s.messages.push(m);
    return m;
  }

  function decide(id: string, decision: 'accepted' | 'rejected') {
    const s = authed();
    const p = s.proposals.find((x) => x.id === id) ?? fail(404, 'Not Found', 'Proposta não encontrada');
    if (p.status !== 'pending') fail(409, 'Conflict', 'Esta proposta já foi decidida');
    p.status = decision;
    p.decidedAt = iso(now());
    let plan: TrainingPlan | null = null;
    let targets: NutritionTargets | null = null;
    if (decision === 'accepted') {
      const { payload } = p;
      if (payload.type === 'cancel_workout') s.workouts = s.workouts.filter((w) => w.id !== payload.workoutId || w.status === 'completed');
      const active = activePlanOf(s);
      if (p.payload.type === 'nutrition_target' && s.targets) {
        s.targets = { ...s.targets, energyKcal: p.payload.energyKcal, proteinGrams: p.payload.proteinGrams, carbohydrateGrams: Math.max(0, Math.round((p.payload.energyKcal - p.payload.proteinGrams * 4 - s.targets.fatGrams * 9) / 4)), explanation: `Meta ajustada pelo coach: ${p.title}.` };
        targets = s.targets;
      } else if (active && !['none', 'log_activity', 'menu_change', 'delete_meal', 'cancel_workout', 'log_workout'].includes(p.payload.type)) {
        let content = active.content;
        if (p.payload.type === 'new_block' || p.payload.type === 'reduce_days') {
          const iv = s.profile.interview;
          if (iv) content = buildPlanFor(p.payload.type === 'reduce_days' ? { ...iv, daysPerWeek: p.payload.daysPerWeek } : iv);
        } else content = applyPayload(active.content, p.payload);
        active.status = 'archived';
        plan = { id: uuid(rand), version: Math.max(...s.plans.map((x) => x.version)) + 1, status: 'active', createdAt: iso(now()), rationale: `Versão gerada ao aceitar: ${p.title}.`, content };
        s.plans.push(plan);
        if (p.payload.type === 'swap_exercise' && p.payload.fromExerciseId === 'db_shoulder_press') s.focusMuscles = s.focusMuscles.filter((m) => m !== 'shoulders');
      }
    }
    return { proposal: p, plan, targets };
  }

  const api: LinesFitApi & { _state: () => MockState | null; _reset: (s: MockState | null) => void } = {
    _state: () => state,
    _reset: (s) => { state = s; save(); },

    health: () => run(() => ({ status: 'ok' as const, service: 'linesfit-api' as const, timestamp: new Date().toISOString() })),

    register: (body) => run(() => {
      const b = registerRequestSchema.parse(body);
      if (state && state.me.email === b.email) fail(409, 'Conflict', 'Já existe uma conta com este e-mail');
      state = seedFresh(now(), b.email, b.displayName, b.password, Math.floor(rand() * 1e6));
      return state.me;
    }, true),

    login: (body) => run(() => {
      const b = loginRequestSchema.parse(body);
      if (state && state.me.email === b.email) {
        if (state.password !== b.password && b.password !== 'linesfit') fail(401, 'Unauthorized', 'E-mail ou senha incorretos');
        state.session = true;
        return state.me;
      }
      // qualquer outro e-mail entra na conta demo (modo mock)
      state = seedDemo(now(), 7, b.email);
      state.password = b.password;
      return state.me;
    }, true),

    logout: () => run(() => { if (state) state.session = false; }, true),
    me: () => run(() => authed().me),
    getProfile: () => run(() => authed().profile),

    putProfile: (body) => run(() => {
      const s = authed();
      const interview = interviewSchema.parse(body);
      s.profile = { interview, version: (s.profile.version ?? 0) + 1, updatedAt: iso(now()) };
      if (!s.targets || s.targets.method === 'formula') s.targets = computeTargets(interview);
      if (!s.progress.length) s.progress.push({ id: uuid(rand), recordedAt: iso(now()), weightKg: interview.weightKg, measurements: interview.measurements, notes: 'Dados da entrevista' });
      return s.profile;
    }, true),

    consent: (body) => run(() => {
      const record = { purpose: body.purpose, decision: body.decision, documentVersion: body.documentVersion ?? '1.0', decidedAt: iso(now()) };
      authed().consents.push(record);
      return record;
    }, true),

    listConsents: () => run(() => latestConsents(authed())),

    generatePlan: () => run(() => {
      const s = authed();
      const iv = s.profile.interview ?? fail(400, 'Bad Request', 'Complete a entrevista antes de gerar o plano');
      s.plans.forEach((p) => { if (p.status === 'active') p.status = 'archived'; });
      const content = buildPlanFor(iv);
      const plan: TrainingPlan = {
        id: uuid(rand), version: (s.plans.reduce((m, p) => Math.max(m, p.version), 0)) + 1, status: 'active', createdAt: iso(now()), content,
        rationale: `${content.split} com ${content.days.length} treinos alternados para ${iv.daysPerWeek} dias/semana, ~${iv.sessionMinutes} min por sessão. Nível ${iv.experience === 'beginner' ? 'iniciante: menos séries e foco em técnica' : iv.experience === 'advanced' ? 'avançado: mais volume' : 'intermediário: 10–16 séries semanais por grupo'}. Progressão dupla nas cargas.`,
      };
      s.plans.push(plan);
      s.me.onboardingCompleted = true;
      if (!s.messages.length) {
        pushCoach(s, 'daily_briefing', `Seu plano **${content.name}** está pronto! Comece pelo **treino ${content.days[0]?.key}** e faça o check-in diário — é com ele que eu ajusto cada sessão.`);
      }
      return plan;
    }, true),

    activePlan: () => run(() => activePlanOf(authed())),
    listPlans: () => run(() => [...authed().plans].sort((a, b) => b.version - a.version)),
    exercises: () => run(() => EXERCISES),

    today: () => run(() => {
      const s = authed();
      const n = now();
      const date = localIsoDate(n);
      const checkIn = s.checkIns.find((c) => c.date === date) ?? null;
      const plan = activePlanOf(s);
      const inProgress = s.workouts.find((w) => w.status === 'in_progress') ?? null;
      const doneToday = completedWorkouts(s).filter((w) => w.completedAt && sameLocalDay(w.completedAt, n)).pop() ?? null;
      let day: PlanDay | null = null;
      if (plan) {
        const key = inProgress?.dayKey ?? doneToday?.dayKey ?? null;
        day = (key ? plan.content.days.find((d) => d.key === key) : null) ?? nextDay(s);
      }
      const h = n.getHours();
      const hello = h < 5 ? 'Boa madrugada' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
      const totals = dayTotals(s, date);
      const latest = [...s.messages].filter((m) => m.role === 'coach').sort((a, b) => a.createdAt.localeCompare(b.createdAt)).pop() ?? null;
      const weeks = new Set(completedWorkouts(s).map((w) => { const d = new Date(w.startedAt); return Math.floor((d.getTime() - d.getDay() * DAY) / (7 * DAY)); }));
      let streak = 0;
      const thisWeek = Math.floor((n.getTime() - n.getDay() * DAY) / (7 * DAY));
      for (let w = thisWeek - 1; weeks.has(w); w--) streak++;
      return {
        date, greeting: `${hello}, ${s.me.displayName ?? 'atleta'}`, onboardingCompleted: s.me.onboardingCompleted,
        signals: computeSignals(s, n), checkIn,
        nextWorkout: plan && day ? {
          planId: plan.id, day, suggestions: suggestionsFor(s, day), inProgressWorkoutId: inProgress?.id ?? null,
          completedToday: !!doneToday && !inProgress, adjustedForCheckIn: checkInAdjustment(checkIn),
          cardio: (s.activities ?? []).some((a) => a.date === date) ? null : { kind: 'treadmill' as const, when: 'after' as const, minutes: 15, intensity: 'light' as const, reason: 'Melhora o fôlego sem atrapalhar a força.' },
        } : null,
        nutrition: { ...totals, targets: s.targets, activityBonusKcal: 0 }, activities: (s.activities ?? []).filter((a) => a.date === date),
        latestCoachMessage: latest,
        unreadCoachMessages: s.messages.filter((m) => m.role === 'coach' && !m.readAt).length,
        pendingProposals: s.proposals.filter((p) => p.status === 'pending').length,
        streakWeeks: streak,
      };
    }),

    startWorkout: (body) => run(() => {
      const s = authed();
      const plan = activePlanOf(s) ?? fail(400, 'Bad Request', 'Nenhum plano ativo');
      const existing = s.workouts.find((w) => w.status === 'in_progress');
      if (existing) {
        if (existing.dayKey !== body.dayKey) fail(409, 'Conflict', `Há um treino ${existing.dayKey} em andamento`);
        return existing;
      }
      const day = plan.content.days.find((d) => d.key === body.dayKey) ?? fail(404, 'Not Found', 'Dia do plano não encontrado');
      const w: Workout = {
        id: uuid(rand), planId: plan.id, dayKey: day.key, name: `Treino ${day.key} · ${day.name}`, status: 'in_progress',
        startedAt: iso(now()), completedAt: null, perceivedEffort: null, notes: null, sets: [], plannedExercises: day.exercises,
        suggestions: suggestionsFor(s, day),
      };
      s.workouts.push(w);
      return w;
    }, true),

    listWorkouts: () => run(() => [...authed().workouts].sort((a, b) => b.startedAt.localeCompare(a.startedAt)).map((w) => ({
      id: w.id, name: w.name, dayKey: w.dayKey, status: w.status, startedAt: w.startedAt, completedAt: w.completedAt,
      totalSets: w.sets.length, volumeKg: Math.round(w.sets.reduce((a, x) => a + (x.loadKg ?? 0) * (x.repetitions ?? 0), 0)),
    }))),

    getWorkout: (id) => run(() => findWorkout(authed(), id)),

    logSet: (id, body) => run(() => {
      const s = authed();
      const w = findWorkout(s, id);
      if (w.status !== 'in_progress') fail(409, 'Conflict', 'Treino já concluído');
      const b = logSetRequestSchema.parse(body);
      const pos = w.plannedExercises.findIndex((p) => p.exerciseId === b.exerciseId);
      const name = w.plannedExercises[pos]?.name ?? EXERCISE_BY_ID.get(b.exerciseId)?.name ?? b.exerciseId;
      w.sets = w.sets.filter((x) => !(x.exerciseId === b.exerciseId && x.setNumber === b.setNumber));
      const set: WorkoutSet = { id: uuid(rand), exerciseId: b.exerciseId, exerciseName: name, position: Math.max(0, pos), setNumber: b.setNumber, loadKg: b.loadKg, repetitions: b.repetitions, rpe: b.rpe, completedAt: iso(now()) };
      w.sets.push(set);
      return set;
    }, true),

    deleteSet: (id, setId) => run(() => {
      const w = findWorkout(authed(), id);
      w.sets = w.sets.filter((x) => x.id !== setId);
    }, true),

    cancelWorkout: (id) => run(() => {
      const s = authed();
      if (findWorkout(s, id).status === 'completed') fail(409, 'Conflict', 'Este treino já foi concluído e não pode ser cancelado.');
      s.workouts = s.workouts.filter((w) => w.id !== id);
    }, true),

    completeWorkout: (id, body) => run(() => {
      const s = authed();
      const w = findWorkout(s, id);
      const b = completeWorkoutRequestSchema.parse(body);
      w.status = 'completed';
      w.completedAt = iso(now());
      w.perceivedEffort = b.perceivedEffort;
      w.notes = b.notes || null;
      const volume = w.sets.reduce((a, x) => a + (x.loadKg ?? 0) * (x.repetitions ?? 0), 0);
      const planned = w.plannedExercises.reduce((a, p) => a + p.sets, 0);
      const prs: string[] = [];
      const prev = completedWorkouts(s).filter((x) => x.id !== w.id);
      for (const pex of w.plannedExercises) {
        const mine = w.sets.filter((x) => x.exerciseId === pex.exerciseId && x.loadKg !== null);
        if (!mine.length) continue;
        const best = Math.max(...mine.map((x) => epley(x.loadKg!, x.repetitions ?? 0)));
        const before = Math.max(0, ...prev.flatMap((x) => x.sets.filter((y) => y.exerciseId === pex.exerciseId && y.loadKg !== null).map((y) => epley(y.loadKg!, y.repetitions ?? 0))));
        if (before > 0 && best > before * 1.005) prs.push(pex.name);
      }
      const effortNote = b.perceivedEffort >= 9 ? 'Esforço muito alto hoje — se repetir na próxima, sugiro manter as cargas.' : b.perceivedEffort <= 5 ? 'Esforço baixo: há espaço para subir carga onde você bateu o topo da faixa.' : 'Esforço na medida certa para progredir.';
      pushCoach(s, 'post_workout', `**${w.name}** concluído: ${w.sets.length} de ${planned} séries, **${formatNumber(Math.round(volume), 0)} kg** de volume.\n\n${prs.length ? `Recordes de e1RM: **${prs.join(', ')}**. ` : ''}${effortNote}${b.notes ? `\n\nAnotei sua observação: "${b.notes.slice(0, 140)}".` : ''}`);
      return w;
    }, true),

    addProgress: (body) => run(() => {
      const s = authed();
      const b = progressEntryRequestSchema.parse(body);
      const e: ProgressEntry = { id: uuid(rand), recordedAt: b.recordedAt ?? iso(now()), weightKg: b.weightKg ?? null, measurements: b.measurements, notes: b.notes || null };
      s.progress.push(e);
      return e;
    }, true),

    listProgress: () => run(() => [...authed().progress].sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))),

    checkIn: (body) => run(() => {
      const s = authed();
      const b = checkInRequestSchema.parse(body);
      const date = localIsoDate(now());
      s.checkIns = s.checkIns.filter((c) => c.date !== date);
      const c: CheckIn = { ...b, id: uuid(rand), date, createdAt: iso(now()) };
      s.checkIns.push(c);
      const adj = checkInAdjustment(c);
      if (adj) pushCoach(s, 'check_in', `Check-in recebido. ${adj}`);
      return c;
    }, true),

    todayCheckIn: () => run(() => authed().checkIns.find((c) => c.date === localIsoDate(now())) ?? null),
    nutritionTargets: () => run(() => authed().targets),

    nutritionDay: (date) => run(() => {
      const s = authed();
      const meals = s.meals.filter((m) => localIsoDate(new Date(m.eatenAt)) === date).sort((a, b) => a.eatenAt.localeCompare(b.eatenAt));
      return { date, targets: s.targets, activityBonusKcal: 0, totals: sumMacros(meals), meals };
    }),

    createMeal: (body) => run(() => {
      const s = authed();
      const b = createMealRequestSchema.parse(body);
      const items = b.items.map((i) => ({ ...i, id: uuid(rand) }));
      const meal: Meal = { id: uuid(rand), eatenAt: b.eatenAt ?? iso(now()), mealType: b.mealType, source: b.source, ...sumMacros(items), items };
      s.meals.push(meal);
      return meal;
    }, true),

    deleteMeal: (id) => run(() => {
      const s = authed();
      if (!s.meals.some((m) => m.id === id)) fail(404, 'Not Found', 'Refeição não encontrada');
      s.meals = s.meals.filter((m) => m.id !== id);
    }, true),

    analyzeMeal: (body) => run((): MealAnalysis => {
      const s = authed();
      const ai = [...s.consents].reverse().find((c) => c.purpose === 'ai_analysis');
      if (!ai || ai.decision !== 'granted') fail(403, 'Forbidden', 'Consentimento de análise por IA necessário');
      if (/offline|sem ia/i.test(body.hint ?? '')) {
        return { status: 'unavailable', confidence: 'low', items: [], limitations: ['Análise por foto indisponível sem chave de IA.'], message: 'A análise por foto está indisponível agora. Adicione os itens manualmente.' };
      }
      if (body.imageBase64.length < 400) {
        return { status: 'low_quality', confidence: 'low', items: [], limitations: ['Imagem muito pequena ou escura.'], message: 'Não consegui enxergar bem a foto. Tente com mais luz e o prato inteiro no quadro.' };
      }
      const pick: Array<[string, number, MealItemInput['confidence']]> = [['arroz_branco', 140, 'moderate'], ['feijao_carioca', 90, 'moderate'], ['frango_grelhado', 120, 'high'], ['salada_folhas', 50, 'low']];
      return {
        status: 'complete', confidence: 'moderate',
        items: pick.map(([id, g, confidence]) => {
          const food = FOOD_BY_ID.get(id)!;
          return { name: food.name, foodId: id, grams: g, portionDescription: `~${g} g (estimado)`, confidence, ...macrosFor(food, g) };
        }),
        limitations: ['Quantidades estimadas pela área do prato', 'Óleo de preparo não é visível'],
        message: 'Identifiquei 4 itens. Revise as quantidades antes de salvar.',
      };
    }),

    describeMeal: (body) => run((): MealAnalysis => {
      authed();
      const items = body.text.split(/,| e /).map((t) => searchFoods(t.replace(/[\d½]+/g, '').trim(), 1)[0]).filter((x) => x !== undefined).map((f) => mealItemFromFood(f, f.household.grams));
      return items.length
        ? { status: 'complete', confidence: 'high', items, limitations: [], message: 'Confira as quantidades e salve.' }
        : { status: 'unavailable', confidence: 'low', items: [], limitations: [], message: 'Não entendi os alimentos. Busque cada um pelo nome.' };
    }),

    nutritionMenu: () => run(() => {
      const s = authed();
      const today = localIsoDate(now());
      const option = (items: MealItemInput[], id: string, title?: string) => ({ id, title: title ?? items.slice(0, 3).map((i) => i.name).join(', '), items, ...sumMacros(items) });
      const eaten = new Set(s.meals.filter((m) => localIsoDate(new Date(m.eatenAt)) === today).map((m) => m.mealType));
      const slots = MEAL_TEMPLATES.map((group, i) => {
        const mealType = group[0]!.type;
        const done = eaten.has(mealType);
        return {
          key: `${mealType}-${i}`, mealType, status: done ? 'done' as const : 'open' as const,
          options: done ? [] : group.map((t, n) => option(t.items.map(([id, g]) => mealItemFromFood(FOOD_BY_ID.get(id)!, g)), `${mealType}-${n}`)),
        };
      });
      const frequent = s.meals.slice(-3).map((m) => ({ ...option(m.items.map(({ id: _id, ...it }) => it), m.id), mealType: m.mealType, times: 2 }));
      return { date: today, slots: s.targets ? slots : [], frequent, notes: [] };
    }),

    nutritionWeek: () => run(() => {
      const s = authed();
      if (!s.targets) return { targets: null, days: [], notes: [] };
      const days = Array.from({ length: 7 }, (_, d) => ({
        date: localIsoDate(new Date(now().getTime() + d * 86_400_000)),
        slots: MEAL_TEMPLATES.map((group, i) => {
          const t = group[d % group.length]!;
          const items = t.items.map(([id, g]) => mealItemFromFood(FOOD_BY_ID.get(id)!, g));
          return { key: `${t.type}-${i}`, mealType: t.type, status: 'open' as const, options: [{ id: `${d}-${i}`, title: items.slice(0, 3).map((x) => x.name).join(', '), items, ...sumMacros(items) }] };
        }),
      }));
      return { targets: s.targets, days, notes: [] };
    }),

    resetMenuChange: () => run(() => { authed(); return fail(404, 'Not Found', 'Essa refeição já está no cardápio automático.'); }),
    aiStatus: () => run(() => { authed(); return { provider: null, state: 'off' as const, credits: null, usd: null }; }),
    updateStatus: () => run(() => { authed(); return { current: 'demo', latest: null, available: false, canUpdate: false, notes: '', phase: 'idle' as const }; }),
    applyUpdate: () => run(() => { authed(); return fail(409, 'Conflict', 'O app já está na versão mais nova.'); }),

    createActivity: (body) => run(() => {
      const s = authed();
      const b = createActivityRequestSchema.parse(body);
      const a: Activity = { id: uuid(), date: b.date ?? localIsoDate(now()), kind: b.kind, minutes: b.minutes, distanceKm: b.distanceKm ?? null, intensity: b.intensity, energyKcal: b.minutes * 8, createdAt: iso(now()) };
      s.activities = [a, ...(s.activities ?? [])];
      return a;
    }, true),
    listActivities: () => run(() => [...(authed().activities ?? [])].sort((a, b) => b.date.localeCompare(a.date))),
    deleteActivity: (id) => run(() => { const s = authed(); s.activities = (s.activities ?? []).filter((a) => a.id !== id); }, true),

    foods: (q) => run(() => { authed(); return searchFoods(q); }),
    status: () => run(() => computeSignals(authed(), now())),

    body: () => run(() => {
      const s = authed();
      const snaps = bodySnapshots(s);
      return { sex: s.profile.interview?.sex ?? 'male', first: snaps.first, current: snaps.current, muscles: computeMuscles(s, now()), lines: computeLines(s) };
    }),

    coachMessages: (p = {}) => run(() => {
      const s = authed();
      let list = [...s.messages].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      if (p.before) list = list.filter((m) => m.createdAt < p.before!);
      return list.slice(-(p.limit ?? 50));
    }),

    sendCoach: (text) => run((): SendCoachMessageResponse => {
      const s = authed();
      const trimmed = text.trim();
      if (!trimmed) fail(400, 'Bad Request', 'Mensagem vazia');
      const user = msg(rand, 'user', 'user_message', now(), [], trimmed);
      s.messages.push(user);
      const r = coachReply(s, trimmed, now(), rand);
      s.proposals.push(...r.proposals);
      s.notes.push(...r.notes);
      const coach = msg(rand, 'coach', 'user_message', new Date(now().getTime() + 1000), r.proposals.map((p) => p.id), r.content, true, r.safety);
      s.messages.push(coach);
      return { messages: [user, coach], proposals: r.proposals, mode: 'offline' };
    }, true),

    markRead: (ids) => run(() => {
      const s = authed();
      const t = iso(now());
      let updated = 0;
      s.messages.forEach((m) => { if (!m.readAt && (!ids || !ids.length || ids.includes(m.id))) { m.readAt = t; updated++; } });
      return { updated };
    }, true),

    proposals: (status) => run(() => [...authed().proposals].filter((p) => !status || p.status === status).sort((a, b) => b.createdAt.localeCompare(a.createdAt))),
    acceptProposal: (id) => run(() => decide(id, 'accepted'), true),
    rejectProposal: (id) => run(() => decide(id, 'rejected'), true),
    notes: () => run(() => [...authed().notes].sort((a, b) => b.createdAt.localeCompare(a.createdAt))),

    deleteNote: (id) => run(() => {
      const s = authed();
      s.notes = s.notes.filter((n) => n.id !== id);
    }, true),

    weeklyReview: () => run((): SendCoachMessageResponse => {
      const s = authed();
      const n = now();
      const sig = computeSignals(s, n);
      const proposals: CoachProposal[] = [];
      const plan = activePlanOf(s);
      const lat = plan?.content.days.flatMap((d) => d.exercises.map((e) => ({ d, e }))).find((x) => x.e.exerciseId === 'lateral_raise');
      const muscles = computeMuscles(s, n);
      const sh = muscles.find((m) => m.muscle === 'shoulders');
      if (lat && sh && sh.weeklySets < sh.targetSets && !s.proposals.some((p) => p.status === 'pending' && p.kind === 'adjust_volume')) {
        proposals.push({
          id: uuid(rand), kind: 'adjust_volume', title: 'Elevação lateral: 3 → 4 séries', status: 'pending', createdAt: iso(n), decidedAt: null,
          rationale: 'Ombros abaixo do volume-alvo enquanto o desenvolvimento está limitado pela dor. Uma série extra de elevação lateral compensa sem estressar a articulação.',
          evidence: [`Ombros: ${formatNumber(sh.weeklySets)} de ${sh.targetSets} séries semanais`, 'Elevação lateral não provocou dor nos relatos'],
          payload: { type: 'adjust_volume', dayKey: lat.d.key, exerciseId: 'lateral_raise', sets: Math.min(10, lat.e.sets + 1) },
        });
      }
      s.proposals.push(...proposals);
      const lines = sig.map((x) => `- **${{ training: 'Treino', nutrition: 'Nutrição', recovery: 'Recuperação', body: 'Corpo' }[x.area]}:** ${x.headline}. ${x.detail}`).join('\n');
      const m = pushCoach(s, 'weekly_review', `**Revisão semanal**\n\n${lines}\n\n${proposals.length ? 'Deixei uma proposta de ajuste abaixo.' : 'Nada para mudar no plano esta semana — siga firme.'}`, proposals.map((p) => p.id));
      return { messages: [m], proposals, mode: 'offline' };
    }, true),

    timeline: () => run((): TimelineDay[] => {
      const s = authed();
      const { current } = bodySnapshots(s);
      if (!current) return [];
      const days = new Map<string, TimelineDay>();
      const at = (date: string) => { const d = days.get(date) ?? { date, weightKg: null, tape: {}, scans: [], events: [], snapshot: { ...current, date } }; days.set(date, d); return d; };
      for (const p of s.progress) { const d = at(localIsoDate(new Date(p.recordedAt))); if (p.weightKg !== null) { d.weightKg = p.weightKg; d.snapshot.weightKg = p.weightKg; } Object.assign(d.tape, p.measurements); }
      for (const x of s.bodyScans ?? []) at(x.date).scans.push(x);
      return [...days.values()].sort((a, b) => b.date.localeCompare(a.date));
    }),
    listBodyScans: () => run(() => authed().bodyScans ?? []),
    createBodyScan: (body) => run((): BodyScan => {
      const s = authed();
      const scan: BodyScan = {
        id: uuid(rand), date: localIsoDate(now()), createdAt: iso(now()), photos: [], proposals: 0, status: 'complete', weightKg: s.profile.interview?.weightKg ?? 75,
        bodyFat: { low: 18, high: 24, source: 'photo', disagree: false }, tape: body.tape ?? {}, estimated: { waistCm: 86, chestCm: 101 },
        fatAreas: ['abdomen'], strong: ['back'], lagging: ['shoulders'], posture: [], confidence: 'moderate', notes: ['Exemplo: sem servidor não há análise real.'],
      };
      s.bodyScans = [scan, ...(s.bodyScans ?? [])];
      return scan;
    }, true),
    deleteBodyScan: (id) => run(() => { const s = authed(); s.bodyScans = (s.bodyScans ?? []).filter((x) => x.id !== id); }, true),

    export: () => run(() => {
      const s = authed();
      return {
        exportedAt: iso(now()), me: s.me, profile: s.profile, plans: s.plans, workouts: s.workouts, progress: s.progress,
        checkIns: s.checkIns, meals: s.meals, activities: s.activities ?? [], bodyScans: s.bodyScans ?? [], menuChanges: [], coachMessages: s.messages, coachNotes: s.notes, proposals: s.proposals,
        consents: s.consents.map((c) => ({ purpose: c.purpose, decision: c.decision, documentVersion: c.documentVersion ?? '1.0', decidedAt: c.decidedAt ?? s.me.createdAt })),
        profileVersions: s.profile.interview ? [s.profile] : [],
      };
    }),

    deleteAccount: () => run(() => { authed(); state = null; }, true),

    updateMe: (body) => run(() => {
      const s = authed();
      if (body.displayName !== undefined) {
        const n = body.displayName.trim();
        if (!n) fail(400, 'Bad Request', 'Nome vazio');
        s.me.displayName = n.slice(0, 80);
      }
      if (body.timezone !== undefined) {
        try { new Intl.DateTimeFormat('pt-BR', { timeZone: body.timezone }); } catch { fail(400, 'Bad Request', 'Fuso horário inválido'); }
        s.me.timezone = body.timezone;
      }
      return s.me;
    }, true),
  };
  return api;
}
