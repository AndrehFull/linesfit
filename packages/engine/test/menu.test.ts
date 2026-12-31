import { describe, expect, it } from 'vitest';
import { formatPortion, menuSlotSchema, portionUnit, type NutritionTargets } from '@linesfit/contracts';
import { buildMenu, createMockLlm, draftMenuChange, isFoodAvoided, describeMeal, foodExclusions, FOODS, parseMealText, type MenuInput } from '../src/index.js';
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

describe('mudanças combinadas com o coach', () => {
  const today = '2026-12-25';
  const input = (extra: Partial<MenuInput> = {}) => (date: string): MenuInput => ({ ...base, ...extra, date });
  const draft = (r: Parameters<typeof draftMenuChange>[0], extra: Partial<MenuInput> = {}) => draftMenuChange(r, today, input(extra));
  const ok = (r: ReturnType<typeof draft>) => { if (!r.ok) throw new Error(r.error); return r; };

  it('ajusta as quantidades livres à meta e respeita as que ele escolheu', () => {
    const d = ok(draft({ changes: [{ mealType: 'dinner', date: '2026-12-27', title: 'Omelete com pão', foods: [{ name: 'omelete' }, { name: 'pão francês' }, { name: 'queijo minas' }, { name: 'banana prata' }] }] }));
    const [m] = d.meals;
    expect(Math.abs(m!.kcal / m!.goalKcal - 1)).toBeLessThan(0.25);
    expect(m!.before).toBeTruthy();
    const f = ok(draft({ changes: [{ mealType: 'breakfast', date: null, title: 'Ovos e pão', foods: [{ name: 'ovo cozido', grams: 150 }, { name: 'pão francês' }] }] }));
    expect(f.payload.changes[0]!.items[0]).toMatchObject({ foodId: 'ovo-cozido', grams: 150, fixed: true });
    expect(f.payload.changes[0]!.items[1]!.fixed).toBe(false);
  });

  it('a troca do dia vale mais que a de sempre, e some quando vira restrição', () => {
    const change = (date: string | null, name: string) => ({ ...ok(draft({ changes: [{ mealType: 'dinner', date, title: name, foods: [{ name }] }] })).payload.changes[0]!, id: `${date}` });
    const custom = [change(null, 'omelete'), change('2026-12-26', 'macarrão cozido')];
    const dinner = (date: string, extra = {}) => buildMenu({ ...base, date, custom, ...extra }).slots.find((s) => s.mealType === 'dinner')!;
    expect(dinner('2026-12-26')).toMatchObject({ custom: { scope: 'day' } });
    expect(dinner('2026-12-26').options[0]!.title).toBe('macarrão cozido');
    expect(dinner('2026-12-27')).toMatchObject({ custom: { scope: 'always' } });
    expect(dinner('2026-12-27').options.length).toBeGreaterThan(1);
    expect(dinner('2026-12-27', { restrictions: 'alergia a ovo' }).custom).toBeUndefined();
    menuSlotSchema.shape.options.parse(dinner('2026-12-27').options);
  });

  it('a mesma refeição não muda de tamanho a cada leitura', () => {
    const c = ok(draft({ changes: [{ mealType: 'lunch', date: null, title: 'Lasanha', foods: [{ name: 'lasanha da casa', estimate: { grams: 300, energyKcal: 450, proteinGrams: 25, carbohydrateGrams: 40, fatGrams: 20 } }, { name: 'arroz branco' }] }] })).payload.changes[0]!;
    const o = buildMenu({ ...base, date: '2026-12-26', custom: [{ ...c, id: 'x' }] }).slots.find((s) => s.mealType === 'lunch')!.options[0]!;
    expect(o.energyKcal).toBe(c.energyKcal);
  });

  it('recusa o que não dá para fazer, com o motivo', () => {
    const err = (r: Parameters<typeof draft>[0], extra = {}) => { const d = draft(r, extra); return d.ok ? null : d.error; };
    const one = (mealType: 'dinner' | 'supper', date: string | null, name = 'omelete') => ({ changes: [{ mealType, date, title: 'x1', foods: [{ name }] }] });
    expect(err(one('dinner', '2026-12-24'))).toContain('entre hoje');
    expect(err(one('supper', null))).toContain('não tem supper');
    expect(err({ ...one('supper', null), mealsPerDay: 5 })).toBeNull();
    expect(err(one('dinner', null, 'zzqx prato'))).toContain('estimate');
    expect(err(one('dinner', null, 'filé de tilápia'), { restrictions: 'não como peixe' })).toContain('evita');
    expect(err({ resets: [{ mealType: null, date: null }] })).toContain('automático');
    expect(err({ mealsPerDay: 4 })).toContain('já tem 4');
    expect(err({})).toContain('nada para mudar');
    expect(err(one('dinner', today), { eaten: [{ mealType: 'dinner', energyKcal: 800, proteinGrams: 40, carbohydrateGrams: 80, fatGrams: 20 }] })).toContain('já registrou');
  });

  it('restrição também vale para alimento fora do cardápio automático', () => {
    expect(isFoodAvoided({ name: 'Salmão grelhado' }, 'não como peixe')).toBe(true);
    expect(isFoodAvoided({ name: 'Whey protein' }, 'intolerância a lactose')).toBe(true);
    expect(isFoodAvoided({ name: 'Leite de coco' }, 'sem lactose')).toBe(false);
    expect(isFoodAvoided({ name: 'Pizza' }, 'celíaco')).toBe(true);
    expect(isFoodAvoided({ name: 'Arroz' }, 'não como peixe')).toBe(false);
  });
});
