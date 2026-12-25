import { describe, expect, it } from 'vitest';
import { formatPortion, menuSlotSchema, portionUnit, type NutritionTargets } from '@linesfit/contracts';
import { buildMenu, createMockLlm, describeMeal, foodExclusions, FOODS, parseMealText, type MenuInput } from '../src/index.js';
import { MENU_FOOD_IDS, MENU_RULE_COUNT } from '../src/menu.js';

const T = (energyKcal: number, proteinGrams: number, carbohydrateGrams: number, fatGrams: number): NutritionTargets =>
  ({ energyKcal, proteinGrams, carbohydrateGrams, fatGrams, tdeeKcal: energyKcal, method: 'formula', explanation: '' });
const base: MenuInput = { date: '2026-12-25', targets: T(2700, 150, 370, 70), mealsPerDay: 4, restrictions: '', notes: [], eaten: [] };
const ids = (m: ReturnType<typeof buildMenu>) => new Set(m.slots.flatMap((s) => s.options.flatMap((o) => o.items.map((i) => i.foodId!))));
const day = (m: ReturnType<typeof buildMenu>, k: 'energyKcal' | 'proteinGrams') => m.slots.reduce((a, s) => a + (s.options[0]?.[k] ?? 0), 0);

describe('medidas caseiras', () => {
  it('converte, arredonda e concorda o plural', () => {
    const spoon = portionUnit('4 colheres de sopa', 100)!;
    expect(spoon).toMatchObject({ one: 'colher de sopa', many: 'colheres de sopa', grams: 25 });
    expect(formatPortion(spoon, 25)).toBe('1 colher de sopa');
    expect(formatPortion(spoon, 150)).toBe('6 colheres de sopa');
    expect(formatPortion(portionUnit('1 filé médio', 120)!, 180)).toBe('1½ filé médio');
    expect(formatPortion(portionUnit('1 filé médio', 120)!, 240)).toBe('2 filés médios');
    expect(portionUnit('½ unidade', 150)!.grams).toBe(300);
    expect(portionUnit('120 g', 120)).toBeNull();
  });
  it('toda a tabela tem medida e o texto volta ao mesmo valor', () => {
    for (const f of FOODS) {
      const u = portionUnit(f.household.label, f.household.grams);
      expect(u, f.id).not.toBeNull();
      const back = portionUnit(formatPortion(u!, u!.grams * 3), u!.grams * 3)!;
      expect(back.one, f.id).toBe(u!.one);
    }
  });
});

describe('buildMenu', () => {
  it('todas as regras existem na tabela', () => expect(MENU_FOOD_IDS).toHaveLength(MENU_RULE_COUNT));

  it('bate calorias e proteína do dia em perfis bem diferentes, por 14 dias', () => {
    for (const targets of [T(1500, 110, 150, 50), T(2100, 140, 250, 60), T(2700, 150, 370, 70), T(3000, 144, 461, 64)]) {
      for (const mealsPerDay of [3, 4, 5, 6]) {
        for (let d = 10; d < 24; d++) {
          const m = buildMenu({ ...base, targets, mealsPerDay, date: `2026-12-${d}` });
          const label = `${targets.energyKcal} kcal, ${mealsPerDay} refeições, dia ${d}`;
          expect(m.slots, label).toHaveLength(mealsPerDay);
          expect(Math.abs(day(m, 'energyKcal') / targets.energyKcal - 1), label).toBeLessThan(0.12);
          expect(day(m, 'proteinGrams') / targets.proteinGrams, label).toBeGreaterThan(0.85);
          for (const s of m.slots) { menuSlotSchema.parse(s); expect(s.options.length, label).toBeGreaterThanOrEqual(2); }
        }
      }
    }
  });

  it('muda com o dia e é estável no mesmo dia', () => {
    expect(buildMenu(base)).toEqual(buildMenu(base));
    const titles = new Set([1, 2, 3, 4, 5].map((d) => buildMenu({ ...base, date: `2026-12-0${d}` }).slots[1]!.options[0]!.title));
    expect(titles.size).toBeGreaterThan(1);
  });

  it('respeita restrições em todas as opções e ainda monta o dia', () => {
    const cases: Array<[string, RegExp]> = [
      ['sou vegano', /frango|carne|alcatra|tilapia|atum|peru|ovo|omelete|iogurte|leite|queijo/],
      ['vegetariana', /frango|carne|alcatra|tilapia|atum|peru/],
      ['intolerância à lactose', /iogurte|leite|queijo/],
      ['doença celíaca', /pao|macarrao|aveia/],
      ['alergia a ovo e amendoim', /ovo|omelete|amendoim/],
      ['não como peixe, gosto de frango', /tilapia|atum/],
      ['vegano, sem glúten e sem soja', /frango|carne|ovo|leite|queijo|pao|macarrao|aveia|tofu|soja/],
    ];
    for (const [text, re] of cases) {
      const m = buildMenu({ ...base, restrictions: text });
      expect([...ids(m)].filter((id) => re.test(id)), text).toEqual([]);
      for (const s of m.slots) expect(s.options.length, `${text}: ${s.key}`).toBeGreaterThan(0);
      expect(m.notes.length, text).toBeGreaterThan(0);
    }
  });

  it('nota do coach só conta quando diz o que evitar', () => {
    expect(foodExclusions('', ['Gosta de ovo no café da manhã']).size).toBe(0);
    expect(foodExclusions('', ['Alergia a leite, ovo']).has('ovo-cozido')).toBe(true);
    const mixed = foodExclusions('', ['Não gosta de peixe; aceita frango']);
    expect(mixed.has('tilapia-grelhada')).toBe(true);
    expect(mixed.has('frango-peito-grelhado')).toBe(false);
    expect(foodExclusions('nenhuma').size).toBe(0);
    expect(foodExclusions('Sem restrições').size).toBe(0);
  });

  it('o que já foi comido fecha a refeição e ajusta o resto', () => {
    const lunch = (energyKcal: number) => ({ mealType: 'lunch' as const, energyKcal, proteinGrams: 40, carbohydrateGrams: energyKcal / 8, fatGrams: 30 });
    const normal = buildMenu({ ...base, eaten: [lunch(890)] });
    const heavy = buildMenu({ ...base, eaten: [lunch(1900)] });
    expect(normal.slots[1]!.status).toBe('done');
    const dinner = (m: typeof normal) => m.slots.at(-1)!.options[0]!.energyKcal;
    expect(dinner(heavy)).toBeLessThan(dinner(normal));
    const coffee = buildMenu({ ...base, eaten: [{ mealType: 'snack', energyKcal: 2, proteinGrams: 0, carbohydrateGrams: 0, fatGrams: 0 }] });
    expect(coffee.slots[2]!.status).toBe('open');
  });
});

describe('texto livre', () => {
  const read = (t: string) => { const r = parseMealText(t); return { got: r.items.map((i) => `${i.foodId}:${i.grams}`), bad: r.unresolved }; };
  it('entende frases comuns sem IA', () => {
    expect(read('2 ovos, 1 pão francês e café')).toEqual({ got: ['ovo-cozido:100', 'pao-frances:50', 'cafe-sem-acucar:100'], bad: [] });
    expect(read('Comi 4 colheres de arroz, 1,5 concha de feijão e 120g de frango')).toEqual({ got: ['arroz-branco-cozido:100', 'feijao-carioca-cozido:210', 'frango-peito-grelhado:120'], bad: [] });
    expect(read('duas bananas e meio mamão').got).toEqual(['banana-prata:140', 'mamao-papaia:150']);
    expect(read('2 ovos mexidos')).toEqual({ got: ['omelete:110'], bad: [] });
  });
  it('não chuta medida ou alimento que não conhece', () => {
    expect(read('3 escumadeiras de arroz').bad).toHaveLength(1);
    expect(read('2 colheres de chá de arroz').bad).toHaveLength(1);
    expect(read('1 pastrami').bad).toEqual(['1 pastrami']);
  });
  it('só chama o modelo quando precisa', async () => {
    const llm = createMockLlm([{ content: JSON.stringify({ status: 'complete', items: [{ name: 'arroz branco cozido', grams: 200, portionDescription: '2 escumadeiras', confidence: 'high' }] }) }]);
    const simple = await describeMeal({ llm, text: '2 ovos e café' });
    expect(simple.usage).toBeNull();
    const ai = await describeMeal({ llm, text: '2 escumadeiras de arroz' });
    expect(ai.usage).not.toBeNull();
    expect(ai.analysis.items[0]).toMatchObject({ grams: 200, portionDescription: '8 colheres de sopa', energyKcal: 256 });
    const off = await describeMeal({ llm: null, text: '2 ovos e pastrami' });
    expect(off.analysis.items).toHaveLength(1);
    expect(off.analysis.message).toContain('pastrami');
  });
});
