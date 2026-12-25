import { Controller, Get, Module } from '@nestjs/common';
import type { Exercise } from '@linesfit/contracts';
import { EngineGateway } from '../engine/engine.gateway.js';

@Controller('exercises')
export class ExercisesController {
  constructor(private readonly engine: EngineGateway) {}

  /** Onda 1: catálogo vazio. Onda 2: catálogo do engine (EXERCISES). */
  @Get()
  list(): Exercise[] {
    return this.engine.listExercises();
  }
}

@Module({ controllers: [ExercisesController] })
export class ExercisesModule {}
