import { Module } from '@nestjs/common';
import { CoachEventsService } from './coach-events.service.js';
import { CoachToolsFactory } from './coach-tools.factory.js';
import { CoachController } from './coach.controller.js';
import { CoachService } from './coach.service.js';

@Module({
  controllers: [CoachController],
  providers: [CoachService, CoachEventsService, CoachToolsFactory],
  exports: [CoachService, CoachEventsService, CoachToolsFactory],
})
export class CoachModule {}
