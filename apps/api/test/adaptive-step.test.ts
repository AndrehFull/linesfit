import { describe, expect, it } from 'vitest';
import type { NutritionTargets } from '@linesfit/contracts';
import { limitAdaptiveStep } from '../src/plans/plans.service.js';

const t = (energyKcal: number): NutritionTargets => ({
  energyKcal, proteinGrams: 160, fatGrams: 64, carbohydrateGrams: Math.round((energyKcal - 640 - 576) / 4),
  tdeeKcal: 2400, method: 'adaptive', explanation: 'x',
});

describe('limitAdaptiveStep', () => {
  it('limita cortes e aumentos a 150 kcal e mantém os macros coerentes', () => {
    const down = limitAdaptiveStep(t(2291), t(1935), 1700);
    expect(down.energyKcal).toBe(2141);
    expect(Math.abs(down.proteinGrams * 4 + down.fatGrams * 9 + down.carbohydrateGrams * 4 - down.energyKcal)).toBeLessThanOrEqual(2);
    expect(down.explanation).toContain('2141');
    expect(limitAdaptiveStep(t(2000), t(2600), 1700).energyKcal).toBe(2150);
  });
  it('não altera mudanças pequenas', () => {
    expect(limitAdaptiveStep(t(2000), t(2100), 1700)).toEqual(t(2100));
  });
  it('respeita o piso de segurança', () => {
    expect(limitAdaptiveStep(t(1500), t(1900), 1750).energyKcal).toBe(1750);
  });
});
