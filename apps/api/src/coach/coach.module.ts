import { Module } from '@nestjs/common';
import { ProfileModule } from '../profile/profile.module.js';
import { AlertsService } from './alerts.service.js';
import { CoachEventsService } from './coach-events.service.js';
import { CoachToolsFactory } from './coach-tools.factory.js';
import { CoachController } from './coach.controller.js';
import { CoachService } from './coach.service.js';

@Module({
  imports: [ProfileModule],
  controllers: [CoachController],
  providers: [CoachService, CoachEventsService, CoachToolsFactory, AlertsService],
  exports: [CoachService, CoachEventsService, CoachToolsFactory, AlertsService],
})
export class CoachModule {}
