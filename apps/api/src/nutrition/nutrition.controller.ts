import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query, Res } from '@nestjs/common';
import { createMealRequestSchema, isoDate, nutritionDaySchema, type CreateMealRequest, type Meal, type NutritionDay } from '@linesfit/contracts';
import type { Response } from 'express';
import { z } from 'zod';
import { CurrentUser } from '../auth/decorators.js';
import { NotImplementedYet } from '../common/errors.js';
import { sendNullable } from '../common/json.js';
import type { AuthUser } from '../common/types.js';
import { UuidPipe } from '../common/uuid.pipe.js';
import { zodPipe } from '../common/zod-validation.pipe.js';
import { NutritionService } from './nutrition.service.js';

const dayQuerySchema = z.object({ date: isoDate.optional() });

@Controller()
export class NutritionController {
  constructor(private readonly nutrition: NutritionService) {}

  @Post('meals')
  create(@CurrentUser() user: AuthUser, @Body(zodPipe(createMealRequestSchema)) body: CreateMealRequest): Promise<Meal> {
    return this.nutrition.createMeal(user, body);
  }

  /** TODO(onda 2): engine.analyzeMealPhoto (exige consentimento ai_analysis). Precisa vir antes de meals/:id. */
  @Post('meals/analyze')
  analyze(): never {
    throw new NotImplementedYet('A análise de refeição por foto');
  }

  @Delete('meals/:id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id', UuidPipe) id: string): Promise<void> {
    return this.nutrition.deleteMeal(user, id);
  }

  @Get('nutrition/day')
  async day(@CurrentUser() user: AuthUser, @Query(zodPipe(dayQuerySchema)) query: z.infer<typeof dayQuerySchema>): Promise<NutritionDay> {
    return nutritionDaySchema.parse(await this.nutrition.day(user, query.date));
  }

  /** 200 com metas ou `null` enquanto não houver metas (onda 1). */
  @Get('nutrition/targets')
  async targets(@CurrentUser() user: AuthUser, @Res() res: Response): Promise<void> {
    sendNullable(res, await this.nutrition.targets(user));
  }

  /** TODO(onda 2): engine.searchFoods(q). */
  @Get('foods')
  foods(): never {
    throw new NotImplementedYet('A busca de alimentos');
  }
}
