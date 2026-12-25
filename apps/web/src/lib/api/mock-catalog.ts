import type { Exercise, Food, PlanDay, TrainingPlanContent } from '@linesfit/contracts';

/* ---------------------------- utilitários ---------------------------- */

/** PRNG determinístico (mulberry32). */
export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** UUID v4 que funciona também fora de contexto seguro (http em IP da LAN). */
export function uuid(rand: () => number = Math.random): string {
  const h = '0123456789abcdef';
  let s = '';
  for (let i = 0; i < 36; i++) {
    if (i === 8 || i === 13 || i === 18 || i === 23) s += '-';
    else if (i === 14) s += '4';
    else if (i === 19) s += h[(Math.floor(rand() * 16) & 0x3) | 0x8];
    else s += h[Math.floor(rand() * 16)];
  }
  return s;
}

/* ---------------------------- exercícios ---------------------------- */

type Ex = Omit<Exercise, 'cues'> & { cues?: string[] };
const ex = (e: Ex): Exercise => ({ cues: [], ...e });

export const EXERCISES: Exercise[] = [
  ex({ id: 'bench_press', name: 'Supino reto com barra', primary: 'chest', secondary: ['triceps', 'shoulders'], equipment: ['full_gym'], kind: 'compound', loadStepKg: 2.5, stresses: ['shoulder', 'elbow'], cues: ['Escápulas encaixadas', 'Barra desce até a linha do mamilo', 'Pés firmes no chão'] }),
  ex({ id: 'incline_db_press', name: 'Supino inclinado com halteres', primary: 'chest', secondary: ['shoulders', 'triceps'], equipment: ['full_gym', 'home_dumbbells'], kind: 'compound', loadStepKg: 2, stresses: ['shoulder'], cues: ['Banco a 30°', 'Cotovelos a 45° do tronco'] }),
  ex({ id: 'incline_bench_press', name: 'Supino inclinado com barra', primary: 'chest', secondary: ['shoulders', 'triceps'], equipment: ['full_gym'], kind: 'compound', loadStepKg: 2.5, stresses: ['shoulder'], cues: ['Banco a 30°'] }),
  ex({ id: 'machine_fly', name: 'Crucifixo na máquina', primary: 'chest', secondary: [], equipment: ['full_gym'], kind: 'isolation', loadStepKg: 2.5, stresses: ['shoulder'], cues: ['Leve flexão dos cotovelos', 'Controle a volta'] }),
  ex({ id: 'push_up', name: 'Flexão de braços', primary: 'chest', secondary: ['triceps', 'shoulders', 'core'], equipment: ['bodyweight', 'home_dumbbells', 'full_gym'], kind: 'compound', loadStepKg: 0, stresses: ['shoulder', 'wrist'], cues: ['Corpo em prancha'] }),
  ex({ id: 'db_shoulder_press', name: 'Desenvolvimento com halteres', primary: 'shoulders', secondary: ['triceps'], equipment: ['full_gym', 'home_dumbbells'], kind: 'compound', loadStepKg: 2, stresses: ['shoulder', 'elbow'], cues: ['Não arqueie a lombar'] }),
  ex({ id: 'landmine_press', name: 'Desenvolvimento landmine', primary: 'shoulders', secondary: ['chest', 'triceps'], equipment: ['full_gym'], kind: 'compound', loadStepKg: 2.5, stresses: ['shoulder'], cues: ['Trajetória em arco, mais amigável ao ombro'] }),
  ex({ id: 'lateral_raise', name: 'Elevação lateral', primary: 'shoulders', secondary: [], equipment: ['full_gym', 'home_dumbbells'], kind: 'isolation', loadStepKg: 1, stresses: ['shoulder'], cues: ['Suba até a linha dos ombros'] }),
  ex({ id: 'face_pull', name: 'Face pull', primary: 'shoulders', secondary: ['back'], equipment: ['full_gym'], kind: 'isolation', loadStepKg: 2.5, stresses: ['shoulder'], cues: ['Puxe em direção à testa', 'Rotação externa no final'] }),
  ex({ id: 'triceps_rope', name: 'Tríceps na corda', primary: 'triceps', secondary: [], equipment: ['full_gym'], kind: 'isolation', loadStepKg: 2.5, stresses: ['elbow'], cues: ['Cotovelos colados ao corpo'] }),
  ex({ id: 'overhead_triceps', name: 'Tríceps francês com halter', primary: 'triceps', secondary: [], equipment: ['full_gym', 'home_dumbbells'], kind: 'isolation', loadStepKg: 2, stresses: ['elbow', 'shoulder'], cues: [] }),
  ex({ id: 'lat_pulldown', name: 'Puxada alta', primary: 'back', secondary: ['biceps'], equipment: ['full_gym'], kind: 'compound', loadStepKg: 2.5, stresses: ['shoulder', 'elbow'], cues: ['Peito para cima', 'Puxe com os cotovelos'] }),
  ex({ id: 'barbell_row', name: 'Remada curvada com barra', primary: 'back', secondary: ['biceps', 'forearms'], equipment: ['full_gym'], kind: 'compound', loadStepKg: 2.5, stresses: ['lower_back'], cues: ['Tronco a ~45°', 'Coluna neutra'] }),
  ex({ id: 'seated_row', name: 'Remada baixa', primary: 'back', secondary: ['biceps'], equipment: ['full_gym'], kind: 'compound', loadStepKg: 2.5, stresses: [], cues: [] }),
  ex({ id: 'one_arm_db_row', name: 'Remada unilateral com halter', primary: 'back', secondary: ['biceps', 'forearms'], equipment: ['full_gym', 'home_dumbbells'], kind: 'compound', loadStepKg: 2, stresses: ['lower_back'], cues: [] }),
  ex({ id: 'barbell_curl', name: 'Rosca direta', primary: 'biceps', secondary: ['forearms'], equipment: ['full_gym'], kind: 'isolation', loadStepKg: 1, stresses: ['elbow', 'wrist'], cues: ['Sem balançar o tronco'] }),
  ex({ id: 'hammer_curl', name: 'Rosca martelo', primary: 'biceps', secondary: ['forearms'], equipment: ['full_gym', 'home_dumbbells'], kind: 'isolation', loadStepKg: 1, stresses: ['elbow'], cues: [] }),
  ex({ id: 'back_squat', name: 'Agachamento livre', primary: 'quads', secondary: ['glutes', 'core'], equipment: ['full_gym'], kind: 'compound', loadStepKg: 2.5, stresses: ['knee', 'hip', 'lower_back'], cues: ['Joelhos na direção dos pés', 'Profundidade com coluna neutra'] }),
  ex({ id: 'leg_press', name: 'Leg press 45°', primary: 'quads', secondary: ['glutes'], equipment: ['full_gym'], kind: 'compound', loadStepKg: 5, stresses: ['knee'], cues: [] }),
  ex({ id: 'goblet_squat', name: 'Agachamento goblet', primary: 'quads', secondary: ['glutes', 'core'], equipment: ['full_gym', 'home_dumbbells'], kind: 'compound', loadStepKg: 2, stresses: ['knee'], cues: [] }),
  ex({ id: 'leg_extension', name: 'Cadeira extensora', primary: 'quads', secondary: [], equipment: ['full_gym'], kind: 'isolation', loadStepKg: 2.5, stresses: ['knee'], cues: [] }),
  ex({ id: 'romanian_deadlift', name: 'Stiff com barra', primary: 'hamstrings', secondary: ['glutes', 'back'], equipment: ['full_gym'], kind: 'compound', loadStepKg: 2.5, stresses: ['lower_back', 'hip'], cues: ['Quadril para trás', 'Barra rente às pernas'] }),
  ex({ id: 'leg_curl', name: 'Mesa flexora', primary: 'hamstrings', secondary: [], equipment: ['full_gym'], kind: 'isolation', loadStepKg: 2.5, stresses: ['knee'], cues: [] }),
  ex({ id: 'hip_thrust', name: 'Elevação pélvica', primary: 'glutes', secondary: ['hamstrings'], equipment: ['full_gym', 'home_dumbbells', 'bodyweight'], kind: 'compound', loadStepKg: 5, stresses: ['hip'], cues: [] }),
  ex({ id: 'standing_calf', name: 'Panturrilha em pé', primary: 'calves', secondary: [], equipment: ['full_gym', 'home_dumbbells', 'bodyweight'], kind: 'isolation', loadStepKg: 5, stresses: ['ankle'], cues: ['Pausa no alongamento'] }),
  ex({ id: 'cable_crunch', name: 'Abdominal na polia', primary: 'core', secondary: [], equipment: ['full_gym'], kind: 'isolation', loadStepKg: 2.5, stresses: [], cues: [] }),
  ex({ id: 'plank', name: 'Prancha (segundos ÷ 2)', primary: 'core', secondary: [], equipment: ['bodyweight', 'home_dumbbells', 'full_gym'], kind: 'isolation', loadStepKg: 0, stresses: ['lower_back'], cues: [] }),
  ex({ id: 'bulgarian_split_squat', name: 'Agachamento búlgaro', primary: 'quads', secondary: ['glutes'], equipment: ['full_gym', 'home_dumbbells', 'bodyweight'], kind: 'compound', loadStepKg: 2, stresses: ['knee', 'hip'], cues: [] }),
  ex({ id: 'farmer_walk', name: 'Caminhada do fazendeiro', primary: 'forearms', secondary: ['core'], equipment: ['full_gym', 'home_dumbbells'], kind: 'compound', loadStepKg: 2, stresses: ['wrist'], cues: [] }),
];

export const EXERCISE_BY_ID = new Map(EXERCISES.map((e) => [e.id, e]));

const pe = (exerciseId: string, sets: number, repMin: number, repMax: number, restSeconds: number, notes?: string) => {
  const e = EXERCISE_BY_ID.get(exerciseId);
  return { exerciseId, name: e?.name ?? exerciseId, sets, repMin, repMax, restSeconds, ...(notes ? { notes } : {}) };
};

export function abcPlanContent(variant: 'v1' | 'v2' = 'v2'): TrainingPlanContent {
  const days: PlanDay[] = [
    {
      key: 'A', name: 'Peito, ombros e tríceps', focus: ['chest', 'shoulders', 'triceps'],
      exercises: [
        pe('bench_press', 4, 6, 10, 120, 'Principal do dia'),
        pe(variant === 'v1' ? 'incline_bench_press' : 'incline_db_press', 3, 8, 12, 90),
        pe('db_shoulder_press', 3, 8, 12, 90),
        pe('lateral_raise', 3, 12, 15, 60),
        pe('machine_fly', 2, 12, 15, 60),
        pe('triceps_rope', 3, 10, 12, 60),
      ],
    },
    {
      key: 'B', name: 'Costas e bíceps', focus: ['back', 'biceps', 'forearms'],
      exercises: [
        pe('lat_pulldown', 4, 8, 12, 90),
        pe('barbell_row', 3, 6, 10, 120),
        pe('seated_row', 3, 10, 12, 75),
        pe('face_pull', 2, 12, 15, 60),
        pe('barbell_curl', 3, 8, 12, 60),
        pe('hammer_curl', 2, 10, 12, 60),
      ],
    },
    {
      key: 'C', name: 'Pernas e core', focus: ['quads', 'hamstrings', 'glutes', 'calves', 'core'],
      exercises: [
        pe('back_squat', 4, 6, 10, 150, 'Aqueça com 2 séries leves'),
        pe('leg_press', 3, 10, 12, 90),
        pe('romanian_deadlift', 3, 8, 10, 120),
        pe('leg_curl', 3, 10, 12, 60),
        pe('standing_calf', 4, 10, 15, 60),
        pe('cable_crunch', 3, 12, 15, 60),
      ],
    },
  ];
  return { name: 'Hipertrofia ABC', split: 'ABC', weeks: 6, days, deload: false };
}

export function homePlanContent(): TrainingPlanContent {
  return {
    name: 'Hipertrofia em casa AB', split: 'AB', weeks: 6, deload: false,
    days: [
      { key: 'A', name: 'Superiores', focus: ['chest', 'back', 'shoulders', 'biceps', 'triceps'], exercises: [
        pe('push_up', 4, 8, 15, 90), pe('one_arm_db_row', 4, 8, 12, 90), pe('db_shoulder_press', 3, 8, 12, 90),
        pe('lateral_raise', 3, 12, 15, 60), pe('hammer_curl', 3, 10, 12, 60), pe('overhead_triceps', 3, 10, 12, 60),
      ] },
      { key: 'B', name: 'Inferiores e core', focus: ['quads', 'glutes', 'hamstrings', 'calves', 'core'], exercises: [
        pe('goblet_squat', 4, 8, 12, 90), pe('bulgarian_split_squat', 3, 8, 12, 90), pe('hip_thrust', 3, 10, 15, 75),
        pe('standing_calf', 4, 12, 20, 45), pe('plank', 3, 20, 40, 45),
      ] },
    ],
  };
}

/* ---------------------------- alimentos ---------------------------- */

const f = (id: string, name: string, aliases: string[], kcal: number, p: number, c: number, fat: number, label: string, grams: number): Food => ({
  id, name, aliases, per100g: { energyKcal: kcal, proteinGrams: p, carbohydrateGrams: c, fatGrams: fat }, household: { label, grams },
});

/** Valores aproximados por 100 g (base TACO), para o modo mock. */
export const FOODS: Food[] = [
  f('arroz_branco', 'Arroz branco cozido', ['arroz'], 128, 2.5, 28.1, 0.2, '4 colheres de sopa', 100),
  f('arroz_integral', 'Arroz integral cozido', ['arroz integral'], 124, 2.6, 25.8, 1, '4 colheres de sopa', 100),
  f('feijao_carioca', 'Feijão carioca cozido', ['feijão'], 76, 4.8, 13.6, 0.5, '1 concha média', 86),
  f('feijao_preto', 'Feijão preto cozido', ['feijão preto'], 77, 4.5, 14, 0.5, '1 concha média', 86),
  f('frango_grelhado', 'Peito de frango grelhado', ['frango', 'filé de frango'], 159, 32, 0, 2.5, '1 filé médio', 120),
  f('patinho_moido', 'Patinho moído refogado', ['carne moída', 'patinho'], 219, 35.9, 0, 7.3, '3 colheres de sopa', 90),
  f('alcatra', 'Alcatra grelhada', ['bife', 'carne'], 241, 31.9, 0, 11.6, '1 bife médio', 120),
  f('tilapia', 'Tilápia grelhada', ['peixe'], 128, 26.2, 0, 2.7, '1 filé', 120),
  f('salmao', 'Salmão grelhado', ['peixe'], 229, 23.9, 0, 14.6, '1 posta', 120),
  f('ovo_cozido', 'Ovo cozido', ['ovo'], 146, 13.3, 0.6, 9.5, '1 unidade', 50),
  f('ovo_mexido', 'Ovo mexido', ['omelete'], 167, 11.6, 1.2, 12.6, '2 ovos', 100),
  f('pao_frances', 'Pão francês', ['pão', 'pãozinho'], 300, 8, 58.6, 3.1, '1 unidade', 50),
  f('pao_integral', 'Pão de forma integral', ['pão integral'], 253, 9.4, 49.9, 3.7, '2 fatias', 50),
  f('tapioca', 'Tapioca (goma hidratada)', ['beiju'], 240, 0, 60, 0, '1 tapioca média', 60),
  f('cuscuz', 'Cuscuz de milho cozido', ['cuscuz nordestino'], 113, 2.2, 25.3, 0.7, '1 fatia', 120),
  f('batata_doce', 'Batata-doce cozida', ['batata doce'], 77, 0.6, 18.4, 0.1, '1 unidade média', 150),
  f('batata_inglesa', 'Batata inglesa cozida', ['batata'], 52, 1.2, 11.9, 0, '1 unidade média', 140),
  f('mandioca', 'Mandioca cozida', ['aipim', 'macaxeira'], 125, 0.6, 30.1, 0.3, '2 pedaços', 100),
  f('macarrao', 'Macarrão cozido', ['massa', 'espaguete'], 102, 3.4, 19.9, 1.2, '1 pegador', 110),
  f('aveia', 'Aveia em flocos', ['aveia'], 394, 13.9, 66.6, 8.5, '2 colheres de sopa', 30),
  f('granola', 'Granola', [], 421, 10, 67, 13, '3 colheres de sopa', 40),
  f('banana', 'Banana prata', ['banana'], 98, 1.3, 26, 0.1, '1 unidade', 70),
  f('maca', 'Maçã', [], 56, 0.3, 15.2, 0, '1 unidade', 130),
  f('mamao', 'Mamão papaia', ['mamão'], 40, 0.5, 10.4, 0.1, '1/2 unidade', 160),
  f('laranja', 'Laranja pera', [], 37, 1, 8.9, 0.1, '1 unidade', 140),
  f('abacate', 'Abacate', [], 96, 1.2, 6, 8.4, '2 colheres de sopa', 60),
  f('acai', 'Açaí (polpa com guaraná)', ['açaí na tigela'], 110, 0.7, 21.5, 3.9, '1 tigela pequena', 200),
  f('iogurte_natural', 'Iogurte natural integral', ['iogurte'], 51, 4.1, 1.9, 3, '1 pote', 170),
  f('iogurte_grego', 'Iogurte grego zero', ['grego'], 60, 9, 4, 0.5, '1 pote', 100),
  f('leite_desnatado', 'Leite desnatado', ['leite'], 35, 3.4, 4.9, 0.1, '1 copo', 200),
  f('queijo_minas', 'Queijo minas frescal', ['queijo branco'], 264, 17.4, 3.2, 20.2, '1 fatia', 30),
  f('requeijao', 'Requeijão cremoso light', ['requeijão'], 180, 10, 3, 14, '1 colher de sopa', 30),
  f('peito_peru', 'Peito de peru', ['peru'], 106, 18, 3, 2.3, '3 fatias', 45),
  f('whey', 'Whey protein concentrado', ['proteína', 'whey'], 400, 78, 8, 6, '1 scoop', 30),
  f('pasta_amendoim', 'Pasta de amendoim integral', ['amendoim'], 588, 25, 20, 50, '1 colher de sopa', 15),
  f('castanha_para', 'Castanha-do-pará', ['castanha'], 643, 14.5, 15.1, 63.5, '3 unidades', 12),
  f('azeite', 'Azeite de oliva', ['azeite'], 884, 0, 0, 100, '1 colher de sopa', 13),
  f('salada_folhas', 'Salada de folhas', ['alface', 'salada'], 15, 1.3, 2.4, 0.2, '1 prato de sobremesa', 60),
  f('tomate', 'Tomate', [], 15, 1.1, 3.1, 0.2, '1 unidade', 100),
  f('brocolis', 'Brócolis cozido', [], 25, 2.1, 4.4, 0.5, '3 ramos', 60),
  f('farofa', 'Farofa pronta', [], 406, 2.1, 80.3, 9.1, '2 colheres de sopa', 30),
  f('cafe', 'Café sem açúcar', ['café'], 2, 0.1, 0.3, 0, '1 xícara', 100),
  f('pao_de_queijo', 'Pão de queijo', [], 363, 5.1, 34.2, 24.6, '2 unidades médias', 50),
];

export const FOOD_BY_ID = new Map(FOODS.map((x) => [x.id, x]));

export function normalizeText(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

export function searchFoods(q: string, limit = 12): Food[] {
  const n = normalizeText(q);
  if (!n) return FOODS.slice(0, limit);
  const scored = FOODS.map((food) => {
    const hay = [food.name, ...food.aliases].map(normalizeText);
    let score = 0;
    for (const h of hay) {
      if (h.startsWith(n)) score = Math.max(score, 3);
      else if (h.split(' ').some((w) => w.startsWith(n))) score = Math.max(score, 2);
      else if (h.includes(n)) score = Math.max(score, 1);
    }
    return { food, score };
  }).filter((x) => x.score > 0);
  scored.sort((a, b) => b.score - a.score || a.food.name.localeCompare(b.food.name, 'pt-BR'));
  return scored.slice(0, limit).map((x) => x.food);
}

/** Calcula macros de um alimento para uma quantidade em gramas. */
export function macrosFor(food: Food, grams: number) {
  const k = grams / 100;
  const r1 = (v: number) => Math.round(v * 10) / 10;
  return {
    energyKcal: Math.round(food.per100g.energyKcal * k),
    proteinGrams: r1(food.per100g.proteinGrams * k),
    carbohydrateGrams: r1(food.per100g.carbohydrateGrams * k),
    fatGrams: r1(food.per100g.fatGrams * k),
  };
}
