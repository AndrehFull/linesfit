import { BadRequestException, Body, ConflictException, Controller, Delete, Get, Global, HttpCode, Injectable, Module, NotFoundException, Param, Post } from '@nestjs/common';
import { createActivityRequestSchema, interviewSchema, type Activity, type CreateActivityRequest } from '@linesfit/contracts';
import { activities, and, eq, type Database } from '@linesfit/database';
import { activityEnergyKcal } from '@linesfit/engine';
import { CurrentUser } from '../auth/decorators.js';
import { daysAgo, localDate } from '../common/time.js';
import type { AuthUser } from '../common/types.js';
import { zodPipe } from '../common/zod-validation.pipe.js';
import { UuidPipe } from '../common/uuid.pipe.js';
import { InjectDb } from '../database/database.module.js';
import { toActivity } from '../domain/mappers.js';
import { latestInterview, loadActivities, loadProgress, owned } from '../domain/queries.js';

@Injectable()
export class ActivitiesService {
  constructor(@InjectDb() private readonly db: Database) {}

  async create(user: AuthUser, input: CreateActivityRequest): Promise<Activity> {
    const today = localDate(user.timezone);
    const date = input.date ?? today;
    if (date > today) throw new BadRequestException('A atividade não pode estar no futuro.');
    if (date < localDate(user.timezone, daysAgo(365))) throw new BadRequestException('Registre atividades de até 1 ano atrás.');
    const [interviewRow, progress] = await Promise.all([latestInterview(this.db, user), loadProgress(this.db, user, { limit: 30 })]);
    const weightKg = progress.find((p) => p.weightKg !== null)?.weightKg
      ?? (interviewRow ? interviewSchema.parse(interviewRow.responses).weightKg : null);
    if (!weightKg) throw new ConflictException('Complete a entrevista antes de registrar atividades.');
    const [row] = await this.db.insert(activities).values({
      tenantId: user.tenantId, userId: user.userId, date, kind: input.kind, minutes: input.minutes,
      distanceKm: input.distanceKm ?? null, intensity: input.intensity, energyKcal: activityEnergyKcal(input, weightKg),
    }).returning();
    return toActivity(row!);
  }

  list(user: AuthUser): Promise<Activity[]> {
    return loadActivities(this.db, user, { sinceDate: localDate(user.timezone, daysAgo(365)) });
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    const rows = await this.db.delete(activities).where(and(owned(activities, user), eq(activities.id, id))).returning({ id: activities.id });
    if (rows.length === 0) throw new NotFoundException('Atividade não encontrada.');
  }
}

@Controller('activities')
export class ActivitiesController {
  constructor(private readonly service: ActivitiesService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body(zodPipe(createActivityRequestSchema)) body: CreateActivityRequest): Promise<Activity> {
    return this.service.create(user, body);
  }

  /** Último ano, mais recentes primeiro. */
  @Get()
  list(@CurrentUser() user: AuthUser): Promise<Activity[]> {
    return this.service.list(user);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id', UuidPipe) id: string): Promise<void> {
    return this.service.remove(user, id);
  }
}

@Global()
@Module({ controllers: [ActivitiesController], providers: [ActivitiesService], exports: [ActivitiesService] })
export class ActivitiesModule {}
