import { Injectable } from '@nestjs/common';
import type { Alert } from '@linesfit/contracts';
import { and, coachAlerts, inArray, type Database } from '@linesfit/database';
import { detectAlerts } from '@linesfit/engine';
import type { AuthUser } from '../common/types.js';
import { InjectDb } from '../database/database.module.js';
import { owned } from '../domain/queries.js';
import { HistoryService } from '../history/history.service.js';
import { CoachService } from './coach.service.js';

/**
 * Varredura de alertas: detectAlerts → dedupe em coach_alerts (user_id, dedupe_key) →
 * se houver alertas novos, UMA execução do coach (trigger 'alert') com todos eles.
 */
@Injectable()
export class AlertsService {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly history: HistoryService,
    private readonly coach: CoachService,
  ) {}

  async sweep(user: AuthUser, now = new Date()): Promise<{ newAlerts: Alert[]; messageId: string | null; proposalIds: string[] }> {
    const history = await this.history.load(user, { now });
    if (!history) return { newAlerts: [], messageId: null, proposalIds: [] };
    const alerts = detectAlerts(history);
    const fresh: Alert[] = [];
    for (const alert of alerts) {
      const inserted = await this.db.insert(coachAlerts).values({
        tenantId: user.tenantId, userId: user.userId, kind: alert.kind, severity: alert.severity, message: alert.message,
        evidence: alert.evidence, exerciseId: alert.exerciseId ?? null, dedupeKey: alert.dedupeKey,
      }).onConflictDoNothing({ target: [coachAlerts.userId, coachAlerts.dedupeKey] }).returning({ id: coachAlerts.id });
      if (inserted.length) fresh.push(alert);
    }
    if (fresh.length === 0) return { newAlerts: [], messageId: null, proposalIds: [] };

    const outcome = await this.coach.run(user, 'alert', { alerts: fresh, now });
    const message = outcome?.messages.find((m) => m.role === 'coach') ?? null;
    const proposalIds = outcome?.proposals.map((p) => p.id) ?? [];
    await this.db.update(coachAlerts).set({ messageId: message?.id ?? null, proposalId: proposalIds[0] ?? null, updatedAt: new Date() })
      .where(and(owned(coachAlerts, user), inArray(coachAlerts.dedupeKey, fresh.map((a) => a.dedupeKey))));
    return { newAlerts: fresh, messageId: message?.id ?? null, proposalIds };
  }
}
