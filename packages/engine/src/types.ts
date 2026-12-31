/**
 * Interface pública do engine. CONTRATO entre o time Coach (implementa) e o time API (consome).
 * Não alterar assinaturas sem atualizar os dois lados.
 */
import type { CheckInRequest, Measurements } from '@linesfit/contracts';
import type { MenuDraft, MenuRequest } from './menu.js';
import type {
  Activity, BodyScan, CardioSuggestion, Alert, CheckIn, CoachNote, CoachProposal, CoachTrigger, Exercise, Food, Goal, Interview, LoadSuggestion, Meal,
  MealAnalysis, MealItemInput, MealType, MetricLine, MuscleState, NutritionTargets, PlanExercise, ProgressEntry, ProposalKind,
  ProposalPayload, SafetySeverity, StatusSignal, TrainingPlan, TrainingPlanContent, Workout,
} from '@linesfit/contracts';

/* ---------------------------- Histórico ---------------------------- */

/** Visão mínima do histórico que o engine precisa (API monta a partir do banco). */
export interface HistoryInput {
  now: Date;
  timezone: string; // IANA, ex. America/Sao_Paulo
  interview: Interview;
  activePlan: TrainingPlan | null;
  /** inclui treinos concluídos e em andamento, mais recentes primeiro ou não: o engine ordena */
  workouts: Workout[];
  progress: ProgressEntry[];
  checkIns: CheckIn[];
  meals: Meal[];
  nutritionTargets: NutritionTargets | null;
  activities?: Activity[];
}

/* ---------------------------- Plano -------------------------------- */

export interface GeneratedPlanDraft {
  content: TrainingPlanContent;
  rationale: string;
}

/* ---------------------------- Segurança ---------------------------- */

export interface SafetyScreenResult {
  severity: SafetySeverity | null; // null = nada encontrado
  rules: string[];
  /** resposta fixa a mostrar quando severity é blocking/urgent */
  response: string | null;
}

/* ---------------------------- LLM ---------------------------------- */

export type LlmRole = 'system' | 'user' | 'assistant' | 'tool';

export interface LlmToolCall { id: string; name: string; arguments: string /* JSON */ }

export type LlmContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } }; // data URL

export interface LlmMessage {
  role: LlmRole;
  content: string | LlmContentPart[] | null;
  toolCalls?: LlmToolCall[];
  toolCallId?: string;
  name?: string;
  /** blocos originais do provedor (raciocínio + ferramentas), devolvidos intactos no passo seguinte */
  providerBlocks?: unknown[];
}

export interface LlmToolDefinition {
  name: string;
  description: string;
  /** JSON Schema dos parâmetros */
  parameters: Record<string, unknown>;
}

export interface LlmUsage { inputTokens: number; outputTokens: number; costUsd: number | null }

export interface LlmResponse {
  message: LlmMessage;
  usage: LlmUsage;
  model: string;
  provider: string;
  latencyMs: number;
}

export interface LlmChatOptions {
  tools?: LlmToolDefinition[];
  /** 'none' = ferramentas declaradas, mas o modelo deve responder em texto */
  toolChoice?: 'auto' | 'none';
  temperature?: number;
  maxTokens?: number;
  responseFormat?: 'text' | 'json_object';
  signal?: AbortSignal;
}

export interface LlmClient {
  readonly provider: string; // 'kie' | 'openrouter' | 'mock'
  readonly model: string;
  chat(messages: LlmMessage[], options?: LlmChatOptions): Promise<LlmResponse>;
}

export interface OpenRouterConfig {
  apiKey: string;
  model: string;
  baseUrl?: string; // padrão https://openrouter.ai/api/v1
  appName?: string;
  timeoutMs?: number; // padrão 45000
  fetchImpl?: typeof fetch;
}

export interface KieConfig {
  apiKey: string;
  model: string; // ex.: claude-sonnet-5-6
  baseUrl?: string; // padrão https://api.kie.ai/anthropic
  timeoutMs?: number; // padrão 60000
  fetchImpl?: typeof fetch;
}

/* ---------------------------- Coach -------------------------------- */

export interface MenuDayView { date: string; meals: Array<{ meal: MealType; status: 'open' | 'done'; custom: 'day' | 'always' | null; title: string | null; kcal: number | null; proteinG: number | null; items: string[] }> }
export interface MealHistory {
  daysLogged: number; avgKcal: number | null; avgProteinG: number | null;
  days: Array<{ date: string; kcal: number; proteinG: number; meals: LoggedMeal[] }>;
  topFoods: Array<{ name: string; times: number }>;
}
export interface LoggedMeal { id: string; mealType: MealType; kcal: number; proteinG: number; items: string[] }

export interface CoachContext {
  trigger: CoachTrigger;
  now: Date;
  timezone: string;
  displayName: string | null;
  interview: Interview;
  activePlan: TrainingPlan | null;
  signals: StatusSignal[];
  alerts: Alert[];
  notes: CoachNote[];
  /** propostas recentes (qualquer status), para o coach não repetir nem se contradizer */
  recentProposals?: Array<{ kind: ProposalKind; title: string; rationale: string; status: CoachProposal['status']; createdAt: string }>;
  /** últimas mensagens da conversa (antigas → recentes), para continuidade */
  recentMessages: Array<{ role: 'user' | 'coach'; content: string; createdAt: string }>;
  todayCheckIn: CheckIn | null;
  nutritionToday: { targets: NutritionTargets | null; energyKcal: number; proteinGrams: number };
  /** refeições já registradas hoje, para não repetir e para poder corrigir */
  mealsToday?: LoggedMeal[];
  /** refeições dos 3 dias anteriores */
  mealsRecent?: Array<{ date: string; meals: LoggedMeal[] }>;
  /** fotos enviadas junto com userText (os bytes vão em RunCoachOptions.images) */
  photoCount?: number;
  /** cardio e outras atividades recentes */
  activities?: Activity[];
  cardioToday?: CardioSuggestion | null;
  /** última avaliação corporal por foto */
  bodyScan?: BodyScan | null;
  /** texto do usuário quando trigger = user_message */
  userText?: string;
  /** dados do evento (ex.: treino recém-concluído) */
  event?: { workout?: Workout; meal?: Meal; checkIn?: CheckIn };
}

export interface ProposalDraft {
  kind: ProposalKind;
  title: string;
  rationale: string;
  evidence: string[];
  payload: ProposalPayload;
}

export interface NoteDraft {
  category: CoachNote['category'];
  content: string;
  /** id da nota que esta atualiza (o conteúdo antigo é substituído) */
  replacesId?: string;
}

/** Um período (semana ou mês) calculado dos registros; e1RM = 1RM estimado. */
export interface PeriodSummary {
  period: string; // YYYY-MM ou segunda-feira YYYY-MM-DD
  workouts: number;
  sets: number;
  bestE1rmKg: Record<string, number>;
  avgWeightKg: number | null;
  daysWithMeals: number;
  avgKcal: number | null;
  avgProteinG: number | null;
  avgSleep: number | null;
  avgEnergy: number | null;
  painDays: Record<string, number>;
  cardioMinutes: number;
  cardioKm: number;
}

export interface HistoryHit { date: string; source: 'chat' | 'check_in' | 'workout'; text: string }

/** Ferramentas implementadas pela API (acesso ao banco, sempre escopadas ao usuário). */
export interface CoachToolHandlers {
  getRecentWorkouts(args: { limit: number }): Promise<Workout[]>;
  getExerciseHistory(args: { exerciseId: string; limit: number }): Promise<Array<{ date: string; topSet: string; e1rm: number | null }>>;
  getProgress(args: { days: number }): Promise<ProgressEntry[]>;
  getNutritionDay(args: { date: string }): Promise<{ energyKcal: number; proteinGrams: number; carbohydrateGrams: number; fatGrams: number; targets: NutritionTargets | null; suggestedMenu?: Array<{ meal: string; options: string[] }>; meals?: LoggedMeal[] }>;
  logMeal(args: { mealType: MealType; date: string; time?: string | undefined; items: MealItemInput[]; source: 'manual' | 'photo'; replacesMealId?: string | undefined }): Promise<{ id: string; duplicate: boolean }>;
  /** cardápio de hoje e dos próximos dias, já com as trocas combinadas */
  getMenu(args: { days: number }): Promise<MenuDayView[]>;
  /** calcula a mudança de cardápio pedida, sem gravar */
  draftMenuChange(request: MenuRequest): Promise<MenuDraft>;
  getMealHistory(args: { from: string; to: string; food?: string | undefined }): Promise<MealHistory>;
  /** treino em andamento (no máximo um) */
  findOpenWorkout(): Promise<Workout | null>;
  findMeal(args: { id: string }): Promise<(LoggedMeal & { date: string }) | null>;
  /** uma pesagem por dia: a do mesmo dia é corrigida. `suspicious` = muito diferente da última e não gravada */
  logProgress(args: { date: string; weightKg?: number | undefined; measurements: Measurements; confirmed: boolean }): Promise<{ id: string; updated: boolean } | { suspicious: true; lastKg: number }>;
  /** check-in de hoje; o que não vier fica como já estava. Devolve o que falta quando ainda não há check-in */
  logCheckIn(args: Partial<CheckInRequest>): Promise<{ checkIn: CheckIn } | { missing: string[] }>;
  getCheckIns(args: { days: number }): Promise<CheckIn[]>;
  getPeriodSummary(args: { months: number; endMonthsAgo: number; bucket: 'week' | 'month' }): Promise<PeriodSummary[]>;
  searchHistory(args: { query: string; limit: number }): Promise<HistoryHit[]>;
  getActivePlan(): Promise<TrainingPlan | null>;
  getMetrics(): Promise<{ signals: StatusSignal[]; alerts: Alert[]; muscles: MuscleState[] }>;
  saveMemoryNote(note: NoteDraft): Promise<{ id: string }>;
  createProposal(proposal: ProposalDraft): Promise<{ id: string }>;
  flagSafety(args: { rule: string; severity: SafetySeverity; context: string }): Promise<void>;
}

export interface CoachRunResult {
  mode: 'llm' | 'offline';
  /** mensagens do coach a salvar, em ordem (normalmente 1) */
  messages: string[];
  proposalIds: string[];
  noteIds: string[];
  safety: SafetySeverity | null;
  toolCalls: Array<{ name: string; ok: boolean }>;
  usage: LlmUsage | null;
  model: string | null;
  provider: string | null;
  promptVersion: string;
  latencyMs: number;
  /** respostas descartadas por virem com texto corrompido */
  garbledReplies?: number;
  error?: string; // preenchido quando o LLM falhou e caiu para offline
}

export interface RunCoachOptions {
  context: CoachContext;
  tools: CoachToolHandlers;
  llm: LlmClient | null; // null → modo offline
  maxSteps?: number; // padrão 6
  /** fotos de comida (data URL) enviadas com a mensagem */
  images?: string[];
}

/* -------------------- Assinaturas exportadas por index.ts -------------------- */

export interface EngineApi {
  // catálogo
  EXERCISES: readonly Exercise[];
  findExercise(id: string): Exercise | undefined;
  searchExercises(query: string): Exercise[];
  alternativesFor(exerciseId: string, interview: Interview): Exercise[];

  // plano
  generateTrainingPlan(interview: Interview, options?: { deload?: boolean; previous?: TrainingPlanContent }): GeneratedPlanDraft;
  applyProposalToPlan(plan: TrainingPlanContent, payload: ProposalPayload, interview: Interview): TrainingPlanContent;
  suggestLoads(planExercises: PlanExercise[], workouts: Workout[]): LoadSuggestion[];
  adjustDayForCheckIn(day: TrainingPlanContent['days'][number], checkIn: CheckIn | null): { day: TrainingPlanContent['days'][number]; note: string | null };

  // métricas
  estimateOneRepMax(loadKg: number, reps: number): number;
  computeStatusSignals(input: HistoryInput): StatusSignal[];
  detectAlerts(input: HistoryInput): Alert[];
  computeMuscleStates(input: HistoryInput, focus?: string[]): MuscleState[];
  computeMetricLines(input: HistoryInput): MetricLine[];
  weightTrend(progress: ProgressEntry[]): { emaKg: number | null; weeklyRatePct: number | null };
  streakWeeks(input: HistoryInput): number;

  // nutrição
  computeNutritionTargets(interview: Interview, input?: { progress: ProgressEntry[]; meals: Meal[]; now: Date }): NutritionTargets;
  FOODS: readonly Food[];
  searchFoods(query: string, limit?: number): Food[];
  analyzeMealPhoto(args: { llm: LlmClient | null; imageBase64: string; mimeType: string; hint: string }): Promise<{ analysis: MealAnalysis; usage: LlmUsage | null; latencyMs: number }>;

  // segurança
  screenUserText(text: string): SafetyScreenResult;

  // agente
  createOpenRouterClient(config: OpenRouterConfig): LlmClient;
  createKieClient(config: KieConfig): LlmClient;
  createMockLlm(script: Array<Partial<LlmMessage>>): LlmClient;
  runCoachAgent(options: RunCoachOptions): Promise<CoachRunResult>;
  COACH_PROMPT_VERSION: string;
}

export type { Goal };
