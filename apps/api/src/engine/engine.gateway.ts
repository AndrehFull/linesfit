import { Injectable } from '@nestjs/common';
import type { Exercise, LoadSuggestion, PlanExercise, Workout } from '@linesfit/contracts';

/**
 * Ponto único de acesso ao @linesfit/engine.
 *
 * Onda 1: o engine ainda não existe em runtime, então este gateway devolve respostas neutras
 * (catálogo vazio, sem sugestões). Onda 2: importar `@linesfit/engine` aqui e delegar —
 * nenhum controller/service precisa mudar de assinatura.
 */
@Injectable()
export class EngineGateway {
  /** false enquanto o engine não estiver plugado (onda 1). */
  readonly available: boolean = false;

  listExercises(): Exercise[] {
    return [];
  }

  findExercise(_id: string): Exercise | undefined {
    return undefined;
  }

  suggestLoads(_planned: PlanExercise[], _history: Workout[]): LoadSuggestion[] {
    return [];
  }
}
