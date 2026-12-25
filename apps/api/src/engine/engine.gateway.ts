import { Injectable } from '@nestjs/common';
import type { Exercise, Food, LoadSuggestion, PlanExercise, Workout } from '@linesfit/contracts';
import { EXERCISES, findExercise, searchFoods, suggestLoads } from '@linesfit/engine';

/**
 * Acesso ao catálogo/progressão do @linesfit/engine usado por controllers simples.
 * (Funções puras de métricas/coach são importadas direto de '@linesfit/engine' nos services.)
 */
@Injectable()
export class EngineGateway {
  readonly available: boolean = true;

  listExercises(): Exercise[] {
    return [...EXERCISES];
  }

  findExercise(id: string): Exercise | undefined {
    return findExercise(id);
  }

  suggestLoads(planned: PlanExercise[], history: Workout[], now = new Date()): LoadSuggestion[] {
    return suggestLoads(planned, history, now);
  }

  searchFoods(query: string, limit = 20): Food[] {
    return searchFoods(query, limit);
  }
}
