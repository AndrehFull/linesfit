import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  interviewSchema, proposalPayloadSchema,
  type Alert, type CheckIn, type CoachImage, type CoachMessage, type CoachNote, type CoachProposal, type CoachTrigger, type DecideProposalResponse,
  type Meal, type NutritionTargets, type ProposalPayload, type TrainingPlan, type Workout,
} from '@linesfit/contracts';
import {
  and, asc, coachMessages, coachNotes, coachProposals, count, desc, eq, gte, inArray, isNull, lt, meals, ne, workoutSets, workouts, type Database, type SQL,
} from '@linesfit/database';
import {
  activityBonusKcal, adjustDayForCheckIn, applyProposalToPlan, computeMuscleStates, computeStatusSignals, detectAlerts, energyFloorKcal, findExercise, generateTrainingPlan, runCoachAgent, todayWorkoutDay, withActivityBonus,
  type CoachContext, type HistoryInput,
} from '@linesfit/engine';
import { AiUsageService } from '../ai/ai-usage.service.js';
import { LlmRegistry } from '../ai/llm.registry.js';
import { validateImageBase64 } from '../common/image.js';
import { daysAgo, localDate, localInstant } from '../common/time.js';
import { isUniqueViolation } from '../common/errors.js';
import { safeErrorText } from '../common/safe-error.js';
import type { AuthUser } from '../common/types.js';
import { AppConfig } from '../config/app-config.js';
import { InjectDb } from '../database/database.module.js';
import { toCoachMessage, toCoachNote, toCoachProposal } from '../domain/mappers.js';
import { requireAiConsent } from '../domain/consent.js';
import { sumTotals } from '../domain/nutrition-math.js';
import { deleteOpenWorkout, findCheckInByDate, findUser, latestInterview, loadBodyScans, loadProgress, loadWorkouts, owned } from '../domain/queries.js';
import { KeyedMutex } from '../common/keyed-mutex.js';
import { ActivitiesService } from '../activities/activities.module.js';
import { cardioFor } from '../activities/cardio.js';
import { HistoryService } from '../history/history.service.js';
import { MenuService } from '../plans/menu.service.js';
import { PlansService } from '../plans/plans.service.js';
import { ProfileService } from '../profile/profile.service.js';
import { compactMeal, CoachToolsFactory } from './coach-tools.factory.js';

export type ProposalStatus = CoachProposal['status'];

export interface CoachRunExtras {
  userText?: string;
  /** fotos de comida: só para esta resposta, nunca gravadas */
  images?: CoachImage[];
  event?: { workout?: Workout; meal?: Meal; checkIn?: CheckIn };
  /** alertas a usar no contexto (ex.: só os novos de uma varredura); padrão = detectAlerts */
  alerts?: Alert[];
  now?: Date;
}

/** sem crédito é diferente de falha passageira: só o usuário resolve */
export function aiIssueOf(error: string | undefined): 'no_credits' | 'unavailable' | null {
  if (!error) return null;
  return /HTTP 402\b|código 402\b|credits? insufficient|insufficient (?:credits?|balance)/i.test(error) ? 'no_credits' : 'unavailable';
}

export interface CoachRunOutcome {
  aiIssue?: 'no_credits' | 'unavailable' | null;
  messages: CoachMessage[];
  proposals: CoachProposal[];
  mode: 'llm' | 'offline';
}

/** conversa de verdade e avisos automáticos têm cotas separadas: um dia cheio de avisos não apaga a conversa */
const RECENT_CHAT_MESSAGES = 12;
const RECENT_AUTO_MESSAGES = 3;
const RECENT_PROPOSALS = 6;
const RECENT_PROPOSAL_DAYS = 21;
/** fatos que não podem sumir do contexto por serem antigos */
const DURABLE_NOTES: ReadonlyArray<CoachNote['category']> = ['injury', 'goal', 'nutrition'];
const MAX_DURABLE_NOTES = 30;
/** notas de memória enviadas ao modelo (lesão/objetivo/nutrição primeiro, depois as mais recentes); limita custo/tamanho do contexto */
export const MAX_CONTEXT_NOTES = 40;
const NO_PROFILE_REPLY = 'Antes de conversarmos, complete sua entrevista inicial: preciso conhecer seu objetivo, rotina e histórico para orientar seus treinos e sua alimentação.';

@Injectable()
export class CoachService {
  private readonly logger = new Logger('Coach');
  /** Uma execução do coach por usuário por vez (instância única; ver NOTES.md). */
  private readonly runs = new KeyedMutex();

  constructor(
    @InjectDb() private readonly db: Database,
    private readonly config: AppConfig,
    private readonly history: HistoryService,
    private readonly tools: CoachToolsFactory,
    private readonly llm: LlmRegistry,
    private readonly aiUsage: AiUsageService,
    private readonly plans: PlansService,
    private readonly profile: ProfileService,
    private readonly activities: ActivitiesService,
    private readonly menus: MenuService,
  ) {}

  /* ------------------------------------------------------------------ */
  /* Execução do agente                                                  */
  /* ------------------------------------------------------------------ */

  /**
   * Executa o coach para um gatilho. Salva mensagem do usuário (user_message), mensagens do coach,
   * vincula propostas e registra uso em ai_usage_log (também no modo offline).
   * Retorna null quando o usuário ainda não tem entrevista e o gatilho não é uma mensagem dele.
   */
  async run(user: AuthUser, trigger: CoachTrigger, extras: CoachRunExtras = {}): Promise<CoachRunOutcome | null> {
    if (extras.images?.length) {
      await requireAiConsent(this.db, user);
      for (const i of extras.images) {
        const invalid = validateImageBase64(i.imageBase64, i.mimeType);
        if (invalid) throw new BadRequestException(invalid);
      }
      const n = extras.images.length;
      extras = { ...extras, userText: `[${n} ${n > 1 ? 'fotos' : 'foto'}] ${extras.userText ?? ''}`.trim() };
    }
    // Serializa gatilhos simultâneos do mesmo usuário (ex.: check-in + refeição, duplo envio no chat):
    // cada execução vê as mensagens/propostas da anterior, evitando respostas e propostas duplicadas.
    return this.runs.run(user.userId, () => this.runUnlocked(user, trigger, extras));
  }

  /** já houve mensagem desse gatilho hoje (dia local do usuário)? */
  async commentedToday(user: AuthUser, trigger: CoachTrigger): Promise<boolean> {
    const [last] = await this.db.select({ createdAt: coachMessages.createdAt }).from(coachMessages)
      .where(and(owned(coachMessages, user), eq(coachMessages.trigger, trigger), eq(coachMessages.role, 'coach')))
      .orderBy(desc(coachMessages.createdAt)).limit(1);
    return last !== undefined && localDate(user.timezone, last.createdAt) === localDate(user.timezone);
  }

  private async runUnlocked(user: AuthUser, trigger: CoachTrigger, extras: CoachRunExtras): Promise<CoachRunOutcome | null> {
    const now = extras.now ?? new Date();
    await this.expireStaleProposals(user, now);
    const recent = await this.recentMessages(user);

    const saved: CoachMessage[] = [];
    if (trigger === 'user_message' && extras.userText) {
      saved.push(await this.insertMessage(user, { role: 'user', trigger, content: extras.userText, createdAt: now }));
    }

    const history = await this.history.load(user, { now });
    if (!history) {
      if (trigger !== 'user_message') return null;
      saved.push(await this.insertMessage(user, { role: 'coach', trigger, content: NO_PROFILE_REPLY, createdAt: new Date(now.getTime() + 1) }));
      return { messages: saved, proposals: [], mode: 'offline' };
    }

    const context = await this.buildContext(user, trigger, history, recent, extras);
    const tools = this.tools.create(user, {
      getMetrics: async () => ({ signals: context.signals, alerts: context.alerts, muscles: computeMuscleStates(history) }),
    });
    const llm = this.llm.coach();
    const result = await runCoachAgent({ context, tools, llm, ...(extras.images ? { images: extras.images.map((i) => `data:${i.mimeType};base64,${i.imageBase64.replace(/^data:[^,]*,/, '')}`) } : {}) });
    if (result.garbledReplies) this.logger.warn(`texto corrompido descartado (${trigger}, ${result.model}): ${result.garbledReplies}x`);
    if (result.error) this.logger.warn(`coach caiu para offline (${trigger}): ${safeErrorText(result.error).slice(0, 200)}`);

    const aiRunId = await this.aiUsage.log(user, {
      task: `coach:${trigger}`, provider: result.provider ?? (result.mode === 'offline' ? 'offline' : null), model: result.model,
      promptVersion: result.promptVersion, usage: result.usage, latencyMs: result.latencyMs, succeeded: !result.error,
    });

    if (result.proposalIds.length && aiRunId) {
      await this.db.update(coachProposals).set({ aiRunId })
        .where(and(owned(coachProposals, user), inArray(coachProposals.id, result.proposalIds), isNull(coachProposals.aiRunId)));
    }
    const base = Math.max(Date.now(), now.getTime() + 1);
    for (const [i, content] of result.messages.entries()) {
      const last = i === result.messages.length - 1;
      saved.push(await this.insertMessage(user, {
        role: 'coach', trigger, content, createdAt: new Date(base + i),
        proposalIds: last ? result.proposalIds : [], safety: result.safety, aiRunId,
      }));
    }
    const proposals = result.proposalIds.length
      ? (await this.db.select().from(coachProposals).where(and(owned(coachProposals, user), inArray(coachProposals.id, result.proposalIds)))
        .orderBy(asc(coachProposals.createdAt))).map(toCoachProposal)
      : [];
    return { messages: saved, proposals, mode: result.mode, aiIssue: aiIssueOf(result.error) };
  }

  private async buildContext(
    user: AuthUser, trigger: CoachTrigger, history: HistoryInput,
    recent: CoachContext['recentMessages'], extras: CoachRunExtras,
  ): Promise<CoachContext> {
    const today = localDate(user.timezone, history.now);
    const [me, notes, recentProposals, scans] = await Promise.all([
      findUser(this.db, user), this.contextNotes(user), this.recentProposals(user, history.now),
      loadBodyScans(this.db, user),
    ]);
    const todayMeals = history.meals.filter((m) => localDate(user.timezone, new Date(m.eatenAt)) === today);
    const totals = sumTotals(todayMeals);
    const context: CoachContext = {
      trigger,
      now: history.now,
      timezone: user.timezone,
      displayName: me?.displayName ?? null,
      interview: history.interview,
      activePlan: history.activePlan,
      signals: computeStatusSignals(history),
      alerts: extras.alerts ?? detectAlerts(history),
      notes,
      recentProposals,
      recentMessages: recent,
      todayCheckIn: history.checkIns.find((c) => c.date === today) ?? null,
      nutritionToday: { targets: history.nutritionTargets && withActivityBonus(history.nutritionTargets, activityBonusKcal(history.activities ?? [], today)), energyKcal: totals.energyKcal, proteinGrams: totals.proteinGrams },
      mealsToday: todayMeals.map(compactMeal),
      mealsRecent: [1, 2, 3].map((n) => localDate(user.timezone, daysAgo(n, history.now))).map((date) => ({ date, meals: history.meals.filter((m) => localDate(user.timezone, new Date(m.eatenAt)) === date).map(compactMeal) })).filter((d) => d.meals.length),
      activities: (history.activities ?? []).slice(0, 12),
      cardioToday: cardioFor(history),
      bodyScan: scans.find((s) => s.status === 'complete') ?? null,
    };
    if (extras.images) context.photoCount = extras.images.length;
    if (extras.userText) context.userText = extras.userText;
    if (extras.event) context.event = extras.event;
    return context;
  }

  private async recentMessages(user: AuthUser): Promise<CoachContext['recentMessages']> {
    const load = (kind: SQL, limit: number) => this.db.select().from(coachMessages)
      .where(and(owned(coachMessages, user), ne(coachMessages.role, 'system'), kind))
      .orderBy(desc(coachMessages.createdAt)).limit(limit);
    const [chat, auto] = await Promise.all([
      load(eq(coachMessages.trigger, 'user_message'), RECENT_CHAT_MESSAGES),
      load(ne(coachMessages.trigger, 'user_message'), RECENT_AUTO_MESSAGES),
    ]);
    const rows = [...chat, ...auto].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    return rows.map((r) => ({ role: r.role === 'user' ? 'user' as const : 'coach' as const, content: r.content, createdAt: r.createdAt.toISOString() }));
  }

  private async insertMessage(user: AuthUser, m: {
    role: 'user' | 'coach' | 'system'; trigger: CoachTrigger; content: string; createdAt: Date;
    proposalIds?: string[]; safety?: CoachMessage['safety']; aiRunId?: string | null;
  }): Promise<CoachMessage> {
    const [row] = await this.db.insert(coachMessages).values({
      tenantId: user.tenantId, userId: user.userId, role: m.role, trigger: m.trigger, content: m.content,
      proposalIds: m.proposalIds ?? [], safety: m.safety ?? null, aiRunId: m.aiRunId ?? null,
      createdAt: m.createdAt, updatedAt: m.createdAt,
      // mensagens do próprio usuário já nascem lidas
      readAt: m.role === 'user' ? m.createdAt : null,
    }).returning();
    return toCoachMessage(row!);
  }

  /* ------------------------------------------------------------------ */
  /* Leitura                                                             */
  /* ------------------------------------------------------------------ */

  /**
   * Página de mensagens anteriores a `before` (ISO ou id de mensagem), em ordem cronológica.
   */
  async listMessages(user: AuthUser, q: { limit: number; before?: string | undefined }): Promise<CoachMessage[]> {
    const conditions: SQL[] = [owned(coachMessages, user)];
    if (q.before) {
      const cursor = await this.resolveCursor(user, q.before);
      if (cursor) conditions.push(lt(coachMessages.createdAt, cursor));
    }
    const rows = await this.db.select().from(coachMessages).where(and(...conditions))
      .orderBy(desc(coachMessages.createdAt), desc(coachMessages.id)).limit(q.limit);
    return rows.reverse().map(toCoachMessage);
  }

  async latestCoachMessage(user: AuthUser): Promise<CoachMessage | null> {
    const [row] = await this.db.select().from(coachMessages)
      .where(and(owned(coachMessages, user), eq(coachMessages.role, 'coach')))
      .orderBy(desc(coachMessages.createdAt)).limit(1);
    return row ? toCoachMessage(row) : null;
  }

  async counters(user: AuthUser, now = new Date()): Promise<{ unread: number; pendingProposals: number }> {
    await this.expireStaleProposals(user, now);
    const [[unread], [pending]] = await Promise.all([
      this.db.select({ n: count() }).from(coachMessages)
        .where(and(owned(coachMessages, user), ne(coachMessages.role, 'user'), isNull(coachMessages.readAt))),
      this.db.select({ n: count() }).from(coachProposals)
        .where(and(owned(coachProposals, user), eq(coachProposals.status, 'pending'))),
    ]);
    return { unread: Number(unread?.n ?? 0), pendingProposals: Number(pending?.n ?? 0) };
  }

  private async resolveCursor(user: AuthUser, before: string): Promise<Date | null> {
    if (/^[0-9a-f-]{36}$/i.test(before)) {
      const [row] = await this.db.select({ createdAt: coachMessages.createdAt }).from(coachMessages)
        .where(and(owned(coachMessages, user), eq(coachMessages.id, before))).limit(1);
      if (!row) throw new NotFoundException('Mensagem não encontrada.');
      return row.createdAt;
    }
    return new Date(before);
  }

  /** Marca como lidas as mensagens informadas, ou todas as não lidas. */
  async markRead(user: AuthUser, ids?: string[]): Promise<{ updated: number }> {
    const conditions: SQL[] = [owned(coachMessages, user), isNull(coachMessages.readAt)];
    if (ids && ids.length > 0) conditions.push(inArray(coachMessages.id, ids));
    const rows = await this.db.update(coachMessages).set({ readAt: new Date(), updatedAt: new Date() })
      .where(and(...conditions)).returning({ id: coachMessages.id });
    return { updated: rows.length };
  }

  /* ------------------------------------------------------------------ */
  /* Propostas                                                           */
  /* ------------------------------------------------------------------ */

  /** Propostas pendentes há mais de PROPOSAL_EXPIRY_DAYS (14) viram `expired`. */
  async expireStaleProposals(user: AuthUser, now = new Date()): Promise<number> {
    const rows = await this.db.update(coachProposals).set({ status: 'expired', decidedAt: now, updatedAt: now })
      .where(and(owned(coachProposals, user), eq(coachProposals.status, 'pending'),
        lt(coachProposals.createdAt, daysAgo(this.config.proposalExpiryDays, now))))
      .returning({ id: coachProposals.id });
    return rows.length;
  }

  async listProposals(user: AuthUser, status?: ProposalStatus): Promise<CoachProposal[]> {
    await this.expireStaleProposals(user);
    const conditions: SQL[] = [owned(coachProposals, user)];
    if (status) conditions.push(eq(coachProposals.status, status));
    const rows = await this.db.select().from(coachProposals).where(and(...conditions)).orderBy(desc(coachProposals.createdAt));
    return rows.map(toCoachProposal);
  }

  private async pendingProposal(user: AuthUser, id: string) {
    await this.expireStaleProposals(user);
    const [current] = await this.db.select().from(coachProposals).where(and(owned(coachProposals, user), eq(coachProposals.id, id))).limit(1);
    if (!current) throw new NotFoundException('Proposta não encontrada.');
    if (current.status !== 'pending') {
      throw new ConflictException(current.status === 'expired' ? 'Esta proposta expirou.' : 'Esta proposta já foi decidida.');
    }
    return current;
  }

  private async decide(user: AuthUser, id: string, status: 'accepted' | 'rejected', appliedPlanId: string | null = null) {
    const now = new Date();
    const [row] = await this.db.update(coachProposals).set({ status, decidedAt: now, updatedAt: now, appliedPlanId })
      .where(and(owned(coachProposals, user), eq(coachProposals.id, id), eq(coachProposals.status, 'pending'))).returning();
    if (!row) throw new ConflictException('Esta proposta já foi decidida.');
    return toCoachProposal(row);
  }

  async rejectProposal(user: AuthUser, id: string): Promise<DecideProposalResponse> {
    await this.pendingProposal(user, id);
    return { proposal: await this.decide(user, id, 'rejected'), plan: null, targets: null };
  }

  /**
   * Aceita e aplica a proposta:
   * - swap_exercise / add_exercise / adjust_volume / deload → applyProposalToPlan sobre o plano ativo (nova versão; deload mantém os exercícios);
   * - new_block → generateTrainingPlan(interview, { previous }) (variações novas);
   * - reduce_days → nova versão da entrevista com daysPerWeek e plano regenerado;
   * - nutrition_target → novas metas (energia/proteína; carbo recalculado);
   * - log_activity → registra a atividade que o usuário contou;
   * - today_workout → inicia um treino avulso, só de hoje;
   * - menu_change → trocas no cardápio e/ou refeições por dia; delete_meal → apaga a refeição; cancel_workout → apaga o treino em andamento; log_workout → treino já feito;
   * - none/other → só registra o aceite.
   */
  async acceptProposal(user: AuthUser, id: string): Promise<DecideProposalResponse> {
    const current = await this.pendingProposal(user, id);
    const payload = proposalPayloadSchema.parse(current.payload);
    // Reivindica a proposta ANTES de aplicar: dois aceites simultâneos não podem gerar duas versões do plano.
    await this.decide(user, id, 'accepted');
    try {
      const { plan, targets, workoutId } = await this.applyProposal(user, current, payload);
      let proposal: CoachProposal;
      if (plan) {
        const [row] = await this.db.update(coachProposals).set({ appliedPlanId: plan.id, updatedAt: new Date() })
          .where(and(owned(coachProposals, user), eq(coachProposals.id, id))).returning();
        proposal = toCoachProposal(row!);
      } else {
        proposal = (await this.listProposalsById(user, [id]))[0]!;
      }
      return { proposal, plan, targets, workoutId };
    } catch (error) {
      // falhou ao aplicar: devolve para pendente (o usuário pode tentar de novo)
      await this.db.update(coachProposals).set({ status: 'pending', decidedAt: null, updatedAt: new Date() })
        .where(and(owned(coachProposals, user), eq(coachProposals.id, id), eq(coachProposals.status, 'accepted')));
      throw error;
    }
  }

  private async listProposalsById(user: AuthUser, ids: string[]): Promise<CoachProposal[]> {
    const rows = await this.db.select().from(coachProposals).where(and(owned(coachProposals, user), inArray(coachProposals.id, ids)));
    return rows.map(toCoachProposal);
  }

  private async applyProposal(
    user: AuthUser, current: { id: string; title: string; rationale: string }, payload: ReturnType<typeof proposalPayloadSchema.parse>,
  ): Promise<{ plan: TrainingPlan | null; targets: NutritionTargets | null; workoutId: string | null }> {
    let workoutId: string | null = null;
    let plan: TrainingPlan | null = null;
    let targets: NutritionTargets | null = null;
    const snapshot = { source: 'proposal', proposalId: current.id, payload };

    if (payload.type === 'nutrition_target') {
      targets = await this.applyNutritionTarget(user, payload.energyKcal, payload.proteinGrams, current.title);
    } else if (payload.type === 'log_activity') {
      const { type: _type, ...activity } = payload;
      await this.activities.create(user, activity);
    } else if (payload.type === 'today_workout') {
      workoutId = await this.startTodayWorkout(user, payload);
    } else if (payload.type === 'menu_change') {
      if (payload.mealsPerDay) {
        const row = await latestInterview(this.db, user);
        if (!row) throw new ConflictException('Complete a entrevista antes de aceitar propostas.');
        await this.profile.put(user, { ...interviewSchema.parse(row.responses), mealsPerDay: payload.mealsPerDay });
      }
      await this.menus.apply(user, payload);
    } else if (payload.type === 'delete_meal') {
      const gone = await this.db.delete(meals).where(and(owned(meals, user), eq(meals.id, payload.mealId))).returning({ id: meals.id });
      if (!gone.length) throw new ConflictException('Essa refeição já não existe mais.');
    } else if (payload.type === 'cancel_workout') {
      if (!(await deleteOpenWorkout(this.db, user, payload.workoutId))) throw new ConflictException('Esse treino não está mais em andamento.');
    } else if (payload.type === 'log_workout') {
      await this.logPastWorkout(user, payload);
    } else if (payload.type !== 'none') {
      const active = await this.plans.active(user);
      if (!active) throw new ConflictException('Não há plano de treino ativo para aplicar a proposta.');
      const interviewRow = await latestInterview(this.db, user);
      if (!interviewRow) throw new ConflictException('Complete a entrevista antes de aceitar propostas.');
      let interview = interviewSchema.parse(interviewRow.responses);

      if (payload.type === 'new_block') {
        plan = await this.plans.activateTrainingPlan(user, generateTrainingPlan(interview, { previous: active.content }), snapshot);
      } else if (payload.type === 'reduce_days') {
        interview = { ...interview, daysPerWeek: payload.daysPerWeek };
        await this.profile.put(user, interview);
        plan = await this.plans.activateTrainingPlan(user, generateTrainingPlan(interview), snapshot);
      } else {
        const content = applyProposalToPlan(active.content, payload, interview);
        const rationale = `${active.rationale}\n\nAjuste aceito: ${current.title}. ${current.rationale}`.slice(0, 4000);
        plan = await this.plans.activateTrainingPlan(user, { content, rationale }, snapshot);
      }
    }
    return { plan, targets, workoutId };
  }

  /** Treino avulso: começa na hora, sem mudar o plano. Com dayKey, conta como aquele dia na rotação. */
  private async startTodayWorkout(user: AuthUser, payload: Extract<ProposalPayload, { type: 'today_workout' }>): Promise<string> {
    const interviewRow = await latestInterview(this.db, user);
    if (!interviewRow) throw new ConflictException('Complete a entrevista antes de aceitar propostas.');
    const active = await this.plans.active(user);
    const inPlan = !!payload.dayKey && !!active?.content.days.some((d) => d.key === payload.dayKey);
    const checkIn = await findCheckInByDate(this.db, user, localDate(user.timezone));
    const { day } = adjustDayForCheckIn(todayWorkoutDay(payload, interviewSchema.parse(interviewRow.responses)), checkIn);
    try {
      const [row] = await this.db.insert(workouts).values({
        tenantId: user.tenantId, userId: user.userId, generatedPlanId: inPlan ? active!.id : null, dayKey: inPlan ? payload.dayKey : null,
        name: payload.name, status: 'in_progress', startedAt: new Date(), plannedExercises: day.exercises,
      }).returning({ id: workouts.id });
      return row!.id;
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('Já existe um treino em andamento. Conclua-o antes de iniciar outro.');
      throw error;
    }
  }

  /** Treino já feito, contado na conversa: entra concluído no histórico, sem disparar outro comentário do coach. */
  private async logPastWorkout(user: AuthUser, payload: Extract<ProposalPayload, { type: 'log_workout' }>): Promise<void> {
    const noon = localInstant(user.timezone, payload.date, '12:00');
    const done = await loadWorkouts(this.db, user, { status: 'completed', since: new Date(noon.getTime() - 86_400_000) });
    const ids = new Set(payload.exercises.map((e) => e.exerciseId));
    if (done.some((w) => localDate(user.timezone, new Date(w.startedAt)) === payload.date && w.sets.some((s) => ids.has(s.exerciseId)))) {
      throw new ConflictException('Já existe um treino com esses exercícios registrado nesse dia.');
    }
    const active = await this.plans.active(user);
    const inPlan = !!payload.dayKey && !!active?.content.days.some((d) => d.key === payload.dayKey);
    const completedAt = new Date(Math.min(localInstant(user.timezone, payload.date, '19:00').getTime(), Date.now()));
    const dayStart = localInstant(user.timezone, payload.date, '00:00').getTime();
    const startedAt = new Date(Math.max(completedAt.getTime() - 3_600_000, dayStart));
    await this.db.transaction(async (tx) => {
      const [w] = await tx.insert(workouts).values({
        tenantId: user.tenantId, userId: user.userId, generatedPlanId: inPlan ? active!.id : null, dayKey: inPlan ? payload.dayKey : null,
        name: payload.name, status: 'completed', startedAt, completedAt, perceivedEffort: payload.perceivedEffort,
        plannedExercises: [],
      }).returning({ id: workouts.id });
      await tx.insert(workoutSets).values(payload.exercises.flatMap((e, position) => e.sets.map((s, i) => ({
        tenantId: user.tenantId, workoutId: w!.id, exerciseId: e.exerciseId, exerciseName: findExercise(e.exerciseId)?.name ?? e.exerciseId,
        position, setNumber: i + 1, loadKg: s.loadKg, repetitions: s.repetitions, completedAt,
      }))));
    });
  }

  private async applyNutritionTarget(user: AuthUser, requestedKcal: number, proteinGrams: number, title: string): Promise<NutritionTargets> {
    const base = await this.plans.refreshNutritionTargets(user);
    // Piso de segurança (mesmo do engine): proposta nenhuma — do LLM, offline ou forjada — leva a meta abaixo dele.
    const interviewRow = await latestInterview(this.db, user);
    let energyKcal = requestedKcal;
    let floorNote = '';
    if (interviewRow) {
      const interview = interviewSchema.parse(interviewRow.responses);
      const [lastWeighIn] = (await loadProgress(this.db, user, { limit: 30 })).filter((p) => p.weightKg !== null);
      const floor = energyFloorKcal(interview, lastWeighIn?.weightKg ?? interview.weightKg, new Date());
      if (energyKcal < floor) {
        energyKcal = floor;
        floorNote = ` Ajustada para ${floor} kcal, o piso de segurança.`;
      }
    }
    const fatGrams = base?.fatGrams ?? Math.round((energyKcal * 0.25) / 9);
    const carbohydrateGrams = Math.max(0, Math.round((energyKcal - proteinGrams * 4 - fatGrams * 9) / 4));
    return this.plans.saveNutritionTargets(user, {
      energyKcal, proteinGrams, fatGrams, carbohydrateGrams,
      tdeeKcal: base?.tdeeKcal ?? energyKcal,
      method: base?.method ?? 'formula',
      explanation: `Meta ajustada pelo coach (${title}).${floorNote} ${base?.explanation ?? ''}`.trim().slice(0, 1000),
    }, 'coach');
  }

  /* ------------------------------------------------------------------ */
  /* Memória                                                             */
  /* ------------------------------------------------------------------ */

  async listNotes(user: AuthUser): Promise<CoachNote[]> {
    const rows = await this.db.select().from(coachNotes).where(owned(coachNotes, user)).orderBy(asc(coachNotes.createdAt));
    return rows.map(toCoachNote);
  }

  /** Notas do contexto, em ordem cronológica: as duráveis têm vaga garantida; o resto entra por data. */
  private async contextNotes(user: AuthUser): Promise<CoachNote[]> {
    const rows = await this.db.select().from(coachNotes).where(owned(coachNotes, user))
      .orderBy(desc(coachNotes.createdAt), desc(coachNotes.id));
    const picked = new Set(rows.filter((r) => DURABLE_NOTES.includes(r.category)).slice(0, MAX_DURABLE_NOTES));
    for (const row of rows) {
      if (picked.size >= MAX_CONTEXT_NOTES) break;
      picked.add(row);
    }
    return rows.filter((r) => picked.has(r)).reverse().map(toCoachNote);
  }

  private async recentProposals(user: AuthUser, now: Date): Promise<NonNullable<CoachContext['recentProposals']>> {
    const rows = await this.db.select().from(coachProposals)
      .where(and(owned(coachProposals, user), gte(coachProposals.createdAt, daysAgo(RECENT_PROPOSAL_DAYS, now))))
      .orderBy(desc(coachProposals.createdAt)).limit(RECENT_PROPOSALS);
    return rows.reverse().map((p) => ({ kind: p.kind, title: p.title, rationale: p.rationale, status: p.status, createdAt: p.createdAt.toISOString() }));
  }

  async deleteNote(user: AuthUser, id: string): Promise<void> {
    const rows = await this.db.delete(coachNotes).where(and(owned(coachNotes, user), eq(coachNotes.id, id))).returning({ id: coachNotes.id });
    if (rows.length === 0) throw new NotFoundException('Nota não encontrada.');
  }
}
