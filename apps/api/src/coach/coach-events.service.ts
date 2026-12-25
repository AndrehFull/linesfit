import { type BeforeApplicationShutdown, Injectable, Logger } from '@nestjs/common';
import type { CheckIn, Meal, Workout } from '@linesfit/contracts';
import type { AuthUser } from '../common/types.js';
import { AlertsService } from './alerts.service.js';
import { CoachService } from './coach.service.js';
import { safeErrorMessage } from '../common/safe-error.js';

/**
 * Ganchos de eventos de domínio que disparam o coach (check_in, post_workout, meal_logged).
 * Rodam em segundo plano: a resposta HTTP principal não espera o LLM e nunca falha por causa do coach.
 * `drain()` aguarda as execuções pendentes (testes e shutdown).
 */
@Injectable()
export class CoachEventsService implements BeforeApplicationShutdown {
  private readonly logger = new Logger('CoachEvents');
  private readonly pending = new Set<Promise<void>>();

  constructor(private readonly coach: CoachService, private readonly alerts: AlertsService) {}

  onWorkoutCompleted(user: AuthUser, workout: Workout): void {
    this.dispatch('post_workout', async () => {
      await this.coach.run(user, 'post_workout', { event: { workout } });
      // treino novo pode revelar estagnação/RPE alto
      await this.alerts.sweep(user);
    });
  }

  onCheckIn(user: AuthUser, checkIn: CheckIn): void {
    this.dispatch('check_in', async () => {
      await this.coach.run(user, 'check_in', { event: { checkIn } });
    });
  }

  onMealLogged(user: AuthUser, meal: Meal): void {
    this.dispatch('meal_logged', async () => {
      await this.coach.run(user, 'meal_logged', { event: { meal } });
    });
  }

  /** Aguarda todas as execuções em segundo plano. */
  async drain(): Promise<void> {
    while (this.pending.size > 0) await Promise.allSettled([...this.pending]);
  }

  async beforeApplicationShutdown(): Promise<void> {
    await this.drain();
  }

  private dispatch(label: string, fn: () => Promise<void>): void {
    const task = (async () => {
      try {
        await fn();
      } catch (error) {
        this.logger.error(`coach (${label}) falhou: ${safeErrorMessage(error)}`);
      }
    })();
    this.pending.add(task);
    void task.finally(() => this.pending.delete(task));
  }
}
