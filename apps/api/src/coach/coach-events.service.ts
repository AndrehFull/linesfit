import { Injectable, Logger } from '@nestjs/common';
import type { CheckIn, Meal, Workout } from '@linesfit/contracts';
import type { AuthUser } from '../common/types.js';

/**
 * Ganchos de eventos de domínio que disparam o coach (gatilhos check_in, post_workout, meal_logged).
 *
 * Onda 1: no-op (registrado apenas em debug). Onda 2: montar CoachContext e chamar
 * engine.runCoachAgent em background (sem bloquear a resposta HTTP), salvando em coach_messages.
 * Os services de domínio já chamam estes métodos nos pontos certos.
 */
@Injectable()
export class CoachEventsService {
  private readonly logger = new Logger('CoachEvents');

  onWorkoutCompleted(_user: AuthUser, workout: Workout): void {
    this.logger.debug(`post_workout pendente (onda 2) workout=${workout.id}`);
  }

  onCheckIn(_user: AuthUser, checkIn: CheckIn): void {
    this.logger.debug(`check_in pendente (onda 2) checkIn=${checkIn.id}`);
  }

  onMealLogged(_user: AuthUser, meal: Meal): void {
    this.logger.debug(`meal_logged pendente (onda 2) meal=${meal.id}`);
  }
}
