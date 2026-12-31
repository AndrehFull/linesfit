import { Controller, Get, Module } from '@nestjs/common';
import type { TimelineDay, BodyInsights, StatusSignal, Today } from '@linesfit/contracts';
import { CurrentUser } from '../auth/decorators.js';
import { CoachModule } from '../coach/coach.module.js';
import type { AuthUser } from '../common/types.js';
import { InsightsService } from './insights.service.js';
import { TodayService } from './today.service.js';

@Controller()
export class TodayController {
  constructor(private readonly todayService: TodayService, private readonly insights: InsightsService) {}

  @Get('today')
  today(@CurrentUser() user: AuthUser): Promise<Today> {
    return this.todayService.today(user);
  }

  /** Semáforo por área (StatusSignal[]); [] sem entrevista. */
  @Get('insights/status')
  status(@CurrentUser() user: AuthUser): Promise<StatusSignal[]> {
    return this.insights.status(user);
  }

  /** Holograma: músculos, linhas de métricas e snapshots corporais. 409 sem entrevista. */
  /** Um item por dia: fotos, peso, medidas de fita e marcos. */
  @Get('insights/timeline')
  timeline(@CurrentUser() user: AuthUser): Promise<TimelineDay[]> {
    return this.insights.timeline(user);
  }

  @Get('insights/body')
  body(@CurrentUser() user: AuthUser): Promise<BodyInsights> {
    return this.insights.body(user);
  }
}

@Module({ imports: [CoachModule], controllers: [TodayController], providers: [TodayService, InsightsService] })
export class TodayModule {}
