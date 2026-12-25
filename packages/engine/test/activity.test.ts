import type { Activity } from '@linesfit/contracts';
import { describe, expect, it } from 'vitest';
import { activityBonusKcal, activityEnergyKcal, activityNote, suggestCardio, withActivityBonus, type CardioInput } from '../src/activity.js';
import { parseActivity } from '../src/coach/offline.js';
import { interview } from './fixtures.js';

const act = (date: string, over: Partial<Activity> = {}): Activity => ({
  id: crypto.randomUUID(), date, kind: 'run', minutes: 30, distanceKm: 5, intensity: 'moderate', energyKcal: 380, createdAt: `${date}T12:00:00.000Z`, ...over,
});
const SAT = '2026-12-26';

describe('gasto', () => {
  it('corrida usa a distância; sem distância usa tempo e intensidade', () => {
    expect(activityEnergyKcal({ kind: 'run', minutes: 30, distanceKm: 5, intensity: 'moderate' }, 80)).toBe(380);
    expect(activityEnergyKcal({ kind: 'treadmill', minutes: 60, distanceKm: 5, intensity: 'light' }, 80)).toBe(220);
    expect(activityEnergyKcal({ kind: 'treadmill', minutes: 15, intensity: 'light' }, 80)).toBe(50);
  });
});

describe('calorias a mais no dia', () => {
  it('corrida fora da rotina libera metade', () => expect(activityBonusKcal([act(SAT)], SAT)).toBe(190));
  it('corrida de todo sábado não soma de novo', () => {
    const past = ['2026-12-19', '2026-12-12', '2026-12-05', '2026-11-28'].map((d) => act(d));
    expect(activityBonusKcal([act(SAT), ...past], SAT)).toBe(0);
  });
  it('cardio curto, outro dia e teto', () => {
    expect(activityBonusKcal([act(SAT, { energyKcal: 60 })], SAT)).toBe(0);
    expect(activityBonusKcal([act('2026-12-25')], SAT)).toBe(0);
    expect(activityBonusKcal([act(SAT, { energyKcal: 1800 })], SAT)).toBe(400);
  });
  it('soma em calorias e carboidrato, sem mexer na proteína', () => {
    const t = { energyKcal: 2400, proteinGrams: 160, carbohydrateGrams: 280, fatGrams: 64, tdeeKcal: 2400, method: 'formula' as const, explanation: '' };
    expect(withActivityBonus(t, 200)).toMatchObject({ energyKcal: 2600, carbohydrateGrams: 330, proteinGrams: 160 });
  });
});

describe('cardio sugerido', () => {
  const upper = { focus: ['chest' as const] };
  const legs = { focus: ['quads' as const] };
  const input = (o: Partial<CardioInput> = {}, iv = {}): CardioInput => ({
    interview: { ...interview(), equipment: 'full_gym', injuries: '', hasMedicalClearance: true, experience: 'intermediate', goal: 'fat_loss', heightCm: 178, ...iv },
    day: upper, date: SAT, checkIn: null, activities: [], overTargetKcal: 0, weightKg: 80, ...o,
  });
  const check = (o = {}) => ({ id: crypto.randomUUID(), date: SAT, sleepQuality: 4, energy: 4, soreness: 2, stress: 2, painLocations: [], notes: '', createdAt: `${SAT}T10:00:00.000Z`, ...o });

  it('vem depois dos pesos e segue o objetivo', () => {
    expect(suggestCardio(input())).toMatchObject({ kind: 'treadmill', when: 'after', minutes: 20, intensity: 'moderate' });
    expect(suggestCardio(input({}, { goal: 'hypertrophy' }))).toMatchObject({ minutes: 10 });
    expect(suggestCardio(input({}, { equipment: 'bodyweight' }))?.kind).toBe('walk');
  });
  it('comeu acima: 10 min a mais, com teto e tom opcional', () => {
    const s = suggestCardio(input({ overTargetKcal: 2000 }))!;
    expect(s.minutes).toBe(30);
    expect(s.reason).toContain('opcional');
    expect(suggestCardio(input({ overTargetKcal: 2000, weightKg: 58 }))?.minutes).toBe(20); // IMC baixo: não aumenta
  });
  it('perna é leve; para massa, dia de perna fica sem', () => {
    expect(suggestCardio(input({ day: legs }))).toMatchObject({ minutes: 15, intensity: 'light' });
    expect(suggestCardio(input({ day: legs }, { goal: 'hypertrophy' }))).toBeNull();
  });
  it('não sugere com dor, noite ruim, sem liberação, já feito ou semana completa', () => {
    expect(suggestCardio(input({ checkIn: check({ painLocations: ['knee'] }) }))).toBeNull();
    expect(suggestCardio(input({ checkIn: check({ sleepQuality: 1, energy: 2 }) }))).toBeNull();
    expect(suggestCardio(input({}, { hasMedicalClearance: false }))).toBeNull();
    expect(suggestCardio(input({ activities: [act(SAT)] }))).toBeNull();
    expect(suggestCardio(input({ activities: [act('2026-12-24', { minutes: 130 })] }))).toBeNull();
  });
  it('avisa quando correu forte antes da perna', () => {
    const hard = [act('2026-12-25', { intensity: 'hard' })];
    expect(activityNote(legs, hard, SAT)).toContain('ontem');
    expect(activityNote(upper, hard, SAT)).toBeNull();
    expect(activityNote(legs, [act('2026-12-25')], SAT)).toBeNull();
  });
});

describe('texto livre no coach offline', () => {
  it.each([
    ['Corri 5 km em 30 min hoje', { kind: 'run', minutes: 30, distanceKm: 5, date: SAT, intensity: 'moderate' }],
    ['fiz 20 minutos de esteira leve ontem', { kind: 'treadmill', minutes: 20, date: '2026-12-25', intensity: 'light' }],
    ['pedalei 1h30min', { kind: 'bike', minutes: 90 }],
    ['corri 1 hora', { kind: 'run', minutes: 60 }],
  ])('%s', (text, expected) => expect(parseActivity(text, SAT)?.payload?.payload).toMatchObject({ type: 'log_activity', ...expected }));
  it('sem tempo pergunta; pergunta ou negação não vira registro', () => {
    expect(parseActivity('corri 5 km', SAT)).toEqual({ payload: null });
    expect(parseActivity('posso fazer esteira hoje?', SAT)).toBeNull();
    expect(parseActivity('não corri hoje', SAT)).toBeNull();
  });
});
