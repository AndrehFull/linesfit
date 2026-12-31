import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  interviewSchema, trainingPlanContentSchema, type CompleteWorkoutRequest, type LogSetRequest, type StartWorkoutRequest, type Workout, type WorkoutSet, type WorkoutSummary,
} from '@linesfit/contracts';
import { adjustDayForCheckIn, homeVersion } from '@linesfit/engine';
import { and, count, eq, inArray, sql, workoutSets, workouts, type Database } from '@linesfit/database';
import { isUniqueViolation } from '../common/errors.js';
import type { AuthUser } from '../common/types.js';
import { CoachEventsService } from '../coach/coach-events.service.js';
import { InjectDb } from '../database/database.module.js';
import { parsePlannedExercises, toWorkout, toWorkoutSet, toWorkoutSummary } from '../domain/mappers.js';
import { activePlanRow, findCheckInByDate, findWorkoutRow, latestInterview, loadWorkout, loadWorkouts, owned, workoutRows } from '../domain/queries.js';
import { localDate } from '../common/time.js';
import { EngineGateway } from '../engine/engine.gateway.js';

const workoutNotFound = () => new NotFoundException('Treino não encontrado.');

@Injectable()
export class WorkoutsService {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly engine: EngineGateway,
    private readonly events: CoachEventsService,
  ) {}

  /**
   * Inicia o treino de um dia do plano ativo, guardando snapshot dos exercícios planejados
   * (já ajustados pelo check-in de hoje, se houver — mesma lógica do GET /today).
   * Se já houver treino em andamento do mesmo dia/plano, devolve-o (idempotente).
   */
  async start(user: AuthUser, dayKey: string, at?: StartWorkoutRequest['at']): Promise<{ workout: Workout; created: boolean }> {
    const plan = await activePlanRow(this.db, user, 'training');
    if (!plan) throw new ConflictException('Você ainda não tem um plano de treino ativo.');
    const content = trainingPlanContentSchema.parse(plan.content);
    let day = content.days.find((d) => d.key === dayKey);
    if (!day) throw new BadRequestException(`O dia "${dayKey}" não existe no plano ativo.`);

    const existing = await this.inProgress(user);
    if (existing) {
      if (existing.generatedPlanId === plan.id && existing.dayKey === dayKey) {
        return { workout: await this.withSuggestions(user, (await loadWorkout(this.db, user, existing.id))!), created: false };
      }
      throw new ConflictException('Já existe um treino em andamento. Conclua-o antes de iniciar outro.');
    }

    if (at) {
      const interview = await latestInterview(this.db, user);
      if (!interview) throw new ConflictException('Complete a entrevista antes de treinar.');
      day = homeVersion(day, at, interviewSchema.parse(interview.responses));
    }
    const checkIn = await findCheckInByDate(this.db, user, localDate(user.timezone));
    const adjusted = adjustDayForCheckIn(day, checkIn).day;
    try {
      const [row] = await this.db.insert(workouts).values({
        tenantId: user.tenantId, userId: user.userId, generatedPlanId: plan.id, dayKey: day.key, name: day.name,
        status: 'in_progress', startedAt: new Date(), plannedExercises: adjusted.exercises,
      }).returning();
      return { workout: await this.withSuggestions(user, toWorkout(row!, [])), created: true };
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('Já existe um treino em andamento. Conclua-o antes de iniciar outro.');
      throw error;
    }
  }

  async list(user: AuthUser, q: { limit: number; status?: 'in_progress' | 'completed' | undefined }): Promise<WorkoutSummary[]> {
    const rows = await workoutRows(this.db, user, { limit: q.limit, ...(q.status ? { status: q.status } : {}) });
    if (rows.length === 0) return [];
    const stats = await this.db
      .select({
        workoutId: workoutSets.workoutId,
        totalSets: count(),
        volumeKg: sql<string>`coalesce(sum(coalesce(${workoutSets.loadKg}, 0) * coalesce(${workoutSets.repetitions}, 0)), 0)`,
      })
      .from(workoutSets)
      .where(and(eq(workoutSets.tenantId, user.tenantId), inArray(workoutSets.workoutId, rows.map((r) => r.id))))
      .groupBy(workoutSets.workoutId);
    const byId = new Map(stats.map((s) => [s.workoutId, { totalSets: Number(s.totalSets), volumeKg: Number(s.volumeKg) }]));
    return rows.map((row) => toWorkoutSummary(row, byId.get(row.id) ?? { totalSets: 0, volumeKg: 0 }));
  }

  async get(user: AuthUser, id: string): Promise<Workout> {
    const workout = await loadWorkout(this.db, user, id);
    if (!workout) throw workoutNotFound();
    return this.withSuggestions(user, workout);
  }

  /** Upsert por (exercício, número da série). Devolve a série gravada. */
  async logSet(user: AuthUser, id: string, input: LogSetRequest): Promise<WorkoutSet> {
    const row = await findWorkoutRow(this.db, user, id);
    if (!row) throw workoutNotFound();
    const planned = parsePlannedExercises(row.plannedExercises);
    const plannedIndex = planned.findIndex((e) => e.exerciseId === input.exerciseId);

    let position = plannedIndex;
    let exerciseName = planned[plannedIndex]?.name;
    if (plannedIndex < 0) {
      // Exercício fora do plano: reaproveita a posição já usada ou entra no fim.
      const existingSets = await this.db.select({ exerciseId: workoutSets.exerciseId, position: workoutSets.position, name: workoutSets.exerciseName })
        .from(workoutSets).where(and(eq(workoutSets.tenantId, user.tenantId), eq(workoutSets.workoutId, row.id)));
      const same = existingSets.find((s) => s.exerciseId === input.exerciseId);
      position = same?.position ?? Math.max(planned.length, ...existingSets.map((s) => s.position + 1));
      exerciseName = same?.name ?? this.engine.findExercise(input.exerciseId)?.name ?? input.exerciseId;
    }

    const now = new Date();
    const [saved] = await this.db.insert(workoutSets).values({
      tenantId: user.tenantId, workoutId: row.id, exerciseId: input.exerciseId, exerciseName: exerciseName ?? input.exerciseId,
      position, setNumber: input.setNumber, loadKg: input.loadKg, repetitions: input.repetitions, rpe: input.rpe, completedAt: now,
    }).onConflictDoUpdate({
      target: [workoutSets.workoutId, workoutSets.exerciseId, workoutSets.setNumber],
      set: { loadKg: input.loadKg, repetitions: input.repetitions, rpe: input.rpe, completedAt: now, updatedAt: now },
    }).returning();
    await this.touch(row.id);
    return toWorkoutSet(saved!);
  }

  async deleteSet(user: AuthUser, id: string, setId: string): Promise<void> {
    const row = await findWorkoutRow(this.db, user, id);
    if (!row) throw workoutNotFound();
    const deleted = await this.db.delete(workoutSets)
      .where(and(eq(workoutSets.id, setId), eq(workoutSets.workoutId, row.id), eq(workoutSets.tenantId, user.tenantId)))
      .returning({ id: workoutSets.id });
    if (deleted.length === 0) throw new NotFoundException('Série não encontrada.');
    await this.touch(row.id);
  }

  async complete(user: AuthUser, id: string, input: CompleteWorkoutRequest): Promise<Workout> {
    const row = await findWorkoutRow(this.db, user, id);
    if (!row) throw workoutNotFound();
    if (row.status === 'completed') throw new ConflictException('Este treino já foi concluído.');
    const now = new Date();
    // Condicional ao status: dois "concluir" simultâneos não podem ambos passar (duplicaria o coach post_workout).
    const updated = await this.db.update(workouts)
      .set({ status: 'completed', completedAt: now, perceivedEffort: input.perceivedEffort, notes: input.notes || null, updatedAt: now })
      .where(and(owned(workouts, user), eq(workouts.id, row.id), eq(workouts.status, 'in_progress')))
      .returning({ id: workouts.id });
    if (updated.length === 0) throw new ConflictException('Este treino já foi concluído.');
    const workout = (await loadWorkout(this.db, user, row.id))!;
    this.events.onWorkoutCompleted(user, workout);
    return workout;
  }

  /** Só apaga treino em andamento: o histórico concluído nunca sai por aqui. As séries saem em cascata. */
  async cancel(user: AuthUser, id: string): Promise<void> {
    const deleted = await this.db.delete(workouts)
      .where(and(owned(workouts, user), eq(workouts.id, id), eq(workouts.status, 'in_progress')))
      .returning({ id: workouts.id });
    if (deleted.length > 0) return;
    if (await findWorkoutRow(this.db, user, id)) throw new ConflictException('Este treino já foi concluído e não pode ser cancelado.');
    throw workoutNotFound();
  }

  private async inProgress(user: AuthUser) {
    const [row] = await workoutRows(this.db, user, { status: 'in_progress', limit: 1 });
    return row ?? null;
  }

  private async touch(workoutId: string) {
    await this.db.update(workouts).set({ updatedAt: new Date() }).where(eq(workouts.id, workoutId));
  }

  /** Sugestões de carga (progressão dupla do engine) para treino em andamento, a partir dos treinos concluídos. */
  private async withSuggestions(user: AuthUser, workout: Workout): Promise<Workout> {
    if (workout.status !== 'in_progress') return workout;
    const history = (await loadWorkouts(this.db, user, { status: 'completed', limit: 60 })).filter((w) => w.id !== workout.id);
    return { ...workout, suggestions: this.engine.suggestLoads(workout.plannedExercises, history) };
  }
}
