import { describe, expect, it } from 'vitest';
import { adjustDayForCheckIn, findExercise, lastPerformance, suggestLoads } from '../src/index.js';
import type { PlanDay } from '@linesfit/contracts';
import { NOW, checkIn, daysAgo, pe, workout } from './fixtures.js';

describe('suggestLoads (progressão dupla)', () => {
  const bench = pe('barbell-bench-press', 3, 8, 10);

  it('sem histórico → carga null e pede a primeira sessão', () => {
    const [s] = suggestLoads([bench], [], NOW);
    expect(s!.loadKg).toBeNull();
    expect(s!.reason).toMatch(/Primeira vez/i);
    expect(s!.reason).toMatch(/RPE ~7/);
    expect(s!.lastPerformance).toBeNull();
    expect(s!.repTarget).toBe(8);
  });

  it('topo da faixa em todas as séries com RPE ≤ 8 → +loadStep (2,5 kg composto)', () => {
    const w = workout(daysAgo(2), { 'barbell-bench-press': [{ load: 60, reps: 10, rpe: 8 }, { load: 60, reps: 10, rpe: 8 }, { load: 60, reps: 10, rpe: 7 }] });
    const [s] = suggestLoads([bench], [w], NOW);
    expect(s!.loadKg).toBe(62.5);
    expect(s!.repTarget).toBe(8);
    expect(s!.lastPerformance).toBe('60 kg × 10, 10, 10');
  });

  it('isolado sobe ~1 kg (loadStep do catálogo)', () => {
    const lat = pe('lateral-raise', 3, 10, 15);
    const w = workout(daysAgo(2), { 'lateral-raise': [{ load: 8, reps: 15 }, { load: 8, reps: 15 }, { load: 8, reps: 15 }] });
    expect(suggestLoads([lat], [w], NOW)[0]!.loadKg).toBe(8 + findExercise('lateral-raise')!.loadStepKg);
  });

  it('topo com RPE alto → mantém', () => {
    const w = workout(daysAgo(2), { 'barbell-bench-press': [{ load: 60, reps: 10, rpe: 9.5 }, { load: 60, reps: 10, rpe: 9 }, { load: 60, reps: 10, rpe: 10 }] });
    const [s] = suggestLoads([bench], [w], NOW);
    expect(s!.loadKg).toBe(60);
    expect(s!.reason).toMatch(/no limite/);
  });

  it('dentro da faixa → mantém e busca +1 rep', () => {
    const w = workout(daysAgo(2), { 'barbell-bench-press': [{ load: 52, reps: 10 }, { load: 52, reps: 10 }, { load: 52, reps: 9 }] });
    const [s] = suggestLoads([bench], [w], NOW);
    expect(s!.loadKg).toBe(52);
    expect(s!.repTarget).toBe(10);
    expect(s!.lastPerformance).toBe('52 kg × 10, 10, 9');
  });

  it('falhou a faixa mínima em 2 sessões → −5%', () => {
    const w1 = workout(daysAgo(5), { 'barbell-bench-press': [{ load: 80, reps: 7 }, { load: 80, reps: 6 }] });
    const w2 = workout(daysAgo(2), { 'barbell-bench-press': [{ load: 80, reps: 6 }, { load: 80, reps: 6 }] });
    const [s] = suggestLoads([bench], [w2, w1], NOW);
    expect(s!.loadKg).toBe(75); // 80 × 0,95 = 76 → arredondado ao incremento de 2,5 kg
    expect(s!.reason).toMatch(/75 kg/);
  });

  it('−5% nunca é anulado pelo arredondamento (12 kg com passo de 2 kg → 10 kg)', () => {
    const fly = pe('cable-crossover', 3, 10, 15);
    const w1 = workout(daysAgo(5), { 'cable-crossover': [{ load: 12, reps: 9 }, { load: 12, reps: 8 }] });
    const w2 = workout(daysAgo(2), { 'cable-crossover': [{ load: 12, reps: 9 }, { load: 12, reps: 8 }] });
    expect(suggestLoads([fly], [w1, w2], NOW)[0]!.loadKg).toBe(10);
  });

  it('pausa longa → recomeça mais leve (≥ 14 dias: −10%; ≥ 28: −20%)', () => {
    const w = workout(daysAgo(16), { 'barbell-bench-press': [{ load: 80, reps: 8 }, { load: 80, reps: 8 }] });
    const [s] = suggestLoads([bench], [w], NOW);
    expect(s!.loadKg).toBe(72.5);
    expect(s!.reason).toMatch(/16 dias sem este exercício/);
    const old = workout(daysAgo(30), { 'barbell-bench-press': [{ load: 80, reps: 8 }] });
    expect(suggestLoads([bench], [old], NOW)[0]!.loadKg).toBe(65);
    // sem pausa, nada muda
    expect(suggestLoads([bench], [workout(daysAgo(6), { 'barbell-bench-press': [{ load: 80, reps: 8 }] })], NOW)[0]!.loadKg).toBe(80);
  });

  it('falhou só 1 sessão → mantém', () => {
    const w1 = workout(daysAgo(5), { 'barbell-bench-press': [{ load: 80, reps: 8 }, { load: 80, reps: 8 }] });
    const w2 = workout(daysAgo(2), { 'barbell-bench-press': [{ load: 80, reps: 6 }, { load: 80, reps: 6 }] });
    expect(suggestLoads([bench], [w1, w2], NOW)[0]!.loadKg).toBe(80);
  });

  it('ignora treinos em andamento e usa a sessão mais recente', () => {
    const done = workout(daysAgo(3), { 'barbell-bench-press': [{ load: 60, reps: 9 }] });
    const inProgress = workout(daysAgo(0), { 'barbell-bench-press': [{ load: 100, reps: 10 }] }, { status: 'in_progress', completedAt: null });
    expect(suggestLoads([bench], [inProgress, done], NOW)[0]!.loadKg).toBe(60);
  });

  it('peso corporal progride por reps', () => {
    const push = pe('push-up', 3, 8, 15);
    const w = workout(daysAgo(2), { 'push-up': [{ load: null, reps: 12 }, { load: null, reps: 11 }] });
    const [s] = suggestLoads([push], [w], NOW);
    expect(s!.loadKg).toBeNull();
    expect(s!.repTarget).toBe(12);
    expect(s!.lastPerformance).toBe('peso corporal × 12, 11');
  });

  it('lastPerformance com cargas diferentes', () => {
    const w = workout(daysAgo(2), { 'barbell-bench-press': [{ load: 50, reps: 10 }, { load: 52.5, reps: 8 }, { load: 52.5, reps: 7 }] });
    expect(lastPerformance('barbell-bench-press', [w])).toBe('50 kg × 10, 52,5 kg × 8, 7');
    expect(lastPerformance('squat', [w])).toBeNull();
  });
});

describe('adjustDayForCheckIn', () => {
  const day: PlanDay = {
    key: 'A', name: 'Superior', focus: ['chest', 'back', 'shoulders'],
    exercises: [pe('barbell-bench-press', 4), pe('seated-cable-row', 3), pe('overhead-press', 3), pe('lateral-raise', 3)],
  };

  it('sem check-in ou check-in normal → sem mudança', () => {
    expect(adjustDayForCheckIn(day, null)).toEqual({ day, note: null });
    expect(adjustDayForCheckIn(day, checkIn('2026-12-23'))).toEqual({ day, note: null });
  });

  it('dor no ombro → troca/remove exercícios que estressam o ombro', () => {
    const { day: out, note } = adjustDayForCheckIn(day, checkIn('2026-12-23', { painLocations: ['shoulder'] }));
    expect(note).toMatch(/ombro/);
    expect(note).toMatch(/profissional/);
    for (const e of out.exercises) expect(findExercise(e.exerciseId)!.stresses).not.toContain('shoulder');
    expect(out.exercises.some((e) => e.exerciseId === 'seated-cable-row')).toBe(true);
    expect(day.exercises[0]!.exerciseId).toBe('barbell-bench-press'); // sem mutação
  });

  it('dor em local sem exercícios afetados → sem mudança', () => {
    const r = adjustDayForCheckIn(day, checkIn('2026-12-23', { painLocations: ['ankle'] }));
    expect(r.note).toBeNull();
  });

  it('sono ≤ 2 e energia ≤ 2 → −1 série por exercício', () => {
    const { day: out, note } = adjustDayForCheckIn(day, checkIn('2026-12-23', { sleepQuality: 2, energy: 1 }));
    expect(note).toMatch(/Sono e energia/);
    out.exercises.forEach((e, i) => expect(e.sets).toBe(Math.max(1, day.exercises[i]!.sets - 1)));
  });

  it('apenas sono ruim (energia ok) → sem mudança', () => {
    expect(adjustDayForCheckIn(day, checkIn('2026-12-23', { sleepQuality: 1, energy: 4 })).note).toBeNull();
  });
});
