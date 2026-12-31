import { describe, expect, it } from 'vitest';
import { findExercise, generateTrainingPlan, homeVersion, runCoachAgent } from '../src/index.js';
import { coachContext, interview, recordingTools } from './fixtures.js';

const NEEDS_BAR = ['pull-up', 'chin-up', 'dead-hang', 'hanging-leg-raise', 'hanging-knee-raise', 'neutral-grip-pull-up'];

describe('treino em casa', () => {
  it('todo dia de todo plano vira um treino que dá para fazer em casa, com os mesmos músculos', () => {
    for (const daysPerWeek of [2, 3, 4, 5, 6]) for (const at of ['home_dumbbells', 'bodyweight'] as const) {
      const iv = interview({ equipment: 'full_gym', daysPerWeek });
      for (const day of generateTrainingPlan(iv).content.days) {
        const home = homeVersion(day, at, iv);
        const ids = home.exercises.map((e) => e.exerciseId);
        expect(new Set(ids).size).toBe(ids.length);
        for (const id of ids) { expect(findExercise(id)!.equipment, id).toContain(at); expect(NEEDS_BAR).not.toContain(id); }
        expect(home.key).toBe(day.key);
        expect(home.exercises.length).toBeGreaterThanOrEqual(day.exercises.length - 2);
        for (const id of ids) expect(day.exercises.map((e) => findExercise(e.exerciseId)!.primary)).toContain(findExercise(id)!.primary);
      }
    }
  });

  it('respeita lesão e exercícios evitados', () => {
    const iv = interview({ equipment: 'full_gym', injuries: 'dor no joelho', avoidedExercises: ['Prancha'] });
    for (const day of generateTrainingPlan(iv).content.days) for (const e of homeVersion(day, 'bodyweight', iv).exercises) {
      expect(findExercise(e.exerciseId)!.stresses).not.toContain('knee');
      expect(e.name).not.toMatch(/Prancha/);
    }
  });

  it('coach sem IA também monta o treino de hoje', async () => {
    for (const [userText, at] of [['a academia ta fechada, faz um treino em casa pra mim hoje?', 'bodyweight'], ['quero treinar em casa hoje, tenho halteres', 'home_dumbbells']] as const) {
      const tools = recordingTools();
      const r = await runCoachAgent({ context: coachContext({ userText }), tools, llm: null });
      expect(r.mode).toBe('offline');
      const p = tools.proposals[0]!.payload;
      if (p.type !== 'today_workout') throw new Error(p.type);
      expect(p.exercises.length).toBeGreaterThan(1);
      for (const e of p.exercises) expect(findExercise(e.exerciseId)!.equipment).toContain(at);
      expect(r.messages[0]).toContain('Iniciar treino');
    }
  });
});
