import { Controller, Get, Module } from '@nestjs/common';
import { NotImplementedYet } from '../common/errors.js';

/**
 * Endpoints que dependem das métricas do engine. TODO(onda 2):
 * - GET /today: HistoryService.load → computeStatusSignals, adjustDayForCheckIn, suggestLoads, streakWeeks...
 * - GET /insights/status e /insights/body: computeStatusSignals / computeMuscleStates / computeMetricLines.
 */
@Controller()
export class TodayController {
  @Get('today')
  today(): never {
    throw new NotImplementedYet('O painel de hoje');
  }

  @Get('insights/status')
  status(): never {
    throw new NotImplementedYet('O status por área');
  }

  @Get('insights/body')
  body(): never {
    throw new NotImplementedYet('Os insights corporais');
  }
}

@Module({ controllers: [TodayController] })
export class TodayModule {}
