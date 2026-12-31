import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { AccountModule } from './account/account.module.js';
import { ActivitiesModule } from './activities/activities.module.js';
import { AiModule } from './ai/ai.module.js';
import { AuthModule } from './auth/auth.module.js';
import { BodyModule } from './body/body.module.js';
import { StorageModule } from './storage/storage.module.js';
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
import { SchedulerModule } from './scheduler/scheduler.module.js';
import { SystemModule } from './system/system.module.js';
import { TodayModule } from './today/today.module.js';
import { WorkoutsModule } from './workouts/workouts.module.js';

/** Mesmo critério de AppConfig.schedulerEnabled: ligado, exceto SCHEDULER_ENABLED=false ou NODE_ENV=test sem 'true'. */
const schedulerEnabled = process.env.SCHEDULER_ENABLED
  ? process.env.SCHEDULER_ENABLED === 'true'
  : process.env.NODE_ENV !== 'test';

@Module({
  imports: [
    ConfigModule, DatabaseModule, AiModule, EngineModule, HistoryModule, AuthModule, PlansModule, ActivitiesModule, StorageModule, BodyModule,
    ProfileModule, ExercisesModule, WorkoutsModule, ProgressModule, CheckInsModule,
    NutritionModule, CoachModule, AccountModule, TodayModule, SchedulerModule, SystemModule,
    // Sem ScheduleModule os @Cron ficam inertes (SchedulerService.tick continua chamável).
    ...(schedulerEnabled ? [ScheduleModule.forRoot()] : []),
  ],
  controllers: [HealthController],
})
export class AppModule {}
