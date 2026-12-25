import { mealItemFromFood, portionUnit, type Food, type Meal, type MealItemInput, type MealOption, type MealType, type MenuSlot, type NutritionTargets } from '@linesfit/contracts';
import { FOODS, findFood } from './foods.js';
import { clamp, dayNumber, normalizeText } from './util.js';

/**
 * Cardápio do dia, sem IA: combinações brasileiras comuns, com as porções ajustadas (em medidas
 * caseiras inteiras ou meias) para bater a parte de cada refeição nas metas. O que já foi comido
 * hoje muda o tamanho das próximas refeições.
 */
export interface MenuInput {
  date: string;
  targets: NutritionTargets;
  mealsPerDay: number;
  /** texto livre da entrevista; o que for citado é evitado */
  restrictions: string;
  /** notas do coach; só as que dizem o que evitar contam */
  notes: string[];
  eaten: Pick<Meal, 'mealType' | 'energyKcal' | 'proteinGrams' | 'carbohydrateGrams' | 'fatGrams'>[];
}

type Tag = 'meat' | 'red' | 'pork' | 'chicken' | 'fish' | 'egg' | 'dairy' | 'gluten' | 'nuts' | 'peanut' | 'soy';
/** [nome curto, mínimo, máximo, início, passo] na medida caseira do alimento */
type FoodRule = { short: string; range: [number, number, number, number]; tags?: Tag[]; side?: true };

const RULES: Record<string, FoodRule> = {
  'arroz-branco-cozido': { short: 'arroz', range: [2, 12, 4, 1] },
  'arroz-integral-cozido': { short: 'arroz integral', range: [2, 12, 4, 1] },
  'feijao-carioca-cozido': { short: 'feijão', range: [0.5, 2, 1, 0.5] },
  'feijao-preto-cozido': { short: 'feijão preto', range: [0.5, 2, 1, 0.5] },
  'lentilha-cozida': { short: 'lentilha', range: [0.5, 2, 1, 0.5] },
  'grao-de-bico-cozido': { short: 'grão-de-bico', range: [2, 8, 4, 1] },
  'macarrao-cozido': { short: 'macarrão', range: [0.5, 1.5, 1, 0.5], tags: ['gluten'] },
  'batata-inglesa-cozida': { short: 'batata', range: [1, 4, 2, 0.5] },
  'batata-doce-cozida': { short: 'batata-doce', range: [0.5, 3, 1, 0.5] },
  'mandioca-cozida': { short: 'mandioca', range: [1, 4, 2, 1] },
  'cuscuz-milho': { short: 'cuscuz', range: [0.5, 2, 1, 0.5] },
  tapioca: { short: 'tapioca', range: [0.5, 2, 1, 0.5] },
  'pao-frances': { short: 'pão francês', range: [0.5, 2, 1, 0.5], tags: ['gluten'] },
  'pao-forma-integral': { short: 'pão integral', range: [1, 4, 2, 1], tags: ['gluten'] },
  'aveia-flocos': { short: 'aveia', range: [1, 5, 2, 1], tags: ['gluten'] },
  'frango-peito-grelhado': { short: 'frango', range: [1, 2, 1, 0.5], tags: ['meat', 'chicken'] },
  'frango-desfiado': { short: 'frango desfiado', range: [2, 6, 3, 1], tags: ['meat', 'chicken'] },
  'carne-moida-refogada': { short: 'carne moída', range: [2, 7, 4, 1], tags: ['meat', 'red'] },
  'alcatra-grelhada': { short: 'alcatra', range: [1, 2, 1, 0.5], tags: ['meat', 'red'] },
  'tilapia-grelhada': { short: 'tilápia', range: [1, 2, 1, 0.5], tags: ['fish'] },
  'atum-lata': { short: 'atum', range: [0.5, 1.5, 1, 0.5], tags: ['fish'] },
  'peito-peru': { short: 'peito de peru', range: [2, 5, 3, 1], tags: ['meat'] },
  'ovo-cozido': { short: 'ovos', range: [1, 3, 2, 1], tags: ['egg'] },
  omelete: { short: 'omelete', range: [2, 4, 2, 1], tags: ['egg'] },
  tofu: { short: 'tofu', range: [2, 6, 3, 1], tags: ['soy'] },
  'proteina-soja-hidratada': { short: 'proteína de soja', range: [3, 9, 5, 1], tags: ['soy'] },
  'iogurte-natural': { short: 'iogurte', range: [1, 2, 1, 1], tags: ['dairy'] },
  'leite-integral': { short: 'leite', range: [1, 1.5, 1, 0.5], tags: ['dairy'] },
  'queijo-minas-frescal': { short: 'queijo minas', range: [1, 2, 1, 1], tags: ['dairy'] },
  'queijo-mussarela': { short: 'muçarela', range: [1, 3, 2, 1], tags: ['dairy'] },
  'queijo-cottage': { short: 'cottage', range: [1, 5, 2, 1], tags: ['dairy'] },
  'pasta-amendoim': { short: 'pasta de amendoim', range: [1, 2, 1, 1], tags: ['peanut'] },
  'castanha-para': { short: 'castanhas', range: [1, 3, 2, 1], tags: ['nuts'] },
  'castanha-caju': { short: 'castanhas', range: [0.5, 1, 1, 0.5], tags: ['nuts'] },
  'banana-prata': { short: 'banana', range: [1, 2, 1, 1] },
  maca: { short: 'maçã', range: [1, 1, 1, 1] },
  'mamao-papaia': { short: 'mamão', range: [0.5, 1, 0.5, 0.5] },
  'laranja-pera': { short: 'laranja', range: [1, 2, 1, 1] },
  morango: { short: 'morango', range: [10, 10, 10, 1] },
  alface: { short: 'salada', range: [1, 1, 1, 1], side: true },
  tomate: { short: 'tomate', range: [1, 1, 1, 1], side: true },
  'cenoura-crua': { short: 'cenoura', range: [1, 1, 1, 1], side: true },
  'brocolis-cozido': { short: 'brócolis', range: [3, 6, 4, 1], side: true },
  'couve-refogada': { short: 'couve', range: [2, 4, 2, 1], side: true },
  'azeite-oliva': { short: 'azeite', range: [0.5, 1.5, 0.5, 0.5], side: true },
  'cafe-sem-acucar': { short: 'café', range: [1, 1, 1, 1], side: true },
};

/** Cada parte lista alternativas em ordem de preferência; "?" = pode faltar. */
const BEEF = 'carne-moida-refogada|frango-desfiado|proteina-soja-hidratada|ovo-cozido|grao-de-bico-cozido';
const CHICKEN = 'frango-peito-grelhado|alcatra-grelhada|proteina-soja-hidratada|tofu|ovo-cozido|grao-de-bico-cozido';
const FISH = 'tilapia-grelhada|frango-peito-grelhado|tofu|ovo-cozido|grao-de-bico-cozido';
const STEAK = 'alcatra-grelhada|frango-peito-grelhado|tofu|ovo-cozido|grao-de-bico-cozido';
const RICE = 'arroz-branco-cozido|batata-inglesa-cozida';
const BEANS = 'feijao-carioca-cozido|lentilha-cozida';
const LUNCH = [
  [RICE, BEANS, CHICKEN, '?alface', '?tomate', '?azeite-oliva'],
  ['arroz-integral-cozido|batata-doce-cozida', 'feijao-preto-cozido|grao-de-bico-cozido', BEEF, '?brocolis-cozido', '?azeite-oliva'],
  ['macarrao-cozido|mandioca-cozida', BEEF, '?alface', '?tomate', '?azeite-oliva'],
  [RICE, 'lentilha-cozida|feijao-carioca-cozido', STEAK, '?cenoura-crua', '?azeite-oliva'],
  [RICE, BEANS, 'ovo-cozido|tofu|frango-desfiado', '?couve-refogada', '?tomate'],
];
const DINNER = [
  [RICE, BEANS, FISH, '?alface', '?azeite-oliva'],
  ['batata-doce-cozida|mandioca-cozida', CHICKEN, '?brocolis-cozido', '?azeite-oliva'],
  ['mandioca-cozida|batata-inglesa-cozida', STEAK, '?alface', '?tomate', '?azeite-oliva'],
  ['pao-forma-integral|cuscuz-milho', 'omelete|tofu|frango-desfiado', '?queijo-minas-frescal', '?tomate', '?maca'],
  ['macarrao-cozido|batata-inglesa-cozida', 'atum-lata|frango-desfiado|grao-de-bico-cozido', '?tomate', '?azeite-oliva'],
];
const TEMPLATES: Record<string, string[][]> = {
  breakfast: [
    ['pao-frances|cuscuz-milho', 'ovo-cozido|tofu|frango-desfiado', '?queijo-minas-frescal', '?banana-prata|maca', '?cafe-sem-acucar'],
    ['tapioca|cuscuz-milho', 'queijo-minas-frescal|pasta-amendoim|frango-desfiado', '?ovo-cozido|tofu', '?mamao-papaia', '?cafe-sem-acucar'],
    ['iogurte-natural', 'aveia-flocos|banana-prata', '?banana-prata', '?pasta-amendoim|castanha-caju'],
    ['cuscuz-milho|batata-doce-cozida', 'ovo-cozido|tofu|frango-desfiado', '?laranja-pera', '?cafe-sem-acucar'],
    ['aveia-flocos|tapioca', 'banana-prata|maca', 'pasta-amendoim|castanha-caju', '?leite-integral'],
  ],
  lunch: LUNCH,
  dinner: DINNER,
  snack: [
    ['iogurte-natural', '?aveia-flocos', 'banana-prata|maca'],
    ['pao-forma-integral|tapioca', 'peito-peru|frango-desfiado|ovo-cozido|tofu', '?queijo-mussarela', '?maca'],
    ['banana-prata|maca', 'pasta-amendoim|castanha-caju', '?aveia-flocos', '?leite-integral'],
    ['tapioca|cuscuz-milho', 'frango-desfiado|ovo-cozido|tofu', '?laranja-pera'],
    ['maca|banana-prata', 'ovo-cozido|tofu|castanha-caju'],
  ],
  supper: [
    ['iogurte-natural', 'morango|maca', '?castanha-para'],
    ['leite-integral', 'aveia-flocos|banana-prata'],
    ['maca|banana-prata', 'castanha-caju|pasta-amendoim|ovo-cozido'],
    ['pao-forma-integral|tapioca', 'queijo-cottage|ovo-cozido|tofu', '?tomate'],
  ],
};

const SLOTS: Record<number, Array<[MealType, number]>> = {
  1: [['lunch', 1]],
  2: [['lunch', 0.55], ['dinner', 0.45]],
  3: [['breakfast', 0.28], ['lunch', 0.4], ['dinner', 0.32]],
  4: [['breakfast', 0.24], ['lunch', 0.33], ['snack', 0.15], ['dinner', 0.28]],
  5: [['breakfast', 0.22], ['lunch', 0.3], ['snack', 0.14], ['dinner', 0.25], ['supper', 0.09]],
  6: [['breakfast', 0.2], ['snack', 0.1], ['lunch', 0.28], ['snack', 0.12], ['dinner', 0.22], ['supper', 0.08]],
};

/* ------------------------------ restrições ------------------------------ */

const NEGATIVE = /\b(nao|sem|nunca|evit\w*|alerg\w*|intoler\w*|odei\w*|detest\w*|restri\w*|proibid\w*)\b/;
const POSITIVE = /\b(gost\w*|ador\w*|amo|ama|prefir\w*|prefer\w*|aceit\w*|pode|posso|come|como)\b/;
const GENERIC = new Set('sem acucar de do da em com e no na lata agua cozido cozida grelhado grelhada refogado refogada desfiado desfiada natural integral branco branca preto preta simples doce frescal flocos hidratada hidratado crua cru oliva media prata pera forma peito pasta'.split(' '));
const GROUPS: Array<[RegExp, Tag[]]> = [
  [/\bvegan/, ['meat', 'fish', 'egg', 'dairy']],
  [/\bvegetarian/, ['meat', 'fish']],
  [/\b(lactose|laticinio|leite|derivados? do leite)/, ['dairy']],
  [/\b(gluten|celiac|trigo)/, ['gluten']],
  [/\bovos?\b/, ['egg']],
  [/\b(peixe|frutos do mar|pescado)/, ['fish']],
  [/\bcarnes? vermelhas?/, ['red']],
  [/\b(porco|suin[oa])/, ['pork']],
  [/\bcarnes?\b(?! vermelha| de porco| suina| moida)/, ['meat']],
  [/\bcarnes? moidas?/, ['red']],
  [/\b(frango|aves?|galinha)\b/, ['chicken']],
  [/\b(castanha|noz|nozes|oleaginosa)/, ['nuts', 'peanut']],
  [/\bamendoim/, ['peanut']],
  [/\bsoja/, ['soy']],
];

/** Separa o que deve ser evitado. Na dúvida evita: errar para o lado de tirar um alimento é seguro. */
function avoidedClauses(text: string, startsNegative: boolean): string[] {
  const out: string[] = [];
  for (const sentence of normalizeText(text.replace(/\n/g, '.')).split(/[.;]|\b(?:mas|porem)\b/)) {
    let negative = startsNegative;
    for (const clause of sentence.split(',')) {
      const neg = NEGATIVE.test(clause);
      if (neg) negative = true;
      else if (POSITIVE.test(clause)) negative = false;
      if (negative || /\b(vegan|vegetarian)/.test(clause)) out.push(clause);
    }
  }
  return out;
}

export function foodExclusions(restrictions: string, notes: string[] = []): Set<string> {
  const clauses = [...avoidedClauses(restrictions, true), ...notes.flatMap((n) => avoidedClauses(n, false))];
  const tags = new Set<Tag>();
  const words = new Set<string>();
  for (const c of clauses) {
    for (const [re, ts] of GROUPS) if (re.test(c)) ts.forEach((t) => tags.add(t));
    for (const w of c.split(/[^a-z]+/)) for (const v of [w, w.replace(/s$/, '')]) if (v.length >= 3 && !GENERIC.has(v)) words.add(v);
  }
  const out = new Set<string>();
  for (const id of Object.keys(RULES)) {
    const food = findFood(id)!;
    const named = normalizeText(food.name).split(/[^a-z]+/).some((w) => words.has(w)) || food.aliases.some((a) => words.has(normalizeText(a)));
    if (named || RULES[id]!.tags?.some((t) => tags.has(t))) out.add(id);
  }
  return out;
}

/* ------------------------------- porções ------------------------------- */

interface Macros { energyKcal: number; proteinGrams: number; carbohydrateGrams: number; fatGrams: number }
interface Part { food: Food; unit: number; rule: FoodRule; count: number }

const KEYS = ['energyKcal', 'proteinGrams', 'carbohydrateGrams', 'fatGrams'] as const;
const sum = (xs: Macros[]): Macros => xs.reduce<Macros>((a, x) => ({
  energyKcal: a.energyKcal + x.energyKcal, proteinGrams: a.proteinGrams + x.proteinGrams,
  carbohydrateGrams: a.carbohydrateGrams + x.carbohydrateGrams, fatGrams: a.fatGrams + x.fatGrams,
}), { energyKcal: 0, proteinGrams: 0, carbohydrateGrams: 0, fatGrams: 0 });

function cost(parts: Part[], goal: Macros): number {
  let total = 0;
  for (const k of KEYS) {
    const value = parts.reduce((a, p) => a + (p.food.per100g[k] * p.unit * p.count) / 100, 0);
    const diff = (value - goal[k]) / Math.max(goal[k], 1);
    // proteína a mais incomoda menos que a menos
    const weight = k === 'energyKcal' ? 5 : k === 'proteinGrams' ? (diff < 0 ? 5 : 1.2) : 0.6;
    total += weight * diff * diff;
  }
  return total;
}

/** Descida por passos inteiros da medida caseira, mexendo em um ou dois itens por vez. */
function fit(parts: Part[], goal: Macros): number {
  let best = cost(parts, goal);
  const moves = parts.flatMap((p) => [p.rule.range[3], -p.rule.range[3]].map((d) => ({ p, d })));
  const ok = (p: Part) => p.count >= p.rule.range[0] && p.count <= p.rule.range[1];
  for (let i = 0; i < 40; i++) {
    let pick: Array<{ p: Part; d: number }> | null = null;
    for (const a of moves) {
      for (const b of [null, ...moves]) {
        if (b && b.p === a.p) continue;
        a.p.count += a.d;
        if (b) b.p.count += b.d;
        if (ok(a.p) && (!b || ok(b.p))) {
          const c = cost(parts, goal);
          if (c < best - 1e-9) { best = c; pick = b ? [a, b] : [a]; }
        }
        a.p.count -= a.d;
        if (b) b.p.count -= b.d;
      }
    }
    if (!pick) break;
    for (const m of pick) m.p.count += m.d;
  }
  return best;
}

function titleOf(parts: Part[]): string {
  const main = [...new Set(parts.filter((p) => !p.rule.side).map((p) => p.rule.short))].slice(0, 3);
  const text = main.length > 1 ? `${main.slice(0, -1).join(', ')} e ${main.at(-1)}` : main[0] ?? '';
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function buildOptions(type: MealType, goal: Macros, banned: Set<string>, rotation: number): MealOption[] {
  const seen = new Set<string>();
  const built: Array<{ option: MealOption; cost: number; good: boolean }> = [];
  for (const template of TEMPLATES[type] ?? []) {
    const parts: Part[] = [];
    let valid = true;
    for (const spec of template) {
      const optional = spec.startsWith('?');
      const id = spec.replace('?', '').split('|').find((x) => !banned.has(x) && !parts.some((p) => p.food.id === x));
      if (!id) { if (optional) continue; valid = false; break; }
      const food = findFood(id)!;
      const rule = RULES[id]!;
      parts.push({ food, rule, unit: portionUnit(food.household.label, food.household.grams)!.grams, count: rule.range[2] });
    }
    const id = parts.map((p) => p.food.id).join('+');
    if (!valid || !parts.length || seen.has(id)) continue;
    seen.add(id);
    const c = fit(parts, goal);
    const items: MealItemInput[] = parts.map((p) => mealItemFromFood(p.food, p.unit * p.count));
    const t = sum(items);
    built.push({
      cost: c,
      good: Math.abs(t.energyKcal - goal.energyKcal) <= goal.energyKcal * 0.12 && t.proteinGrams >= goal.proteinGrams * 0.8,
      option: {
        id, title: titleOf(parts), items, energyKcal: Math.round(t.energyKcal), proteinGrams: Math.round(t.proteinGrams),
        carbohydrateGrams: Math.round(t.carbohydrateGrams), fatGrams: Math.round(t.fatGrams),
      },
    });
  }
  // varia por dia entre as que batem a meta; as demais só completam a lista
  const good = built.filter((b) => b.good);
  const turn = good.length ? rotation % good.length : 0;
  const rest = built.filter((b) => !b.good).sort((a, b) => a.cost - b.cost);
  return [...good.slice(turn), ...good.slice(0, turn), ...rest].slice(0, 4).map((b) => b.option);
}

const proteinOf = (o: MealOption | undefined): string | undefined =>
  o?.items.reduce((a, b) => (b.proteinGrams > a.proteinGrams ? b : a)).foodId;

export function buildMenu(input: MenuInput): { slots: MenuSlot[]; notes: string[] } {
  const { targets } = input;
  const banned = foodExclusions(input.restrictions, input.notes);
  const plan = SLOTS[clamp(Math.round(input.mealsPerDay), 1, 6)]!;
  const target: Macros = { energyKcal: targets.energyKcal, proteinGrams: targets.proteinGrams, carbohydrateGrams: targets.carbohydrateGrams, fatGrams: targets.fatGrams };

  // um cafezinho não "fecha" o lanche: precisa de um terço do previsto
  const logged = new Map<MealType, number>();
  for (const m of input.eaten) logged.set(m.mealType, (logged.get(m.mealType) ?? 0) + m.energyKcal);
  const slots = plan.map(([mealType, share], i) => {
    const left = logged.get(mealType) ?? 0;
    const done = left >= target.energyKcal * share * 0.33;
    if (done) logged.set(mealType, left - target.energyKcal * share);
    return { key: `${mealType}-${i}`, mealType, share, done };
  });

  const eaten = sum(input.eaten);
  const openShare = slots.filter((s) => !s.done).reduce((a, s) => a + s.share, 0);
  // compensa o que já foi comido, sem virar jejum nem exagero
  const scale = (k: (typeof KEYS)[number]) => clamp((target[k] - eaten[k]) / Math.max(target[k] * openShare, 1), 0.65, 1.25);
  const factor = { energyKcal: scale('energyKcal'), proteinGrams: scale('proteinGrams'), carbohydrateGrams: scale('carbohydrateGrams'), fatGrams: scale('fatGrams') };

  const day = dayNumber(input.date);
  let previousProtein: string | undefined;
  const out: MenuSlot[] = slots.map((s, i) => {
    if (s.done) return { key: s.key, mealType: s.mealType, status: 'done', options: [] };
    const goal = Object.fromEntries(KEYS.map((k) => [k, target[k] * s.share * factor[k]])) as unknown as Macros;
    let options = buildOptions(s.mealType, goal, banned, day + i);
    // almoço e jantar com proteínas diferentes quando houver escolha
    const other = options.findIndex((o) => proteinOf(o) !== previousProtein);
    if (previousProtein && other > 0) options = [options[other]!, ...options.filter((_, n) => n !== other)];
    if (s.mealType === 'lunch' || s.mealType === 'dinner') previousProtein = proteinOf(options[0]);
    return { key: s.key, mealType: s.mealType, status: 'open', options };
  });

  const notes: string[] = [];
  if (banned.size) {
    const names = [...new Set([...banned].map((id) => RULES[id]!.short))];
    notes.push(`Pelo que você contou, deixei de fora: ${names.slice(0, 6).join(', ')}${names.length > 6 ? ' e outros' : ''}.`);
  }
  const all = normalizeText(`${input.restrictions} ${input.notes.join(' ')}`);
  if (/\balerg|\bceliac/.test(all)) notes.push('Você citou alergia: confira sempre rótulos e preparo.');
  if (/\b(diabet|renal|rins?\b|hipertens|gestan|gravid|bariatric)/.test(all)) notes.push('Você citou uma condição de saúde: confirme este cardápio com médico ou nutricionista.');
  return { slots: out, notes };
}

/** usado nos testes: toda regra precisa existir na tabela e ter medida caseira */
export const MENU_FOOD_IDS = Object.keys(RULES).filter((id) => FOODS.some((f) => f.id === id));
export const MENU_RULE_COUNT = Object.keys(RULES).length;
