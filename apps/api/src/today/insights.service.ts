import { ConflictException, Injectable } from '@nestjs/common';
import {
  bodyInsightsSchema, interviewSchema, proposalPayloadSchema, statusSignalSchema, timelineDaySchema,
  type BodyInsights, type BodyScan, type BodySnapshot, type Interview, type Measurements, type MuscleGroup, type StatusSignal, type TimelineDay,
} from '@linesfit/contracts';
import { and, asc, coachProposals, eq, interviewResponses, type Database } from '@linesfit/database';
import { buildTimeline, computeMetricLines, computeMuscleStates, computeStatusSignals, detectAlerts, findExercise } from '@linesfit/engine';
import { localDate } from '../common/time.js';
import type { AuthUser } from '../common/types.js';
import { InjectDb } from '../database/database.module.js';
import { listTrainingPlans, loadBodyScans, loadProgress, loadWorkouts, owned } from '../domain/queries.js';
import { HistoryService } from '../history/history.service.js';

const hasMeasurements = (m: Measurements | undefined) => !!m && Object.keys(m).length > 0;

function applyScan(snapshot: BodySnapshot, scan: BodyScan | undefined): void {
  if (!scan) return;
  snapshot.estimatedKeys = Object.keys(scan.estimated).filter((k) => !(k in snapshot.measurements));
  snapshot.measurements = { ...scan.estimated, ...snapshot.measurements };
  snapshot.bodyFatPct = scan.bodyFat ? (scan.bodyFat.low + scan.bodyFat.high) / 2 : null;
}

@Injectable()
export class InsightsService {
  constructor(@InjectDb() private readonly db: Database, private readonly history: HistoryService) {}

  async status(user: AuthUser): Promise<StatusSignal[]> {
    const history = await this.history.load(user);
    return history ? statusSignalSchema.array().parse(computeStatusSignals(history)) : [];
  }

  async timeline(user: AuthUser): Promise<TimelineDay[]> {
    const interviews = await this.db.select().from(interviewResponses).where(owned(interviewResponses, user)).orderBy(asc(interviewResponses.version));
    const [first, latest] = [interviews[0], interviews[interviews.length - 1]];
    if (!first || !latest) throw new ConflictException('Complete a entrevista para ver sua evolução.');
    const [progress, scans, workouts, plans] = await Promise.all([
      loadProgress(this.db, user), loadBodyScans(this.db, user), loadWorkouts(this.db, user), listTrainingPlans(this.db, user),
    ]);
    return timelineDaySchema.array().parse(buildTimeline({
      timezone: user.timezone, first: { interview: interviewSchema.parse(first.responses), at: first.createdAt.toISOString() },
      latest: interviewSchema.parse(latest.responses), progress, scans, workouts, plans,
    }));
  }

  async body(user: AuthUser, now = new Date()): Promise<BodyInsights> {
    const history = await this.history.load(user, { now });
    if (!history) throw new ConflictException('Complete a entrevista para ver sua evolução.');

    // Foco: músculos de exercícios citados em propostas pendentes e alertas ativos
    const pending = await this.db.select({ payload: coachProposals.payload }).from(coachProposals)
      .where(and(owned(coachProposals, user), eq(coachProposals.status, 'pending')));
    const exerciseIds = new Set<string>();
    for (const p of pending) {
      const parsed = proposalPayloadSchema.safeParse(p.payload);
      if (!parsed.success) continue;
      if (parsed.data.type === 'swap_exercise') exerciseIds.add(parsed.data.fromExerciseId);
      if (parsed.data.type === 'adjust_volume' || parsed.data.type === 'add_exercise') exerciseIds.add(parsed.data.exerciseId);
    }
    for (const a of detectAlerts(history)) if (a.exerciseId) exerciseIds.add(a.exerciseId);
    const focus = [...new Set([...exerciseIds].map((id) => findExercise(id)?.primary).filter((m): m is MuscleGroup => !!m))];

    const [firstInterviewRow] = await this.db.select().from(interviewResponses)
      .where(owned(interviewResponses, user)).orderBy(asc(interviewResponses.version)).limit(1);
    const firstInterview = firstInterviewRow ? interviewSchema.parse(firstInterviewRow.responses) : history.interview;
    const { first, current } = this.snapshots(user, history.interview, firstInterview, firstInterviewRow?.createdAt ?? now, history.progress, now);
    // a foto preenche o que a fita não mediu e dá o relevo do boneco
    const scans = (await loadBodyScans(this.db, user)).filter((s) => s.status === 'complete');
    // fita só agora e foto antes não são comparáveis: a primeira usa a de fita, sem inventar mudança
    if (scans.length) first.measurements = { ...current.measurements, ...first.measurements };
    applyScan(first, scans[scans.length - 1]);
    applyScan(current, scans[0]);
    // medida que só uma das fotos conseguiu dar: repete na outra em vez de simular mudança
    if (scans.length) {
      const both = [{ ...first.measurements }, { ...current.measurements }] as const;
      first.measurements = { ...both[1], ...both[0] };
      current.measurements = { ...both[0], ...both[1] };
    }
    if (scans[0] && scans[0].date > current.date) current.date = scans[0].date;

    return bodyInsightsSchema.parse({
      sex: history.interview.sex,
      first,
      current,
      muscles: computeMuscleStates(history, focus),
      lines: computeMetricLines(history),
    });
  }

  /** Snapshots corporais a partir do progresso medido; sem pesagens, usa a entrevista. */
  private snapshots(
    user: AuthUser, latest: Interview, firstInterview: Interview, firstInterviewAt: Date,
    progress: Array<{ recordedAt: string; weightKg: number | null; measurements: Measurements }>, now: Date,
  ): { first: BodySnapshot; current: BodySnapshot } {
    const heightCm = latest.heightCm;
    const asc_ = [...progress].sort((a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt));
    const weighed = asc_.filter((p) => p.weightKg !== null);
    const withMeasures = asc_.filter((p) => hasMeasurements(p.measurements));

    // a mais recente de cada medida: medir só a cintura não apaga as outras
    const taped: Measurements = Object.assign({}, latest.measurements, ...withMeasures.map((p) => p.measurements));

    const firstEntry = weighed[0];
    const first: BodySnapshot = firstEntry
      ? {
        date: localDate(user.timezone, new Date(firstEntry.recordedAt)), heightCm, weightKg: firstEntry.weightKg!,
        measurements: { ...firstInterview.measurements, ...withMeasures[0]?.measurements }, estimatedKeys: [], bodyFatPct: null,
      }
      : { date: localDate(user.timezone, firstInterviewAt), heightCm, weightKg: firstInterview.weightKg, measurements: firstInterview.measurements, estimatedKeys: [], bodyFatPct: null };

    const lastEntry = weighed[weighed.length - 1];
    const current: BodySnapshot = lastEntry
      ? {
        date: localDate(user.timezone, new Date(lastEntry.recordedAt)), heightCm, weightKg: lastEntry.weightKg!,
        measurements: taped, estimatedKeys: [], bodyFatPct: null,
      }
      : { date: localDate(user.timezone, now), heightCm, weightKg: latest.weightKg, measurements: taped, estimatedKeys: [], bodyFatPct: null };
    return { first, current };
  }
}
