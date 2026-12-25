import { Module } from '@nestjs/common';
import { CoachModule } from '../coach/coach.module.js';
import { WorkoutsController } from './workouts.controller.js';
import { WorkoutsService } from './workouts.service.js';

@Module({ imports: [CoachModule], controllers: [WorkoutsController], providers: [WorkoutsService], exports: [WorkoutsService] })
export class WorkoutsModule {}
