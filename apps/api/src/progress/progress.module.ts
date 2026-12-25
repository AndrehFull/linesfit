import { BadRequestException, Body, Controller, Get, Injectable, Module, Post, Query } from '@nestjs/common';
import { progressEntryRequestSchema, type ProgressEntry, type ProgressEntryRequest } from '@linesfit/contracts';
import { progressEntries, type Database } from '@linesfit/database';
import { z } from 'zod';
import { CurrentUser } from '../auth/decorators.js';
import type { AuthUser } from '../common/types.js';
import { zodPipe } from '../common/zod-validation.pipe.js';
import { InjectDb } from '../database/database.module.js';
import { toProgressEntry } from '../domain/mappers.js';
import { loadProgress } from '../domain/queries.js';

const listQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(1000).default(365) });

@Injectable()
export class ProgressService {
  constructor(@InjectDb() private readonly db: Database) {}

  async add(user: AuthUser, input: ProgressEntryRequest): Promise<ProgressEntry> {
    if (input.weightKg === undefined && Object.keys(input.measurements).length === 0 && !input.notes) {
      throw new BadRequestException('Informe peso, alguma medida ou uma observação.');
    }
    const recordedAt = input.recordedAt ? new Date(input.recordedAt) : new Date();
    // pesagem no futuro distorceria tendência/EMA e TDEE adaptativo (mesma regra das refeições)
    if (recordedAt.getTime() > Date.now() + 5 * 60 * 1000) throw new BadRequestException('A medição não pode estar no futuro.');
    const [row] = await this.db.insert(progressEntries).values({
      tenantId: user.tenantId, userId: user.userId,
      recordedAt,
      weightKg: input.weightKg ?? null, measurements: input.measurements, notes: input.notes || null,
    }).returning();
    return toProgressEntry(row!);
  }

  /** Mais recentes primeiro. */
  list(user: AuthUser, limit: number): Promise<ProgressEntry[]> {
    return loadProgress(this.db, user, { limit });
  }
}

@Controller('progress')
export class ProgressController {
  constructor(private readonly progress: ProgressService) {}

  @Post()
  add(@CurrentUser() user: AuthUser, @Body(zodPipe(progressEntryRequestSchema)) body: ProgressEntryRequest): Promise<ProgressEntry> {
    return this.progress.add(user, body);
  }

  @Get()
  list(@CurrentUser() user: AuthUser, @Query(zodPipe(listQuerySchema)) query: z.infer<typeof listQuerySchema>): Promise<ProgressEntry[]> {
    return this.progress.list(user, query.limit);
  }
}

@Module({ controllers: [ProgressController], providers: [ProgressService], exports: [ProgressService] })
export class ProgressModule {}
