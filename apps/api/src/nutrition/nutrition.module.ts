import { Module } from '@nestjs/common';
import { CoachModule } from '../coach/coach.module.js';
import { NutritionController } from './nutrition.controller.js';
import { NutritionService } from './nutrition.service.js';

@Module({ imports: [CoachModule], controllers: [NutritionController], providers: [NutritionService], exports: [NutritionService] })
export class NutritionModule {}
