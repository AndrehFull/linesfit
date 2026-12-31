import type { MealItemInput, MealType } from '@linesfit/contracts';
import { parseMealText } from '../meal-text.js';
import { addDays, normalizeText } from '../util.js';

export const MEAL_NAME: Record<MealType, string> = { breakfast: 'café da manhã', lunch: 'almoço', snack: 'lanche', dinner: 'jantar', supper: 'ceia', other: 'refeição' };

const MARKERS: Array<[RegExp, MealType]> = [
  [/\bcafe da manha\b|\b(?:no|do|meu) cafe\b|\bdesjejum\b/, 'breakfast'], [/\balmoc(?:o|ei)\b/, 'lunch'], [/\blanch(?:e|ei)\b/, 'snack'], [/\b(?:jantar|janta|jantei)\b/, 'dinner'], [/\bceia\b/, 'supper'],
];
const WHEN = /\b(?:hoje|ontem|anteontem|de manha|a noite|a tarde)\b/g;
const MEAL_PHRASE = /\b(?:(?:n?o|n?a|de|do|da|pro|meu|minha|como|para o) )*(?:cafe da manha|desjejum|almoco|lanche(?: da tarde| da manha)?|jantar|janta|ceia)\b/g;

export interface MealMessage { mealType: MealType; date: string; items: MealItemInput[]; unresolved: string[] }

/** "ontem no almoço comi 2 ovos e arroz" → refeição, sem IA. null quando a mensagem não conta uma refeição. */
export function parseMealMessage(raw: string, today: string, hour: number): MealMessage | 'several' | null {
  const text = normalizeText(raw);
  if (!/\b(?:comi|almocei|jantei|lanchei|tomei|bebi)\b/.test(text) || /\?|\bnao (?:comi|almocei|jantei|lanchei|tomei|bebi)\b/.test(text)) return null;
  const types = MARKERS.filter(([re]) => re.test(text)).map(([, type]) => type);
  if (types.length > 1) return 'several';
  const date = /\banteontem\b/.test(text) ? addDays(today, -2) : /\bontem\b/.test(text) ? addDays(today, -1) : today;
  const food = text.replace(WHEN, ' ').replace(MEAL_PHRASE, ' ').replace(/\b(?:no|do|meu) cafe\b/g, ' ').replace(/\b(?:eu )?(?:comi|almocei|jantei|lanchei|tomei|bebi)\b/, ' ')
    .replace(/\s+/g, ' ').replace(/^[\s,:;.-]+|[\s,:;.-]+$/g, '');
  const { items, unresolved } = parseMealText(food);
  if (!items.length && !types.length) return null;
  const guess: MealType = date !== today ? 'other' : hour < 11 ? 'breakfast' : hour < 15 ? 'lunch' : hour < 18 ? 'snack' : 'dinner';
  return { mealType: types[0] ?? guess, date, items, unresolved };
}
