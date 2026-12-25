import { Module } from '@nestjs/common';
import { CoachModule } from '../coach/coach.module.js';
import { SchedulerService } from './scheduler.service.js';

@Module({ imports: [CoachModule], providers: [SchedulerService], exports: [SchedulerService] })
export class SchedulerModule {}
