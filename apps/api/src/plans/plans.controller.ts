import { Controller, Get, Post, Res } from '@nestjs/common';
import type { TrainingPlan } from '@linesfit/contracts';
import type { Response } from 'express';
import { CurrentUser } from '../auth/decorators.js';
import { NotImplementedYet } from '../common/errors.js';
import { sendNullable } from '../common/json.js';
import type { AuthUser } from '../common/types.js';
import { PlansService } from './plans.service.js';

@Controller('plans/training')
export class PlansController {
  constructor(private readonly plans: PlansService) {}

  /** 200 com o plano ativo, ou 200 com `null` se ainda não houver plano. */
  @Get('active')
  async active(@CurrentUser() user: AuthUser, @Res() res: Response): Promise<void> {
    sendNullable(res, await this.plans.active(user));
  }

  @Get()
  list(@CurrentUser() user: AuthUser): Promise<TrainingPlan[]> {
    return this.plans.list(user);
  }

  /** TODO(onda 2): engine.generateTrainingPlan(interview) → plans.activateTrainingPlan(...). */
  @Post('generate')
  generate(): never {
    throw new NotImplementedYet('A geração de plano');
  }
}
