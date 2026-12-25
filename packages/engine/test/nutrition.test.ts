import { describe, expect, it } from 'vitest';
import { foodSchema, nutritionTargetsSchema, type Goal } from '@linesfit/contracts';
import { FOODS, computeNutritionTargets, searchFoods } from '../src/index.js';
import { NOW, daysAgo, interview, meal, weighIn } from './fixtures.js';

describe('computeNutritionTargets (fórmula)', () => {
  it('Mifflin-St Jeor × atividade × objetivo', () => {
    // homem, 80 kg, 178 cm, 36 anos (2026−1990): BMR = 800 + 1112,5 − 180 + 5 = 1737,5; ×1,55 = 2693
    const t = computeNutritionTargets(interview({ goal: 'health' }), { progress: [], meals: [], now: NOW });
    expect(nutritionTargetsSchema.safeParse(t).success).toBe(true);
    expect(t.method).toBe('formula');
    expect(t.tdeeKcal).toBe(2693);
    expect(t.energyKcal).toBe(2693);
    expect(t.proteinGrams).toBe(128); // 1,6 g/kg
    expect(t.fatGrams).toBe(64); // 0,8 g/kg
    expect(t.carbohydrateGrams).toBe(Math.round((2693 - 128 * 4 - 64 * 9) / 4));
    expect(t.explanation).toMatch(/Mifflin/);
  });

  it('ajustes por objetivo', () => {
    const e = (goal: Goal) => computeNutritionTargets(interview({ goal }), { progress: [], meals: [], now: NOW });
    expect(e('hypertrophy').energyKcal).toBe(Math.round(2693.125 * 1.1));
    expect(e('fat_loss').energyKcal).toBe(Math.round(2693.125 * 0.8));
    expect(e('strength').energyKcal).toBe(Math.round(2693.125 * 1.05));
    const recomp = e('recomposition').energyKcal;
    expect(recomp).toBeGreaterThanOrEqual(Math.round(2693.125 * 0.95));
    expect(recomp).toBeLessThanOrEqual(2693);
    expect(e('fat_loss').proteinGrams).toBe(176); // 2,2 g/kg
    expect(e('hypertrophy').proteinGrams).toBeGreaterThanOrEqual(128);
  });

  it('mulher usa −161 e há piso de segurança', () => {
    const t = computeNutritionTargets(interview({ sex: 'female', weightKg: 45, heightCm: 150, birthYear: 1960, activityLevel: 'sedentary', goal: 'fat_loss' }), { progress: [], meals: [], now: NOW });
    expect(t.energyKcal).toBeGreaterThanOrEqual(1200);
    expect(t.explanation).toMatch(/piso/);
  });

  it('usa o peso mais recente do progresso', () => {
    const t = computeNutritionTargets(interview({ goal: 'health' }), { progress: [weighIn(daysAgo(30), 85), weighIn(daysAgo(1), 90)], meals: [], now: NOW });
    expect(t.proteinGrams).toBe(144);
  });
});

describe('computeNutritionTargets (adaptativo)', () => {
  it('≥ 14 dias de peso + refeições com boa cobertura → TDEE = ingestão − Δpeso×7700/dias', () => {
    // 21 dias comendo 2500 kcal e perdendo 0,05 kg/dia → TDEE ≈ 2500 + 0,05×7700 = 2885
    const progress = Array.from({ length: 8 }, (_, i) => weighIn(daysAgo(21 - i * 3), 82 - i * 3 * 0.05));
    const meals = Array.from({ length: 22 }, (_, i) => meal(daysAgo(21 - i), 2500));
    const t = computeNutritionTargets(interview({ goal: 'health' }), { progress, meals, now: NOW });
    expect(t.method).toBe('adaptive');
    expect(t.tdeeKcal).toBeGreaterThan(2850);
    expect(t.tdeeKcal).toBeLessThan(2920);
    expect(t.explanation).toMatch(/seus dados/);
  });

  it('cobertura ruim de refeições → volta para fórmula', () => {
    const progress = Array.from({ length: 8 }, (_, i) => weighIn(daysAgo(21 - i * 3), 82));
    const meals = Array.from({ length: 6 }, (_, i) => meal(daysAgo(i * 3), 2500));
    expect(computeNutritionTargets(interview(), { progress, meals, now: NOW }).method).toBe('formula');
  });

  it('menos de 14 dias de peso → fórmula', () => {
    const progress = Array.from({ length: 5 }, (_, i) => weighIn(daysAgo(10 - i * 2), 82));
    const meals = Array.from({ length: 11 }, (_, i) => meal(daysAgo(i), 2500));
    expect(computeNutritionTargets(interview(), { progress, meals, now: NOW }).method).toBe('formula');
  });

  it('valor adaptativo absurdo é limitado a ±25% da fórmula', () => {
    const progress = Array.from({ length: 8 }, (_, i) => weighIn(daysAgo(21 - i * 3), 80));
    const meals = Array.from({ length: 22 }, (_, i) => meal(daysAgo(21 - i), 900)); // provável sub-registro
    const t = computeNutritionTargets(interview({ goal: 'health' }), { progress, meals, now: NOW });
    expect(t.method).toBe('adaptive');
    expect(t.tdeeKcal).toBe(Math.round(2693.125 * 0.75));
    expect(t.explanation).toMatch(/limitado/);
  });
});

describe('FOODS e searchFoods', () => {
  it('~90+ alimentos válidos com ids únicos', () => {
    expect(FOODS.length).toBeGreaterThanOrEqual(90);
    expect(new Set(FOODS.map((f) => f.id)).size).toBe(FOODS.length);
    for (const f of FOODS) {
      expect(foodSchema.safeParse(f).success).toBe(true);
      expect(f.id).toMatch(/^[a-z0-9-]+$/);
      const { energyKcal, proteinGrams, carbohydrateGrams, fatGrams } = f.per100g;
      // Atwater aproximado (tolerância para fibras/álcool/arredondamentos)
      const atwater = proteinGrams * 4 + carbohydrateGrams * 4 + fatGrams * 9;
      expect(Math.abs(atwater - energyKcal), f.id).toBeLessThan(Math.max(30, energyKcal * 0.25));
    }
  });

  it('busca tolerante a acento e aliases', () => {
    expect(searchFoods('feijao')[0]?.id).toBe('feijao-carioca-cozido');
    expect(searchFoods('feijão preto')[0]?.id).toBe('feijao-preto-cozido');
    expect(searchFoods('macaxeira')[0]?.id).toBe('mandioca-cozida');
    expect(searchFoods('aipim')[0]?.id).toBe('mandioca-cozida');
    expect(searchFoods('AÇAÍ')[0]?.id).toMatch(/^acai/);
    expect(searchFoods('pao de queijo')[0]?.id).toBe('pao-de-queijo');
    expect(searchFoods('strogonoff')[0]?.id).toMatch(/^estrogonofe/);
    expect(searchFoods('pf')[0]?.id).toBe('pf-arroz-feijao-carne');
    expect(searchFoods('whey')[0]?.id).toBe('whey-protein');
    expect(searchFoods('frango grelhado')[0]?.id).toBe('frango-peito-grelhado');
    expect(searchFoods('arroz', 3)).toHaveLength(3);
    expect(searchFoods('zzzz')).toEqual([]);
    expect(searchFoods('', 5)).toHaveLength(5);
  });
});
