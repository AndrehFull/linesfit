import { Injectable, Logger } from '@nestjs/common';
import { aiUsageLog, type Database } from '@linesfit/database';
import type { LlmUsage } from '@linesfit/engine';
import type { AuthUser } from '../common/types.js';
import { InjectDb } from '../database/database.module.js';
import { safeErrorMessage } from '../common/safe-error.js';

export interface AiUsageEntry {
  task: string;
  provider: string | null;
  model: string | null;
  promptVersion: string;
  usage: LlmUsage | null;
  latencyMs: number;
  succeeded: boolean;
}

/** Registra cada execução de IA (inclusive offline) em ai_usage_log. Nunca guarda conteúdo. */
@Injectable()
export class AiUsageService {
  private readonly logger = new Logger('AiUsage');

  constructor(@InjectDb() private readonly db: Database) {}

  async log(user: AuthUser, entry: AiUsageEntry): Promise<string | null> {
    try {
      const [row] = await this.db.insert(aiUsageLog).values({
        tenantId: user.tenantId, userId: user.userId, task: entry.task,
        provider: entry.provider ?? 'offline', model: entry.model ?? 'offline', promptVersion: entry.promptVersion,
        inputTokens: entry.usage?.inputTokens ?? null, outputTokens: entry.usage?.outputTokens ?? null,
        costUsdMicros: entry.usage?.costUsd != null ? Math.round(entry.usage.costUsd * 1_000_000) : null,
        latencyMs: Math.round(entry.latencyMs), succeeded: entry.succeeded,
      }).returning({ id: aiUsageLog.id });
      return row?.id ?? null;
    } catch (error) {
      this.logger.error(`falha ao registrar uso de IA (${entry.task}): ${safeErrorMessage(error)}`);
      return null;
    }
  }
}
