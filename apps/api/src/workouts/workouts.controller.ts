import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Query, Res } from '@nestjs/common';
import {
  completeWorkoutRequestSchema, logSetRequestSchema, startWorkoutRequestSchema,
  type CompleteWorkoutRequest, type LogSetRequest, type StartWorkoutRequest, type Workout, type WorkoutSet, type WorkoutSummary,
} from '@linesfit/contracts';
import type { Response } from 'express';
import { z } from 'zod';
import { CurrentUser } from '../auth/decorators.js';
import type { AuthUser } from '../common/types.js';
import { UuidPipe } from '../common/uuid.pipe.js';
import { zodPipe } from '../common/zod-validation.pipe.js';
import { WorkoutsService } from './workouts.service.js';

const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  status: z.enum(['in_progress', 'completed']).optional(),
});

@Controller('workouts')
export class WorkoutsController {
  constructor(private readonly workouts: WorkoutsService) {}

  /** 201 ao criar; 200 se devolveu o treino já em andamento do mesmo dia. */
  @Post()
  async start(
    @CurrentUser() user: AuthUser,
    @Body(zodPipe(startWorkoutRequestSchema)) body: StartWorkoutRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Workout> {
    const { workout, created } = await this.workouts.start(user, body.dayKey, body.at);
    res.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return workout;
  }

  @Get()
  list(@CurrentUser() user: AuthUser, @Query(zodPipe(listQuerySchema)) query: z.infer<typeof listQuerySchema>): Promise<WorkoutSummary[]> {
    return this.workouts.list(user, query);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', UuidPipe) id: string): Promise<Workout> {
    return this.workouts.get(user, id);
  }

  /** Upsert: sempre 200 com a série gravada (WorkoutSet). */
  @Post(':id/sets')
  @HttpCode(200)
  logSet(
    @CurrentUser() user: AuthUser,
    @Param('id', UuidPipe) id: string,
    @Body(zodPipe(logSetRequestSchema)) body: LogSetRequest,
  ): Promise<WorkoutSet> {
    return this.workouts.logSet(user, id, body);
  }

  @Delete(':id/sets/:setId')
  @HttpCode(204)
  deleteSet(@CurrentUser() user: AuthUser, @Param('id', UuidPipe) id: string, @Param('setId', UuidPipe) setId: string): Promise<void> {
    return this.workouts.deleteSet(user, id, setId);
  }

  /** Cancela um treino em andamento (apaga com as séries). Concluído → 409. */
  @Delete(':id')
  @HttpCode(204)
  cancel(@CurrentUser() user: AuthUser, @Param('id', UuidPipe) id: string): Promise<void> {
    return this.workouts.cancel(user, id);
  }

  @Post(':id/complete')
  @HttpCode(200)
  complete(
    @CurrentUser() user: AuthUser,
    @Param('id', UuidPipe) id: string,
    @Body(zodPipe(completeWorkoutRequestSchema)) body: CompleteWorkoutRequest,
  ): Promise<Workout> {
    return this.workouts.complete(user, id, body);
  }
}
