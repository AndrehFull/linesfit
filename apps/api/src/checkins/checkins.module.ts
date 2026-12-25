import { Body, Controller, Get, Injectable, Module, Post, Res } from '@nestjs/common';
import { checkInRequestSchema, type CheckIn, type CheckInRequest } from '@linesfit/contracts';
import { checkIns, type Database } from '@linesfit/database';
import type { Response } from 'express';
import { CurrentUser } from '../auth/decorators.js';
import { CoachEventsService } from '../coach/coach-events.service.js';
import { CoachModule } from '../coach/coach.module.js';
import { sendNullable } from '../common/json.js';
import { localDate } from '../common/time.js';
import type { AuthUser } from '../common/types.js';
import { zodPipe } from '../common/zod-validation.pipe.js';
import { InjectDb } from '../database/database.module.js';
import { toCheckIn } from '../domain/mappers.js';
import { findCheckInByDate } from '../domain/queries.js';

@Injectable()
export class CheckInsService {
  constructor(@InjectDb() private readonly db: Database, private readonly events: CoachEventsService) {}

  /** Um check-in por dia local do usuário: reenvio no mesmo dia atualiza. */
  async upsertToday(user: AuthUser, input: CheckInRequest, now = new Date()): Promise<CheckIn> {
    const date = localDate(user.timezone, now);
    const values = {
      sleepQuality: input.sleepQuality, sleepHours: input.sleepHours ?? null, energy: input.energy, soreness: input.soreness,
      stress: input.stress, painLocations: input.painLocations, notes: input.notes,
    };
    const [row] = await this.db.insert(checkIns)
      .values({ tenantId: user.tenantId, userId: user.userId, date, ...values })
      .onConflictDoUpdate({ target: [checkIns.userId, checkIns.date], set: { ...values, updatedAt: now } })
      .returning();
    const checkIn = toCheckIn(row!);
    this.events.onCheckIn(user, checkIn);
    return checkIn;
  }

  today(user: AuthUser): Promise<CheckIn | null> {
    return findCheckInByDate(this.db, user, localDate(user.timezone));
  }
}

@Controller('checkins')
export class CheckInsController {
  constructor(private readonly checkIns: CheckInsService) {}

  @Post()
  upsert(@CurrentUser() user: AuthUser, @Body(zodPipe(checkInRequestSchema)) body: CheckInRequest): Promise<CheckIn> {
    return this.checkIns.upsertToday(user, body);
  }

  /** 200 com o check-in de hoje (dia local) ou 200 com `null`. */
  @Get('today')
  async today(@CurrentUser() user: AuthUser, @Res() res: Response): Promise<void> {
    sendNullable(res, await this.checkIns.today(user));
  }
}

@Module({ imports: [CoachModule], controllers: [CheckInsController], providers: [CheckInsService], exports: [CheckInsService] })
export class CheckInsModule {}
