import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { and, eq, isNotNull, scheduledRuns, users, type Database } from '@linesfit/database';
import { isoWeekKey } from '@linesfit/engine';
import { SessionService } from '../auth/session.service.js';
import { AlertsService } from '../coach/alerts.service.js';
import { CoachService } from '../coach/coach.service.js';
import { localDate, localHour, localWeekday } from '../common/time.js';
import type { AuthUser } from '../common/types.js';
import { AppConfig } from '../config/app-config.js';
import { InjectDb } from '../database/database.module.js';
import { safeErrorMessage } from '../common/safe-error.js';

/** Janelas (hora local) — uma vez por período graças ao registro em scheduled_runs. */
export const BRIEFING_HOURS = { from: 7, to: 10 } as const; // 07:00–10:59
export const WEEKLY_REVIEW_HOUR = 20; // domingo a partir das 20:00
export const ALERT_SWEEP_FROM_HOUR = 6;

export interface TickReport {
  users: number;
  ran: Array<{ userId: string; job: string }>;
  purgedSessions: number;
  errors: number;
}

/**
 * Job horário: para cada usuário com onboarding, no fuso dele:
 * - daily_briefing (07h), weekly_review (domingo 20h), varredura de alertas (diária, a partir das 06h);
 * - limpeza de sessões expiradas.
 * Idempotente: cada execução reivindica `job_key` único por usuário em scheduled_runs antes de rodar.
 * Desligável com SCHEDULER_ENABLED=false (padrão desligado em NODE_ENV=test).
 */
@Injectable()
export class SchedulerService {
  private readonly logger = new Logger('Scheduler');

  constructor(
    @InjectDb() private readonly db: Database,
    private readonly config: AppConfig,
    private readonly coach: CoachService,
    private readonly alerts: AlertsService,
    private readonly sessions: SessionService,
  ) {}

  @Cron(CronExpression.EVERY_HOUR, { name: 'linesfit-hourly', waitForCompletion: true })
  async hourly(): Promise<void> {
    if (!this.config.schedulerEnabled) return;
    const report = await this.tick(new Date());
    if (report.ran.length || report.errors) {
      this.logger.log(`tick: ${report.ran.length} execuções, ${report.errors} erros, ${report.purgedSessions} sessões expiradas removidas`);
    }
  }

  /** Executa um ciclo com relógio injetável (testes chamam direto). */
  async tick(now: Date): Promise<TickReport> {
    const report: TickReport = { users: 0, ran: [], purgedSessions: 0, errors: 0 };
    report.purgedSessions = await this.sessions.purgeExpired();
    const rows = await this.db.select({ userId: users.id, tenantId: users.tenantId, timezone: users.timezone })
      .from(users).where(isNotNull(users.onboardingCompletedAt));
    report.users = rows.length;
    for (const row of rows) {
      const user: AuthUser = { ...row, sessionId: 'scheduler' };
      for (const job of this.dueJobs(user.timezone, now)) {
        if (!(await this.claim(user, job.key))) continue;
        let ok = true;
        try {
          await job.run(user, now);
          report.ran.push({ userId: user.userId, job: job.key });
        } catch (error) {
          ok = false;
          report.errors += 1;
          this.logger.error(`job ${job.key} falhou para usuário ${user.userId}: ${safeErrorMessage(error)}`);
        }
        await this.db.update(scheduledRuns).set({ succeeded: ok, finishedAt: new Date(), updatedAt: new Date() })
          .where(and(eq(scheduledRuns.userId, user.userId), eq(scheduledRuns.jobKey, job.key)));
      }
    }
    return report;
  }

  private dueJobs(timezone: string, now: Date): Array<{ key: string; run: (user: AuthUser, now: Date) => Promise<unknown> }> {
    const hour = localHour(timezone, now);
    const date = localDate(timezone, now);
    const jobs: Array<{ key: string; run: (user: AuthUser, now: Date) => Promise<unknown> }> = [];
    if (hour >= ALERT_SWEEP_FROM_HOUR) {
      jobs.push({ key: `alert_sweep:${date}`, run: (u, n) => this.alerts.sweep(u, n) });
    }
    if (hour >= BRIEFING_HOURS.from && hour <= BRIEFING_HOURS.to) {
      jobs.push({ key: `daily_briefing:${date}`, run: (u, n) => this.coach.run(u, 'daily_briefing', { now: n }) });
    }
    if (localWeekday(timezone, now) === 0 && hour >= WEEKLY_REVIEW_HOUR) {
      jobs.push({ key: `weekly_review:${isoWeekKey(date)}`, run: (u, n) => this.coach.run(u, 'weekly_review', { now: n }) });
    }
    return jobs;
  }

  /** true se esta chamada reivindicou o job (ninguém rodou antes). */
  private async claim(user: AuthUser, jobKey: string): Promise<boolean> {
    const rows = await this.db.insert(scheduledRuns).values({ tenantId: user.tenantId, userId: user.userId, jobKey })
      .onConflictDoNothing({ target: [scheduledRuns.userId, scheduledRuns.jobKey] }).returning({ id: scheduledRuns.id });
    return rows.length > 0;
  }
}
