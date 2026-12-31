import { describe, expect, it } from 'vitest';
import { MUSCLE_GROUPS, equipmentSchema, exerciseSchema } from '@linesfit/contracts';
import { EXERCISES, alternativesFor, findExercise, searchExercises } from '../src/index.js';
import { interview } from './fixtures.js';

describe('catálogo de exercícios', () => {
  it('tem ~70+ exercícios válidos no schema', () => {
    expect(EXERCISES.length).toBeGreaterThanOrEqual(70);
    for (const e of EXERCISES) expect(exerciseSchema.safeParse(e).success).toBe(true);
  });

  it('ids únicos, kebab-case e sem acentos', () => {
    const ids = EXERCISES.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it('cobre todos os músculos em todos os equipamentos', () => {
    for (const eq of equipmentSchema.options) {
      for (const m of MUSCLE_GROUPS) {
        expect(EXERCISES.some((e) => e.primary === m && e.equipment.includes(eq)), `${m} @ ${eq}`).toBe(true);
      }
    }
  });

  it('loadStep coerente: peso corporal 0, compostos 2–2.5, isolados 1–2', () => {
    for (const e of EXERCISES) {
      expect(e.cues.length).toBeGreaterThanOrEqual(2);
      expect(e.cues.length).toBeLessThanOrEqual(3);
      if (e.loadStepKg === 0) continue;
      if (e.kind === 'compound') expect([1, 2, 2.5]).toContain(e.loadStepKg);
      else expect([1, 2]).toContain(e.loadStepKg);
    }
    expect(findExercise('push-up')?.loadStepKg).toBe(0);
    expect(findExercise('barbell-bench-press')?.loadStepKg).toBe(2.5);
  });

  it('findExercise e busca tolerante a acentos', () => {
    expect(findExercise('barbell-bench-press')?.name).toBe('Supino reto com barra');
    expect(findExercise('nope')).toBeUndefined();
    expect(searchExercises('elevacao lateral')[0]?.id).toBe('lateral-raise');
    expect(searchExercises('ELEVAÇÃO LATERAL')[0]?.id).toBe('lateral-raise');
    expect(searchExercises('supino').length).toBeGreaterThan(3);
    expect(searchExercises('bench press').some((e) => e.id === 'barbell-bench-press')).toBe(true);
    expect(searchExercises('xyzxyz')).toEqual([]);
  });

  it('acha pelos nomes usados na academia, com nomes únicos', () => {
    const first: Record<string, string> = {
      'leg press 180': 'horizontal-leg-press', 'leg press 180°': 'horizontal-leg-press', 'leg 45': 'leg-press', 'peck deck': 'pec-deck', voador: 'pec-deck', 'cadeira abdutora': 'hip-abduction-machine',
      'cadeira adutora': 'hip-adduction-machine', 'triceps corda': 'rope-triceps-pushdown', stiff: 'stiff-leg-deadlift', 'supino smith': 'smith-bench-press', 'remada cavalinho': 't-bar-row',
      'banco scott': 'preacher-curl', 'desenvolvimento arnold': 'arnold-press', 'terra sumo': 'sumo-deadlift', passada: 'walking-lunge',
    };
    for (const [q, id] of Object.entries(first)) expect(searchExercises(q)[0]?.id, q).toBe(id);
    expect(new Set(EXERCISES.map((e) => e.name)).size).toBe(EXERCISES.length);
  });

  it('alternativas: mesmo músculo, equipamento compatível, sem evitados, preferindo outras articulações', () => {
    const iv = interview({ equipment: 'home_dumbbells', avoidedExercises: ['Flexão de braço'] });
    const alts = alternativesFor('barbell-bench-press', iv);
    expect(alts.length).toBeGreaterThan(0);
    for (const a of alts) {
      expect(a.primary).toBe('chest');
      expect(a.equipment).toContain('home_dumbbells');
      expect(a.id).not.toBe('push-up');
    }
    const first = alts[0]!;
    const original = findExercise('barbell-bench-press')!;
    const overlap = (ids: string[]) => ids.filter((s) => original.stresses.includes(s as never)).length;
    expect(overlap(first.stresses)).toBeLessThanOrEqual(Math.min(...alts.map((a) => overlap(a.stresses))));
    expect(alternativesFor('unknown', iv)).toEqual([]);
  });
});
