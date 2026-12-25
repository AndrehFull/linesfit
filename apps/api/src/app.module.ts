import { Module } from '@nestjs/common';
import { AccountModule } from './account/account.module.js';
import { AuthModule } from './auth/auth.module.js';
import { CheckInsModule } from './checkins/checkins.module.js';
import { CoachModule } from './coach/coach.module.js';
import { ConfigModule } from './config/config.module.js';
import { DatabaseModule } from './database/database.module.js';
import { EngineModule } from './engine/engine.module.js';
import { ExercisesModule } from './exercises/exercises.controller.js';
import { HealthController } from './health.controller.js';
import { HistoryModule } from './history/history.module.js';
import { NutritionModule } from './nutrition/nutrition.module.js';
import { PlansModule } from './plans/plans.module.js';
import { ProfileModule } from './profile/profile.module.js';
import { ProgressModule } from './progress/progress.module.js';
import { TodayModule } from './today/today.module.js';
import { WorkoutsModule } from './workouts/workouts.module.js';

/**
 * Onda 2: adicionar ScheduleModule.forRoot() (@nestjs/schedule) para briefing diário,
 * revisão semanal e varredura de alertas (coach_alerts com dedupe_key).
 */
@Module({
  imports: [
    ConfigModule, DatabaseModule, EngineModule, HistoryModule, AuthModule,
    ProfileModule, ExercisesModule, PlansModule, WorkoutsModule, ProgressModule, CheckInsModule,
    NutritionModule, CoachModule, AccountModule, TodayModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
