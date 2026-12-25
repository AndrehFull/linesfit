import { mealItemFromFood, portionUnit, type Food, type MealItemInput } from '@linesfit/contracts';
import { bestFoodMatch } from './foods.js';
import { normalizeText } from './util.js';

const WORDS: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, meio: 0.5, meia: 0.5 };
const NUMBER = new RegExp(`^(\\d+/\\d+|\\d+(?:[.,]\\d+)?|(?:${Object.keys(WORDS).join('|')})(?= ))\\s*`);
const WEIGHT = /^(kg|quilos?|g|gr|gramas?|ml)\b(?: de)? */;
const MEASURE = /^((?:colher(?:es)?|concha|fatia|unidade|copo|xicara|file|bife|pedaco|pote|lata|scoop|prato|punhado|posta|gomo|ramo|escumadeira|pegador|porcao|porcoes)s?)( de (?:sopa|cha|sobremesa))?(?: (?:cheias?|rasas?|medi[oa]s?|grandes?|pequen[oa]s?))?(?: de)? +/;
/** medidas que se contam sem dizer o nome: "2 bananas", "1 café" */
const COUNTABLE = /^(unidade|ovo|fatia|file|bife|scoop|pote|lata|copo|coxa|tapioca|pedaco|espiga|gomo|xicara|posta|polpa|hamburguer)/;

const one = (w: string) => (w === 'colheres' ? 'colher' : w === 'porcoes' ? 'porcao' : w.replace(/s$/, ''));

/** só aceita nome exato (ou plural simples): em dúvida, quem decide é a IA ou o usuário */
function exactFood(name: string): Food | null {
  for (const n of [name, name.split(' ').map(one).join(' '), name.split(' ').map((w, i) => (i ? w : one(w))).join(' ')]) {
    const m = bestFoodMatch(n);
    if (m && m.score >= 95) return m.food;
  }
  return null;
}

function parsePart(part: string): MealItemInput | null {
  const num = NUMBER.exec(part);
  const count = num ? (num[1]! in WORDS ? WORDS[num[1]!]! : num[1]!.includes('/') ? Number(num[1]!.split('/')[0]) / Number(num[1]!.split('/')[1]) : Number(num[1]!.replace(',', '.'))) : null;
  let rest = num ? part.slice(num[0].length) : part;
  if (count !== null && !(count > 0 && count <= 3000)) return null;

  const weight = count !== null ? WEIGHT.exec(rest) : null;
  if (weight) {
    const food = exactFood(rest.slice(weight[0].length).trim());
    const grams = count! * (/^(kg|quilo)/.test(weight[1]!) ? 1000 : 1);
    return food && grams <= 3000 ? mealItemFromFood(food, grams) : null;
  }
  const measure = MEASURE.exec(rest);
  if (measure) rest = rest.slice(measure[0].length);
  const food = exactFood(rest.trim());
  if (!food) return null;
  const unit = portionUnit(food.household.label, food.household.grams);
  const unitName = unit ? normalizeText(unit.one) : '';
  let grams: number;
  if (measure) {
    const said = one(measure[1]!) + (measure[1]!.startsWith('colher') ? measure[2] ?? ' de sopa' : '');
    if (!unit || !(unitName === said || unitName.startsWith(`${said} `))) return null;
    grams = (count ?? 1) * unit.grams;
  } else if (count !== null) {
    if (rest.startsWith('omelete')) grams = count * food.household.grams;
    else if (unit && COUNTABLE.test(unitName)) grams = count * unit.grams;
    else return null;
  } else grams = food.household.grams;
  return grams > 0 && grams <= 3000 ? mealItemFromFood(food, grams, count === null ? 'moderate' : 'high') : null;
}

/** "2 ovos, 1 pão francês e café" → itens da tabela; o que não for certeza volta em `unresolved`. */
export function parseMealText(text: string): { items: MealItemInput[]; unresolved: string[] } {
  const items: MealItemInput[] = [];
  const unresolved: string[] = [];
  const clean = normalizeText(text.replace(/\n/g, ';')).replace(/^(?:hoje )?(?:eu )?(?:comi|almocei|jantei|tomei|bebi)\s+/, '');
  // vírgula entre números é decimal ("1,5 concha"), não separador
  for (const chunk of clean.split(/\s*(?:;|\+|,(?!\d)|\.(?!\d))\s*/).filter(Boolean)) {
    const whole = parsePart(chunk);
    if (whole) { items.push(whole); continue; }
    for (const part of chunk.split(/\s+(?:e|com|mais)\s+|^e\s+/).filter(Boolean)) {
      const item = parsePart(part);
      if (item) items.push(item);
      else unresolved.push(part);
    }
  }
  return { items: items.slice(0, 40), unresolved };
}
