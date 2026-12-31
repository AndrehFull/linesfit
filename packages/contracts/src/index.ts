import { z } from 'zod';

/* ------------------------------------------------------------------ */
/* Primitivos                                                          */
/* ------------------------------------------------------------------ */

export const isoDateTime = z.iso.datetime({ offset: true });
export const isoDate = z.iso.date(); // YYYY-MM-DD
export const uuidSchema = z.uuid();

export const healthResponseSchema = z.object({
  status: z.literal('ok'),
  service: z.literal('linesfit-api'),
  timestamp: z.iso.datetime(),
  /** falso quando a instalação não aceita novas contas */
  registrationOpen: z.boolean().optional(),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const apiErrorSchema = z.object({
  statusCode: z.number().int(),
  error: z.string(),
  message: z.string(),
  details: z.unknown().optional(),
});
export type ApiError = z.infer<typeof apiErrorSchema>;

/* ------------------------------------------------------------------ */
/* Enums de domínio                                                    */
/* ------------------------------------------------------------------ */

export const goalSchema = z.enum(['hypertrophy', 'fat_loss', 'recomposition', 'strength', 'health']);
export type Goal = z.infer<typeof goalSchema>;

export const experienceSchema = z.enum(['beginner', 'intermediate', 'advanced']);
export type Experience = z.infer<typeof experienceSchema>;

export const equipmentSchema = z.enum(['full_gym', 'home_dumbbells', 'bodyweight']);
export type Equipment = z.infer<typeof equipmentSchema>;

export const sexSchema = z.enum(['male', 'female']);
export type Sex = z.infer<typeof sexSchema>;

export const activityLevelSchema = z.enum(['sedentary', 'light', 'moderate', 'high', 'very_high']);
export type ActivityLevel = z.infer<typeof activityLevelSchema>;

export const muscleGroupSchema = z.enum([
  'chest', 'back', 'shoulders', 'biceps', 'triceps', 'forearms',
  'core', 'glutes', 'quads', 'hamstrings', 'calves',
]);
export type MuscleGroup = z.infer<typeof muscleGroupSchema>;
export const MUSCLE_GROUPS = muscleGroupSchema.options;

export const confidenceSchema = z.enum(['low', 'moderate', 'high']);
export type Confidence = z.infer<typeof confidenceSchema>;

export const safetySeveritySchema = z.enum(['info', 'warning', 'blocking', 'urgent']);
export type SafetySeverity = z.infer<typeof safetySeveritySchema>;

/* ------------------------------------------------------------------ */
/* Auth                                                                */
/* ------------------------------------------------------------------ */

export const registerRequestSchema = z.object({
  email: z.email().max(254),
  password: z.string().min(8).max(200),
  displayName: z.string().trim().min(1).max(80),
  acceptedTerms: z.literal(true),
});
export type RegisterRequest = z.infer<typeof registerRequestSchema>;

export const loginRequestSchema = z.object({
  email: z.email().max(254),
  password: z.string().min(1).max(200),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const meSchema = z.object({
  id: uuidSchema,
  email: z.email(),
  displayName: z.string().nullable(),
  timezone: z.string(),
  onboardingCompleted: z.boolean(),
  createdAt: isoDateTime,
});
export type Me = z.infer<typeof meSchema>;

/* ------------------------------------------------------------------ */
/* Perfil / entrevista                                                  */
/* ------------------------------------------------------------------ */

export const measurementsSchema = z.object({
  waistCm: z.number().min(40).max(200).optional(),
  hipCm: z.number().min(50).max(200).optional(),
  chestCm: z.number().min(50).max(200).optional(),
  armCm: z.number().min(15).max(70).optional(),
  thighCm: z.number().min(30).max(100).optional(),
  calfCm: z.number().min(20).max(70).optional(),
  neckCm: z.number().min(25).max(60).optional(),
  shouldersCm: z.number().min(70).max(180).optional(),
});
export type Measurements = z.infer<typeof measurementsSchema>;

export const interviewSchema = z.object({
  goal: goalSchema,
  experience: experienceSchema,
  daysPerWeek: z.number().int().min(2).max(6),
  sessionMinutes: z.number().int().min(25).max(150),
  equipment: equipmentSchema,
  preferredExercises: z.array(z.string().max(80)).max(30).default([]),
  avoidedExercises: z.array(z.string().max(80)).max(30).default([]),
  injuries: z.string().max(1000).default(''),
  hasMedicalClearance: z.boolean().default(true),
  sex: sexSchema,
  birthYear: z.number().int().min(1920).max(2015),
  heightCm: z.number().min(120).max(230),
  weightKg: z.number().min(30).max(300),
  activityLevel: activityLevelSchema,
  dietaryRestrictions: z.string().max(500).default(''),
  mealsPerDay: z.number().int().min(1).max(8).default(4),
  measurements: measurementsSchema.default({}),
});
export type Interview = z.infer<typeof interviewSchema>;
export type InterviewInput = z.input<typeof interviewSchema>;

export const profileSchema = z.object({
  interview: interviewSchema.nullable(),
  version: z.number().int().nullable(),
  updatedAt: isoDateTime.nullable(),
});
export type Profile = z.infer<typeof profileSchema>;

export const consentPurposeSchema = z.enum(['terms', 'privacy', 'ai_analysis', 'photo_storage']);
export type ConsentPurpose = z.infer<typeof consentPurposeSchema>;

export const consentRequestSchema = z.object({
  purpose: consentPurposeSchema,
  decision: z.enum(['granted', 'denied', 'revoked']),
  documentVersion: z.string().max(20).default('1.0'),
});
export type ConsentRequest = z.infer<typeof consentRequestSchema>;

export const consentSchema = z.object({
  purpose: consentPurposeSchema,
  decision: z.enum(['granted', 'denied', 'revoked']),
  documentVersion: z.string(),
  decidedAt: isoDateTime,
});
export type Consent = z.infer<typeof consentSchema>;

/** Estado atual (última decisão) por finalidade; finalidades nunca decididas ficam de fora. */
export const consentStateSchema = z.array(consentSchema);
export type ConsentState = z.infer<typeof consentStateSchema>;

export const updateMeRequestSchema = z.object({
  displayName: z.string().trim().min(1).max(80).optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
}).refine((v) => v.displayName !== undefined || v.timezone !== undefined, { message: 'Informe ao menos um campo.' });
export type UpdateMeRequest = z.infer<typeof updateMeRequestSchema>;

/* ------------------------------------------------------------------ */
/* Treino                                                              */
/* ------------------------------------------------------------------ */

export const exerciseSchema = z.object({
  id: z.string(),
  name: z.string(),
  primary: muscleGroupSchema,
  secondary: z.array(muscleGroupSchema),
  equipment: z.array(equipmentSchema),
  kind: z.enum(['compound', 'isolation']),
  /** incremento de carga sugerido em kg */
  loadStepKg: z.number(),
  /** regiões articulares estressadas, para regra de dor */
  stresses: z.array(z.enum(['shoulder', 'elbow', 'wrist', 'lower_back', 'knee', 'hip', 'ankle', 'neck'])),
  cues: z.array(z.string()),
});
export type Exercise = z.infer<typeof exerciseSchema>;

export const planExerciseSchema = z.object({
  exerciseId: z.string(),
  name: z.string(),
  sets: z.number().int().min(1).max(10),
  repMin: z.number().int().min(1).max(50),
  repMax: z.number().int().min(1).max(50),
  restSeconds: z.number().int().min(15).max(600),
  notes: z.string().optional(),
});
export type PlanExercise = z.infer<typeof planExerciseSchema>;

export const planDaySchema = z.object({
  key: z.string().max(4), // 'A', 'B', ...
  name: z.string(),
  focus: z.array(muscleGroupSchema),
  exercises: z.array(planExerciseSchema).min(1),
});
export type PlanDay = z.infer<typeof planDaySchema>;

export const trainingPlanContentSchema = z.object({
  name: z.string(),
  split: z.string(),
  weeks: z.number().int().min(1).max(16),
  days: z.array(planDaySchema).min(1).max(7),
  deload: z.boolean().default(false),
});
export type TrainingPlanContent = z.infer<typeof trainingPlanContentSchema>;

export const trainingPlanSchema = z.object({
  id: uuidSchema,
  version: z.number().int(),
  status: z.enum(['draft', 'active', 'archived']),
  rationale: z.string(),
  content: trainingPlanContentSchema,
  createdAt: isoDateTime,
});
export type TrainingPlan = z.infer<typeof trainingPlanSchema>;

export const loadSuggestionSchema = z.object({
  exerciseId: z.string(),
  loadKg: z.number().nullable(),
  repTarget: z.number().int(),
  reason: z.string(),
  lastPerformance: z.string().nullable(),
});
export type LoadSuggestion = z.infer<typeof loadSuggestionSchema>;

export const workoutSetSchema = z.object({
  id: uuidSchema,
  exerciseId: z.string(),
  exerciseName: z.string(),
  position: z.number().int(),
  setNumber: z.number().int(),
  loadKg: z.number().nullable(),
  repetitions: z.number().int().nullable(),
  rpe: z.number().min(1).max(10).nullable(),
  completedAt: isoDateTime.nullable(),
});
export type WorkoutSet = z.infer<typeof workoutSetSchema>;

export const workoutSchema = z.object({
  id: uuidSchema,
  planId: uuidSchema.nullable(),
  dayKey: z.string().nullable(),
  name: z.string(),
  status: z.enum(['in_progress', 'completed']),
  startedAt: isoDateTime,
  completedAt: isoDateTime.nullable(),
  perceivedEffort: z.number().min(1).max(10).nullable(),
  notes: z.string().nullable(),
  sets: z.array(workoutSetSchema),
  plannedExercises: z.array(planExerciseSchema),
  suggestions: z.array(loadSuggestionSchema),
});
export type Workout = z.infer<typeof workoutSchema>;

export const startWorkoutRequestSchema = z.object({
  dayKey: z.string().max(4),
  /** treinar em casa hoje: troca os exercícios só neste treino, sem mudar o plano */
  at: z.enum(['home_dumbbells', 'bodyweight']).optional(),
});
export type StartWorkoutRequest = z.infer<typeof startWorkoutRequestSchema>;

export const logSetRequestSchema = z.object({
  exerciseId: z.string().min(1).max(80),
  setNumber: z.number().int().min(1).max(20),
  loadKg: z.number().min(0).max(1000).nullable(),
  repetitions: z.number().int().min(0).max(100),
  rpe: z.number().min(1).max(10).nullable().default(null),
});
export type LogSetRequest = z.infer<typeof logSetRequestSchema>;

export const completeWorkoutRequestSchema = z.object({
  perceivedEffort: z.number().min(1).max(10),
  notes: z.string().max(1000).default(''),
});
export type CompleteWorkoutRequest = z.infer<typeof completeWorkoutRequestSchema>;

export const workoutSummarySchema = z.object({
  id: uuidSchema,
  name: z.string(),
  dayKey: z.string().nullable(),
  status: z.enum(['in_progress', 'completed']),
  startedAt: isoDateTime,
  completedAt: isoDateTime.nullable(),
  totalSets: z.number().int(),
  volumeKg: z.number(),
});
export type WorkoutSummary = z.infer<typeof workoutSummarySchema>;

/* ------------------------------------------------------------------ */
/* Progresso corporal                                                  */
/* ------------------------------------------------------------------ */

export const progressEntryRequestSchema = z.object({
  recordedAt: isoDateTime.optional(),
  weightKg: z.number().min(30).max(300).optional(),
  measurements: measurementsSchema.default({}),
  notes: z.string().max(500).default(''),
});
export type ProgressEntryRequest = z.infer<typeof progressEntryRequestSchema>;

export const progressEntrySchema = z.object({
  id: uuidSchema,
  recordedAt: isoDateTime,
  weightKg: z.number().nullable(),
  measurements: measurementsSchema,
  notes: z.string().nullable(),
});
export type ProgressEntry = z.infer<typeof progressEntrySchema>;

/* ------------------------------------------------------------------ */
/* Check-in diário                                                     */
/* ------------------------------------------------------------------ */

export const painLocationSchema = z.enum(['shoulder', 'elbow', 'wrist', 'lower_back', 'knee', 'hip', 'ankle', 'neck', 'other']);
export type PainLocation = z.infer<typeof painLocationSchema>;

export const checkInRequestSchema = z.object({
  sleepQuality: z.number().int().min(1).max(5),
  sleepHours: z.number().min(0).max(16).optional(),
  energy: z.number().int().min(1).max(5),
  soreness: z.number().int().min(1).max(5),
  stress: z.number().int().min(1).max(5).default(3),
  painLocations: z.array(painLocationSchema).default([]),
  notes: z.string().max(1000).default(''),
});
export type CheckInRequest = z.infer<typeof checkInRequestSchema>;

export const checkInSchema = checkInRequestSchema.extend({
  id: uuidSchema,
  date: isoDate,
  createdAt: isoDateTime,
});
export type CheckIn = z.infer<typeof checkInSchema>;

/* ------------------------------------------------------------------ */
/* Nutrição                                                            */
/* ------------------------------------------------------------------ */

export const activityKindSchema = z.enum(['run', 'treadmill', 'walk', 'bike', 'elliptical', 'swim', 'sport', 'other']);
export type ActivityKind = z.infer<typeof activityKindSchema>;
export const activityIntensitySchema = z.enum(['light', 'moderate', 'hard']);
export type ActivityIntensity = z.infer<typeof activityIntensitySchema>;

const activityFields = {
  kind: activityKindSchema,
  minutes: z.number().int().min(1).max(600),
  distanceKm: z.number().min(0.1).max(300).nullable().optional(),
  intensity: activityIntensitySchema,
};

/** Corrida, esteira, bike… tudo que não é o treino de força. */
export const createActivityRequestSchema = z.object({
  /** dia local; padrão = hoje */
  date: isoDate.optional(),
  ...activityFields,
}).refine((a) => !a.distanceKm || a.distanceKm / (a.minutes / 60) <= (a.kind === 'bike' || a.kind === 'other' ? 70 : 25), {
  message: 'Confira a distância e o tempo: a velocidade ficou alta demais.', path: ['distanceKm'],
});
export type CreateActivityRequest = z.infer<typeof createActivityRequestSchema>;

export const activitySchema = z.object({
  id: uuidSchema, date: isoDate, ...activityFields, distanceKm: z.number().nullable(),
  /** gasto estimado além do repouso */
  energyKcal: z.number().int(),
  createdAt: isoDateTime,
});
export type Activity = z.infer<typeof activitySchema>;

export const cardioSuggestionSchema = z.object({
  kind: activityKindSchema, when: z.enum(['before', 'after']), minutes: z.number().int(), intensity: activityIntensitySchema, reason: z.string(),
});
export type CardioSuggestion = z.infer<typeof cardioSuggestionSchema>;

export const nutritionTargetsSchema = z.object({
  energyKcal: z.number().int(),
  proteinGrams: z.number().int(),
  carbohydrateGrams: z.number().int(),
  fatGrams: z.number().int(),
  tdeeKcal: z.number().int(),
  method: z.enum(['formula', 'adaptive']),
  explanation: z.string(),
});
export type NutritionTargets = z.infer<typeof nutritionTargetsSchema>;

export const foodSchema = z.object({
  id: z.string(),
  name: z.string(),
  aliases: z.array(z.string()),
  /** valores por 100 g */
  per100g: z.object({ energyKcal: z.number(), proteinGrams: z.number(), carbohydrateGrams: z.number(), fatGrams: z.number() }),
  /** porção caseira padrão */
  household: z.object({ label: z.string(), grams: z.number() }),
});
export type Food = z.infer<typeof foodSchema>;

export const mealItemInputSchema = z.object({
  name: z.string().min(1).max(120),
  foodId: z.string().max(80).optional(),
  grams: z.number().min(0).max(3000).optional(),
  portionDescription: z.string().max(120).default(''),
  energyKcal: z.number().min(0).max(5000),
  proteinGrams: z.number().min(0).max(500),
  carbohydrateGrams: z.number().min(0).max(800),
  fatGrams: z.number().min(0).max(400),
  confidence: confidenceSchema.default('high'),
});
export type MealItemInput = z.infer<typeof mealItemInputSchema>;

export const mealTypeSchema = z.enum(['breakfast', 'lunch', 'snack', 'dinner', 'supper', 'other']);
export type MealType = z.infer<typeof mealTypeSchema>;

export const createMealRequestSchema = z.object({
  eatenAt: isoDateTime.optional(),
  mealType: mealTypeSchema,
  source: z.enum(['manual', 'photo']).default('manual'),
  items: z.array(mealItemInputSchema).min(1).max(40),
});
export type CreateMealRequest = z.infer<typeof createMealRequestSchema>;

export const mealSchema = z.object({
  id: uuidSchema,
  eatenAt: isoDateTime,
  mealType: mealTypeSchema,
  source: z.enum(['manual', 'photo']),
  energyKcal: z.number(),
  proteinGrams: z.number(),
  carbohydrateGrams: z.number(),
  fatGrams: z.number(),
  items: z.array(mealItemInputSchema.extend({ id: uuidSchema })),
});
export type Meal = z.infer<typeof mealSchema>;

export const analyzeMealRequestSchema = z.object({
  imageBase64: z.string().min(100).max(8_000_000),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  hint: z.string().max(300).default(''),
});
export type AnalyzeMealRequest = z.infer<typeof analyzeMealRequestSchema>;

export const mealAnalysisSchema = z.object({
  status: z.enum(['complete', 'unavailable', 'low_quality']),
  confidence: confidenceSchema,
  items: z.array(mealItemInputSchema),
  limitations: z.array(z.string()),
  message: z.string(),
});
export type MealAnalysis = z.infer<typeof mealAnalysisSchema>;

/** Registro por texto livre: "2 ovos, 1 pão francês e café". */
export const describeMealRequestSchema = z.object({ text: z.string().trim().min(2).max(500) });
export type DescribeMealRequest = z.infer<typeof describeMealRequestSchema>;

export const mealOptionSchema = z.object({
  id: z.string(),
  title: z.string(),
  items: z.array(mealItemInputSchema).min(1),
  energyKcal: z.number(),
  proteinGrams: z.number(),
  carbohydrateGrams: z.number(),
  fatGrams: z.number(),
});
export type MealOption = z.infer<typeof mealOptionSchema>;

export const menuSlotSchema = z.object({
  key: z.string(),
  mealType: mealTypeSchema,
  /** `done` quando já há registro suficiente dessa refeição no dia */
  status: z.enum(['open', 'done']),
  /** a primeira é a sugestão do dia; as outras são trocas equivalentes */
  options: z.array(mealOptionSchema),
  /** a primeira opção foi combinada com o coach (só nesse dia ou sempre) */
  custom: z.object({ id: uuidSchema, scope: z.enum(['day', 'always']) }).nullish(),
});
export type MenuSlot = z.infer<typeof menuSlotSchema>;

/** Refeição do cardápio combinada com o coach. `fixed`: quantidade escolhida pelo usuário; as outras o app ajusta à meta. */
export const menuChangeSchema = z.object({
  mealType: mealTypeSchema.exclude(['other']),
  /** null = todos os dias */
  date: isoDate.nullable(),
  title: z.string().trim().min(2).max(80),
  items: z.array(mealItemInputSchema.extend({ fixed: z.boolean() })).min(1).max(10),
});
export type MenuChange = z.infer<typeof menuChangeSchema>;
/** mealType null = o cardápio todo; date null = todas as trocas dessa refeição */
export const menuResetSchema = z.object({ mealType: mealTypeSchema.exclude(['other']).nullable(), date: isoDate.nullable() });
export type MenuReset = z.infer<typeof menuResetSchema>;

export const nutritionMenuSchema = z.object({
  date: isoDate,
  slots: z.array(menuSlotSchema),
  /** refeições que o usuário costuma repetir */
  frequent: z.array(mealOptionSchema.extend({ mealType: mealTypeSchema, times: z.number().int() })),
  notes: z.array(z.string()),
});
export type NutritionMenu = z.infer<typeof nutritionMenuSchema>;

/* Medidas caseiras: "4 colheres de sopa" = 100 g → 1 colher de sopa = 25 g */

export interface PortionUnit { one: string; many: string; grams: number; step: number }

const HALF = '½';

function inflect(unit: string, fn: (word: string) => string): string {
  const cut = unit.search(/ (?:de|com|em) | \(/);
  const head = cut < 0 ? unit : unit.slice(0, cut);
  return head.split(' ').map(fn).join(' ') + (cut < 0 ? '' : unit.slice(cut));
}
const singular = (w: string) => (w === 'colheres' ? 'colher' : w.endsWith('ções') ? `${w.slice(0, -4)}ção` : w.length > 2 && w.endsWith('s') ? w.slice(0, -1) : w);
const plural = (w: string) => (w === 'colher' ? 'colheres' : w.endsWith('ção') ? `${w.slice(0, -3)}ções` : w.endsWith('s') ? w : `${w}s`);

/** Lê uma medida caseira; null quando o texto não traz uma (ex.: "120 g"). */
export function portionUnit(label: string, grams: number): PortionUnit | null {
  const m = /^(\d+\/\d+|\d*½|\d+(?:[.,]\d+)?)\s*(\D.*)$/.exec(label.trim());
  if (!m || !(grams > 0)) return null;
  const raw = m[1]!;
  const unit = m[2]!.trim().toLowerCase();
  if (/^(g|gr|gramas?|kg|quilos?|ml|l|litros?|kcal)\b/.test(unit)) return null;
  const [a, b] = raw.split('/');
  const count = raw.includes(HALF) ? Number(raw.replace(HALF, '') || 0) + 0.5 : b ? Number(a) / Number(b) : Number(raw.replace(',', '.'));
  if (!(count > 0)) return null;
  const one = count >= 2 ? inflect(unit, singular) : unit;
  const each = grams / count;
  return { one, many: inflect(one, plural), grams: each, step: each <= 30 || one.startsWith('ovo') ? 1 : 0.5 };
}

/** Quantidade na medida caseira, arredondada para meia unidade. */
export const portionCount = (unit: PortionUnit, grams: number): number => Math.max(0.5, Math.round((grams / unit.grams) * 2) / 2);

export function formatPortion(unit: PortionUnit, grams: number): string {
  const n = portionCount(unit, grams);
  const whole = Math.floor(n);
  const number = n === whole ? String(n) : `${whole || ''}${HALF}`;
  return `${number} ${n < 2 ? unit.one : unit.many}`;
}

/** Item de refeição a partir da tabela, com a porção em medida caseira. */
export function mealItemFromFood(food: Food, grams: number, confidence: Confidence = 'high'): MealItemInput {
  const k = grams / 100;
  const r1 = (n: number) => Math.round(n * 10) / 10;
  const unit = portionUnit(food.household.label, food.household.grams);
  return {
    name: food.name, foodId: food.id, grams: Math.round(grams), confidence,
    portionDescription: unit && grams > 0 ? formatPortion(unit, grams) : `${Math.round(grams)} g`,
    energyKcal: Math.round(food.per100g.energyKcal * k), proteinGrams: r1(food.per100g.proteinGrams * k),
    carbohydrateGrams: r1(food.per100g.carbohydrateGrams * k), fatGrams: r1(food.per100g.fatGrams * k),
  };
}

/** Plano alimentar: cardápio sugerido de hoje e dos próximos dias. */
export const nutritionWeekSchema = z.object({
  targets: nutritionTargetsSchema.nullable(),
  days: z.array(z.object({ date: isoDate, slots: z.array(menuSlotSchema) })),
  notes: z.array(z.string()),
});
export type NutritionWeek = z.infer<typeof nutritionWeekSchema>;

export const nutritionDaySchema = z.object({
  date: isoDate,
  /** já com activityBonusKcal somado */
  targets: nutritionTargetsSchema.nullable(),
  activityBonusKcal: z.number().int().default(0),
  totals: z.object({ energyKcal: z.number(), proteinGrams: z.number(), carbohydrateGrams: z.number(), fatGrams: z.number() }),
  meals: z.array(mealSchema),
});
export type NutritionDay = z.infer<typeof nutritionDaySchema>;

/* ------------------------------------------------------------------ */
/* Insights / status / holograma                                       */
/* ------------------------------------------------------------------ */

export const statusLevelSchema = z.enum(['on_track', 'attention', 'off_track', 'insufficient_data']);
export type StatusLevel = z.infer<typeof statusLevelSchema>;

export const statusAreaSchema = z.enum(['training', 'nutrition', 'recovery', 'body']);
export type StatusArea = z.infer<typeof statusAreaSchema>;

export const statusSignalSchema = z.object({
  area: statusAreaSchema,
  level: statusLevelSchema,
  headline: z.string(),
  detail: z.string(),
  /** valor numérico principal opcional para exibir (ex.: 86 = 86% aderência) */
  value: z.number().nullable().default(null),
  unit: z.string().nullable().default(null),
});
export type StatusSignal = z.infer<typeof statusSignalSchema>;

export const alertKindSchema = z.enum(['stagnation', 'high_effort', 'recurring_pain', 'block_finished', 'low_adherence', 'weight_off_target', 'missed_workouts']);
export type AlertKind = z.infer<typeof alertKindSchema>;

export const alertSchema = z.object({
  kind: alertKindSchema,
  severity: z.enum(['info', 'warning']),
  message: z.string(),
  evidence: z.array(z.string()),
  exerciseId: z.string().optional(),
  dedupeKey: z.string(),
});
export type Alert = z.infer<typeof alertSchema>;

export const muscleStateSchema = z.object({
  muscle: muscleGroupSchema,
  state: z.enum(['trained', 'recovering', 'focus', 'idle']),
  weeklySets: z.number(),
  targetSets: z.number(),
  lastTrainedAt: isoDateTime.nullable(),
});
export type MuscleState = z.infer<typeof muscleStateSchema>;

export const metricPointSchema = z.object({ date: isoDate, value: z.number() });
export type MetricPoint = z.infer<typeof metricPointSchema>;

export const metricLineSchema = z.object({
  id: z.enum(['strength', 'weight', 'nutrition', 'recovery']),
  label: z.string(),
  unit: z.string(),
  trend: z.enum(['up', 'down', 'flat', 'unknown']),
  /** se a tendência é boa para o objetivo do usuário */
  favorable: z.boolean().nullable(),
  points: z.array(metricPointSchema),
});
export type MetricLine = z.infer<typeof metricLineSchema>;

const MEASURE_RATIOS: Record<Sex, Record<keyof Measurements, number>> = {
  male: { chestCm: 0.55, waistCm: 0.45, hipCm: 0.535, armCm: 0.185, thighCm: 0.31, calfCm: 0.21, neckCm: 0.215, shouldersCm: 0.655 },
  female: { chestCm: 0.525, waistCm: 0.41, hipCm: 0.575, armCm: 0.165, thighCm: 0.33, calfCm: 0.205, neckCm: 0.19, shouldersCm: 0.6 },
};
export const MEASURE_KEYS = Object.keys(MEASURE_RATIOS.male) as Array<keyof Measurements>;

/** Medida típica para a altura, o peso (IMC) e o sexo: só serve quando não há nada melhor. */
export function estimateMeasurement(key: keyof Measurements, heightCm: number, weightKg: number, sex: Sex): number {
  const bmi = Math.min(45, Math.max(15, weightKg / (heightCm / 100) ** 2));
  return MEASURE_RATIOS[sex][key] * heightCm * Math.sqrt(bmi / 22);
}

export const photoViewSchema = z.enum(['front', 'side', 'back']);
export type PhotoView = z.infer<typeof photoViewSchema>;
export const fatAreaSchema = z.enum(['abdomen', 'flanks', 'lower_back', 'chest', 'arms', 'hips', 'thighs']);
export type FatArea = z.infer<typeof fatAreaSchema>;

export const createBodyScanRequestSchema = z.object({
  /** JPEG com o rosto já coberto no aparelho */
  photos: z.array(z.object({ view: photoViewSchema, imageBase64: z.string().min(100).max(2_600_000) })).min(1).max(3)
    .refine((p) => new Set(p.map((x) => x.view)).size === p.length, 'Envie uma foto de cada ângulo.')
    .refine((p) => p.some((x) => x.view === 'front'), 'A foto de frente é obrigatória.'),
  /** só o que foi medido com fita agora */
  tape: measurementsSchema.default({}),
});
export type CreateBodyScanRequest = z.input<typeof createBodyScanRequestSchema>;

export const bodyFatSchema = z.object({
  low: z.number(), high: z.number(), source: z.enum(['tape_photo', 'photo', 'tape']),
  /** fita e foto apontaram números bem diferentes */
  disagree: z.boolean(),
});

export const bodyScanResultSchema = z.object({
  /** photos_only: guardou as fotos, mas não houve análise */
  status: z.enum(['complete', 'photos_only']),
  weightKg: z.number(),
  bodyFat: bodyFatSchema.nullable(),
  tape: measurementsSchema,
  /** medidas calculadas pela foto; nunca entram na evolução das medidas de fita */
  estimated: measurementsSchema,
  fatAreas: z.array(fatAreaSchema),
  strong: z.array(muscleGroupSchema),
  lagging: z.array(muscleGroupSchema),
  posture: z.array(z.string()),
  confidence: confidenceSchema,
  notes: z.array(z.string()),
});
export type BodyScanResult = z.infer<typeof bodyScanResultSchema>;

export const bodyScanSchema = bodyScanResultSchema.extend({
  id: uuidSchema, date: isoDate, createdAt: isoDateTime,
  photos: z.array(z.object({ id: uuidSchema, view: photoViewSchema })),
  /** propostas criadas para os músculos que precisam de atenção */
  proposals: z.number().int().default(0),
});
export type BodyScan = z.infer<typeof bodyScanSchema>;

export const bodySnapshotSchema = z.object({
  date: isoDate,
  heightCm: z.number(),
  weightKg: z.number(),
  measurements: measurementsSchema,
  /** quais medidas vieram da foto, e não da fita */
  estimatedKeys: z.array(z.string()).default([]),
  bodyFatPct: z.number().nullable().default(null),
});
export type BodySnapshot = z.infer<typeof bodySnapshotSchema>;

export const timelineEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('start') }),
  z.object({ type: z.literal('plan'), name: z.string(), first: z.boolean() }),
  z.object({ type: z.literal('record'), exercise: z.string(), loadKg: z.number(), repetitions: z.number().int(), previousKg: z.number() }),
]);
export type TimelineEvent = z.infer<typeof timelineEventSchema>;

export const timelineDaySchema = z.object({
  date: isoDate,
  /** só o que foi registrado neste dia */
  weightKg: z.number().nullable(),
  tape: measurementsSchema,
  scans: z.array(bodyScanSchema),
  events: z.array(timelineEventSchema),
  /** forma do corpo conhecida neste dia, para o holograma */
  snapshot: bodySnapshotSchema,
});
export type TimelineDay = z.infer<typeof timelineDaySchema>;

export const bodyInsightsSchema = z.object({
  sex: sexSchema,
  first: bodySnapshotSchema.nullable(),
  current: bodySnapshotSchema.nullable(),
  muscles: z.array(muscleStateSchema),
  lines: z.array(metricLineSchema),
});
export type BodyInsights = z.infer<typeof bodyInsightsSchema>;

/* ------------------------------------------------------------------ */
/* Coach                                                               */
/* ------------------------------------------------------------------ */

export const coachTriggerSchema = z.enum(['user_message', 'check_in', 'post_workout', 'meal_logged', 'daily_briefing', 'weekly_review', 'alert']);
export type CoachTrigger = z.infer<typeof coachTriggerSchema>;

export const proposalKindSchema = z.enum(['swap_exercise', 'adjust_volume', 'deload', 'new_block', 'reduce_days', 'nutrition_target', 'other']);
export type ProposalKind = z.infer<typeof proposalKindSchema>;

/** Payloads aplicáveis automaticamente ao aceitar */
/** os que o coach monta direto em create_proposal; os demais vêm de ferramentas próprias */
export const basicProposalPayloadSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('swap_exercise'), dayKey: z.string(), fromExerciseId: z.string(), toExerciseId: z.string() }),
  z.object({ type: z.literal('add_exercise'), dayKey: z.string(), exerciseId: z.string(), sets: z.number().int().min(1).max(6) }),
  z.object({ type: z.literal('adjust_volume'), dayKey: z.string(), exerciseId: z.string(), sets: z.number().int().min(1).max(10) }),
  z.object({ type: z.literal('deload') }),
  z.object({ type: z.literal('new_block') }),
  z.object({ type: z.literal('reduce_days'), daysPerWeek: z.number().int().min(2).max(6) }),
  z.object({ type: z.literal('nutrition_target'), energyKcal: z.number().int().min(1000).max(6000), proteinGrams: z.number().int().min(40).max(400) }),
  z.object({ type: z.literal('log_activity'), date: isoDate, ...activityFields }),
  /** treino avulso só para hoje; dayKey = dia do plano que ele substitui (null = extra) */
  z.object({
    type: z.literal('today_workout'), name: z.string().trim().min(3).max(60), dayKey: z.string().max(4).nullable().default(null),
    exercises: z.array(z.object({ exerciseId: z.string(), sets: z.number().int().min(1).max(6) })).min(1).max(12),
  }),
  z.object({ type: z.literal('none') }),
]);
export const proposalPayloadSchema = z.discriminatedUnion('type', [
  ...basicProposalPayloadSchema.options,
  z.object({
    type: z.literal('menu_change'), mealsPerDay: z.number().int().min(2).max(6).nullable(), resets: z.array(menuResetSchema).max(8),
    /** before = o que estava no cardápio; os totais são os do dia em que a proposta foi feita */
    changes: z.array(menuChangeSchema.extend({ before: z.string().nullable(), energyKcal: z.number(), proteinGrams: z.number() })).max(8),
  }),
  z.object({ type: z.literal('delete_meal'), mealId: uuidSchema, date: isoDate, mealType: mealTypeSchema, summary: z.string().max(400) }),
  /** apaga o treino em andamento, com as séries */
  z.object({ type: z.literal('cancel_workout'), workoutId: uuidSchema, name: z.string().max(200) }),
  /** treino já feito, contado na conversa */
  z.object({
    type: z.literal('log_workout'), date: isoDate, name: z.string().trim().min(3).max(60), dayKey: z.string().max(4).nullable(),
    perceivedEffort: z.number().min(1).max(10).nullable(),
    exercises: z.array(z.object({
      exerciseId: z.string().max(80),
      sets: z.array(z.object({ loadKg: z.number().min(0).max(1000).nullable(), repetitions: z.number().int().min(1).max(100) })).min(1).max(10),
    })).min(1).max(15),
  }),
]);
export type ProposalPayload = z.infer<typeof proposalPayloadSchema>;

export const coachProposalSchema = z.object({
  id: uuidSchema,
  kind: proposalKindSchema,
  title: z.string(),
  rationale: z.string(),
  evidence: z.array(z.string()),
  payload: proposalPayloadSchema,
  status: z.enum(['pending', 'accepted', 'rejected', 'expired']),
  createdAt: isoDateTime,
  decidedAt: isoDateTime.nullable(),
});
export type CoachProposal = z.infer<typeof coachProposalSchema>;

export const coachMessageSchema = z.object({
  id: uuidSchema,
  role: z.enum(['user', 'coach', 'system']),
  trigger: coachTriggerSchema,
  content: z.string(),
  proposalIds: z.array(uuidSchema),
  safety: safetySeveritySchema.nullable(),
  createdAt: isoDateTime,
  readAt: isoDateTime.nullable(),
});
export type CoachMessage = z.infer<typeof coachMessageSchema>;

/** Fotos de comida no chat: vão para a IA e são descartadas. */
export const coachImageSchema = z.object({ imageBase64: z.string().min(100).max(3_000_000), mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']) });
export type CoachImage = z.infer<typeof coachImageSchema>;
export const sendCoachMessageRequestSchema = z.object({
  text: z.string().trim().max(4000).default(''),
  images: z.array(coachImageSchema).max(3).optional(),
}).refine((b) => b.text.length > 0 || !!b.images?.length, { message: 'Escreva uma mensagem ou envie uma foto.', path: ['text'] });
/** a mensagem com foto é guardada como "[2 fotos] texto" */
export const PHOTO_TAG = /^\[(\d) fotos?\]\s*/;
export const markReadRequestSchema = z.object({ ids: z.array(uuidSchema).max(200).optional() });
export type MarkReadRequest = z.infer<typeof markReadRequestSchema>;
export const markReadResponseSchema = z.object({ updated: z.number().int() });
export type MarkReadResponse = z.infer<typeof markReadResponseSchema>;

export type SendCoachMessageRequest = z.infer<typeof sendCoachMessageRequestSchema>;

export const sendCoachMessageResponseSchema = z.object({
  messages: z.array(coachMessageSchema),
  proposals: z.array(coachProposalSchema),
  mode: z.enum(['llm', 'offline']),
  /** por que a IA configurada não respondeu; null quando respondeu ou não há chave */
  aiIssue: z.enum(['no_credits', 'unavailable']).nullish(),
});
export type SendCoachMessageResponse = z.infer<typeof sendCoachMessageResponseSchema>;

export const coachNoteSchema = z.object({
  id: uuidSchema,
  category: z.enum(['injury', 'preference', 'routine', 'goal', 'nutrition', 'other']),
  content: z.string(),
  createdAt: isoDateTime,
});
export type CoachNote = z.infer<typeof coachNoteSchema>;

export const decideProposalResponseSchema = z.object({
  proposal: coachProposalSchema,
  plan: trainingPlanSchema.nullable(),
  targets: nutritionTargetsSchema.nullable(),
  /** treino criado ao aceitar (today_workout) */
  workoutId: uuidSchema.nullish(),
});
export type DecideProposalResponse = z.infer<typeof decideProposalResponseSchema>;

/* ------------------------------------------------------------------ */
/* Hoje (dashboard)                                                    */
/* ------------------------------------------------------------------ */

export const todaySchema = z.object({
  date: isoDate,
  greeting: z.string(),
  onboardingCompleted: z.boolean(),
  signals: z.array(statusSignalSchema),
  checkIn: checkInSchema.nullable(),
  nextWorkout: z.object({
    planId: uuidSchema,
    day: planDaySchema,
    suggestions: z.array(loadSuggestionSchema),
    inProgressWorkoutId: uuidSchema.nullable(),
    completedToday: z.boolean(),
    adjustedForCheckIn: z.string().nullable(),
    /** cardio curto sugerido para hoje */
    cardio: cardioSuggestionSchema.nullable().default(null),
  }).nullable(),
  nutrition: nutritionDaySchema.shape.totals.extend({ targets: nutritionTargetsSchema.nullable(), activityBonusKcal: z.number().int().default(0) }),
  activities: z.array(activitySchema).default([]),
  latestCoachMessage: coachMessageSchema.nullable(),
  unreadCoachMessages: z.number().int(),
  pendingProposals: z.number().int(),
  streakWeeks: z.number().int(),
});
export type Today = z.infer<typeof todaySchema>;

/* ------------------------------------------------------------------ */
/* Export                                                              */
/* ------------------------------------------------------------------ */

export const exportSchema = z.object({
  exportedAt: isoDateTime,
  me: meSchema,
  profile: profileSchema,
  plans: z.array(trainingPlanSchema),
  workouts: z.array(workoutSchema),
  progress: z.array(progressEntrySchema),
  checkIns: z.array(checkInSchema),
  meals: z.array(mealSchema),
  activities: z.array(activitySchema).default([]),
  menuChanges: z.array(menuChangeSchema).default([]),
  coachMessages: z.array(coachMessageSchema),
  coachNotes: z.array(coachNoteSchema),
  proposals: z.array(coachProposalSchema),
  /** avaliações corporais (as fotos são baixadas pelo app) */
  bodyScans: z.array(bodyScanSchema).default([]),
  /** histórico de decisões de consentimento (todas, em ordem cronológica) */
  consents: z.array(consentSchema).default([]),
  /** todas as versões da entrevista (a atual também está em `profile`) */
  profileVersions: z.array(profileSchema).default([]),
});
export type ExportBundle = z.infer<typeof exportSchema>;

/* ------------------------------------------------------------------ */
/* Mapa de endpoints (referência para client e testes)                 */
/* ------------------------------------------------------------------ */

export const updatePhaseSchema = z.enum(['idle', 'requested', 'pulling', 'restarting', 'done', 'failed', 'rolled_back']);
export type UpdatePhase = z.infer<typeof updatePhaseSchema>;

/** Situação da IA do servidor. O saldo só aparece para o dono da instalação. */
export const aiStatusSchema = z.object({
  provider: z.enum(['kie', 'openrouter']).nullable(),
  state: z.enum(['off', 'ok', 'low', 'empty', 'unknown']),
  credits: z.number().nullable(),
  usd: z.number().nullable(),
});
export type AiStatus = z.infer<typeof aiStatusSchema>;

export const updateStatusSchema = z.object({
  current: z.string(),
  latest: z.string().nullable(),
  available: z.boolean(),
  /** o atualizador está rodando neste servidor */
  canUpdate: z.boolean(),
  notes: z.string(),
  phase: updatePhaseSchema,
});
export type UpdateStatus = z.infer<typeof updateStatusSchema>;

export const API_ROUTES = {
  health: 'GET /v1/health',
  register: 'POST /v1/auth/register',
  login: 'POST /v1/auth/login',
  logout: 'POST /v1/auth/logout',
  me: 'GET /v1/auth/me',
  updateMe: 'PATCH /v1/auth/me',
  getProfile: 'GET /v1/profile',
  putProfile: 'PUT /v1/profile',
  consent: 'POST /v1/consents',
  listConsents: 'GET /v1/consents',
  generatePlan: 'POST /v1/plans/training/generate',
  activePlan: 'GET /v1/plans/training/active',
  listPlans: 'GET /v1/plans/training',
  exercises: 'GET /v1/exercises',
  today: 'GET /v1/today',
  startWorkout: 'POST /v1/workouts',
  listWorkouts: 'GET /v1/workouts',
  getWorkout: 'GET /v1/workouts/:id',
  logSet: 'POST /v1/workouts/:id/sets',
  deleteSet: 'DELETE /v1/workouts/:id/sets/:setId',
  completeWorkout: 'POST /v1/workouts/:id/complete',
  /** só treino em andamento; apaga também as séries */
  cancelWorkout: 'DELETE /v1/workouts/:id',
  addProgress: 'POST /v1/progress',
  listProgress: 'GET /v1/progress',
  createActivity: 'POST /v1/activities',
  listActivities: 'GET /v1/activities',
  deleteActivity: 'DELETE /v1/activities/:id',
  checkIn: 'POST /v1/checkins',
  todayCheckIn: 'GET /v1/checkins/today',
  nutritionTargets: 'GET /v1/nutrition/targets',
  nutritionDay: 'GET /v1/nutrition/day?date=YYYY-MM-DD',
  createMeal: 'POST /v1/meals',
  deleteMeal: 'DELETE /v1/meals/:id',
  analyzeMeal: 'POST /v1/meals/analyze',
  describeMeal: 'POST /v1/meals/describe',
  nutritionMenu: 'GET /v1/nutrition/menu',
  resetMenuChange: 'DELETE /v1/nutrition/menu-changes/:id',
  nutritionWeek: 'GET /v1/nutrition/week',
  foods: 'GET /v1/foods?q=',
  status: 'GET /v1/insights/status',
  body: 'GET /v1/insights/body',
  timeline: 'GET /v1/insights/timeline',
  createBodyScan: 'POST /v1/body/scans',
  listBodyScans: 'GET /v1/body/scans',
  deleteBodyScan: 'DELETE /v1/body/scans/:id',
  coachMessages: 'GET /v1/coach/messages?limit=&before=',
  sendCoach: 'POST /v1/coach/messages',
  markRead: 'POST /v1/coach/messages/read',
  proposals: 'GET /v1/coach/proposals?status=',
  acceptProposal: 'POST /v1/coach/proposals/:id/accept',
  rejectProposal: 'POST /v1/coach/proposals/:id/reject',
  notes: 'GET /v1/coach/notes',
  deleteNote: 'DELETE /v1/coach/notes/:id',
  weeklyReview: 'POST /v1/coach/weekly-review',
  aiStatus: 'GET /v1/system/ai',
  updateStatus: 'GET /v1/system/update',
  applyUpdate: 'POST /v1/system/update',
  export: 'GET /v1/account/export',
  deleteAccount: 'DELETE /v1/account',
} as const;
