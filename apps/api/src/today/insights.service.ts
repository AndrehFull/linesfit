import { ConflictException, Injectable } from '@nestjs/common';
import {
  bodyInsightsSchema, interviewSchema, proposalPayloadSchema, statusSignalSchema,
  type BodyInsights, type BodySnapshot, type Interview, type Measurements, type MuscleGroup, type StatusSignal,
} from '@linesfit/contracts';
import { and, asc, coachProposals, eq, interviewResponses, type Database } from '@linesfit/database';
import { computeMetricLines, computeMuscleStates, computeStatusSignals, detectAlerts, findExercise } from '@linesfit/engine';
import { localDate } from '../common/time.js';
import type { AuthUser } from '../common/types.js';
import { InjectDb } from '../database/database.module.js';
import { owned } from '../domain/queries.js';
import { HistoryService } from '../history/history.service.js';

const hasMeasurements = (m: Measurements | undefined) => !!m && Object.keys(m).length > 0;

@Injectable()
export class InsightsService {
  constructor(@InjectDb() private readonly db: Database, private readonly history: HistoryService) {}

  async status(user: AuthUser): Promise<StatusSignal[]> {
    const history = await this.history.load(user);
    return history ? statusSignalSchema.array().parse(computeStatusSignals(history)) : [];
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
      if (parsed.data.type === 'adjust_volume') exerciseIds.add(parsed.data.exerciseId);
    }
    for (const a of detectAlerts(history)) if (a.exerciseId) exerciseIds.add(a.exerciseId);
    const focus = [...new Set([...exerciseIds].map((id) => findExercise(id)?.primary).filter((m): m is MuscleGroup => !!m))];

    const [firstInterviewRow] = await this.db.select().from(interviewResponses)
      .where(owned(interviewResponses, user)).orderBy(asc(interviewResponses.version)).limit(1);
    const firstInterview = firstInterviewRow ? interviewSchema.parse(firstInterviewRow.responses) : history.interview;
    const { first, current } = this.snapshots(user, history.interview, firstInterview, firstInterviewRow?.createdAt ?? now, history.progress, now);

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

    const firstEntry = weighed[0];
    const first: BodySnapshot = firstEntry
      ? {
        date: localDate(user.timezone, new Date(firstEntry.recordedAt)), heightCm, weightKg: firstEntry.weightKg!,
        measurements: withMeasures[0]?.measurements ?? firstInterview.measurements,
      }
      : { date: localDate(user.timezone, firstInterviewAt), heightCm, weightKg: firstInterview.weightKg, measurements: firstInterview.measurements };

    const lastEntry = weighed[weighed.length - 1];
    const current: BodySnapshot = lastEntry
      ? {
        date: localDate(user.timezone, new Date(lastEntry.recordedAt)), heightCm, weightKg: lastEntry.weightKg!,
        measurements: withMeasures[withMeasures.length - 1]?.measurements ?? latest.measurements,
      }
      : { date: localDate(user.timezone, now), heightCm, weightKg: latest.weightKg, measurements: latest.measurements };
    return { first, current };
  }
}
