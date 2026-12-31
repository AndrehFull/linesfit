import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query, Res } from '@nestjs/common';
import {
  analyzeMealRequestSchema, createMealRequestSchema, describeMealRequestSchema, isoDate, mealAnalysisSchema, nutritionDaySchema, nutritionMenuSchema, nutritionWeekSchema,
  type AnalyzeMealRequest, type CreateMealRequest, type DescribeMealRequest, type Food, type Meal, type MealAnalysis, type NutritionDay, type NutritionMenu, type NutritionWeek,
} from '@linesfit/contracts';
import { EngineGateway } from '../engine/engine.gateway.js';
import type { Response } from 'express';
import { z } from 'zod';
import { CurrentUser } from '../auth/decorators.js';
import { sendNullable } from '../common/json.js';
import type { AuthUser } from '../common/types.js';
import { UuidPipe } from '../common/uuid.pipe.js';
import { zodPipe } from '../common/zod-validation.pipe.js';
import { MenuService } from '../plans/menu.service.js';
import { NutritionService } from './nutrition.service.js';

const dayQuerySchema = z.object({ date: isoDate.optional() });
const foodsQuerySchema = z.object({ q: z.string().trim().max(80).default(''), limit: z.coerce.number().int().min(1).max(50).default(20) });

@Controller()
export class NutritionController {
  constructor(private readonly nutrition: NutritionService, private readonly engine: EngineGateway, private readonly menus: MenuService) {}

  @Post('meals')
  create(@CurrentUser() user: AuthUser, @Body(zodPipe(createMealRequestSchema)) body: CreateMealRequest): Promise<Meal> {
    return this.nutrition.createMeal(user, body);
  }

  /** Análise por foto (não persiste a imagem). 200 com MealAnalysis; status `unavailable` sem LLM de visão. */
  @Post('meals/analyze')
  @HttpCode(200)
  async analyze(@CurrentUser() user: AuthUser, @Body(zodPipe(analyzeMealRequestSchema)) body: AnalyzeMealRequest): Promise<MealAnalysis> {
    return mealAnalysisSchema.parse(await this.nutrition.analyze(user, body));
  }

  /** Refeição descrita em texto; só vai para a IA o que a tabela não entende. */
  @Post('meals/describe')
  @HttpCode(200)
  async describe(@CurrentUser() user: AuthUser, @Body(zodPipe(describeMealRequestSchema)) body: DescribeMealRequest): Promise<MealAnalysis> {
    return mealAnalysisSchema.parse(await this.nutrition.describe(user, body));
  }

  /** Cardápio de hoje, já ajustado ao que foi comido. */
  @Get('nutrition/menu')
  async menu(@CurrentUser() user: AuthUser): Promise<NutritionMenu> {
    return nutritionMenuSchema.parse(await this.menus.menu(user));
  }

  @Get('nutrition/week')
  async week(@CurrentUser() user: AuthUser): Promise<NutritionWeek> {
    return nutritionWeekSchema.parse(await this.menus.week(user));
  }

  /** Desfaz uma refeição combinada com o coach. */
  @Delete('nutrition/menu-changes/:id')
  @HttpCode(204)
  resetMenuChange(@CurrentUser() user: AuthUser, @Param('id', UuidPipe) id: string): Promise<void> {
    return this.menus.reset(user, id);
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

  /** Busca na tabela de alimentos do engine. `q` vazio → primeiros itens da tabela. */
  @Get('foods')
  foods(@Query(zodPipe(foodsQuerySchema)) query: z.infer<typeof foodsQuerySchema>): Food[] {
    return this.engine.searchFoods(query.q, query.limit);
  }
}
