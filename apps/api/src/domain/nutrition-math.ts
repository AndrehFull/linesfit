import type { NutritionDay } from '@linesfit/contracts';
import { round1 } from '../common/time.js';

type Totals = NutritionDay['totals'];

export function sumTotals(items: Array<{ energyKcal: number; proteinGrams: number; carbohydrateGrams: number; fatGrams: number }>): Totals {
  const t = items.reduce(
    (acc, i) => ({
      energyKcal: acc.energyKcal + i.energyKcal,
      proteinGrams: acc.proteinGrams + i.proteinGrams,
      carbohydrateGrams: acc.carbohydrateGrams + i.carbohydrateGrams,
      fatGrams: acc.fatGrams + i.fatGrams,
    }),
    { energyKcal: 0, proteinGrams: 0, carbohydrateGrams: 0, fatGrams: 0 },
  );
  return { energyKcal: round1(t.energyKcal), proteinGrams: round1(t.proteinGrams), carbohydrateGrams: round1(t.carbohydrateGrams), fatGrams: round1(t.fatGrams) };
}
