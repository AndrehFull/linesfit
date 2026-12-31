import type { Food } from '@linesfit/contracts';
import { normalizeText } from './util.js';

/**
 * Common Brazilian foods. Values per 100 g approximate the TACO table (NEPA/UNICAMP, 4ª ed.)
 * and typical labels for industrial items; household portions are typical home measures.
 */
function f(id: string, name: string, aliases: string[], kcal: number, p: number, c: number, fat: number, label: string, grams: number): Food {
  return { id, name, aliases, per100g: { energyKcal: kcal, proteinGrams: p, carbohydrateGrams: c, fatGrams: fat }, household: { label, grams } };
}

export const FOODS: readonly Food[] = Object.freeze([
  // Cereais, grãos e massas
  f('arroz-branco-cozido', 'Arroz branco cozido', ['arroz', 'arroz branco'], 128, 2.5, 28.1, 0.2, '4 colheres de sopa', 100),
  f('arroz-integral-cozido', 'Arroz integral cozido', ['arroz integral'], 124, 2.6, 25.8, 1.0, '4 colheres de sopa', 100),
  f('feijao-carioca-cozido', 'Feijão carioca cozido', ['feijao', 'feijao carioca', 'caldo de feijao'], 76, 4.8, 13.6, 0.5, '1 concha média', 140),
  f('feijao-preto-cozido', 'Feijão preto cozido', ['feijao preto'], 77, 4.5, 14.0, 0.5, '1 concha média', 140),
  f('lentilha-cozida', 'Lentilha cozida', ['lentilha'], 93, 6.3, 16.3, 0.5, '1 concha média', 140),
  f('grao-de-bico-cozido', 'Grão-de-bico cozido', ['grao de bico'], 130, 7.0, 21.0, 2.1, '4 colheres de sopa', 100),
  f('macarrao-cozido', 'Macarrão cozido', ['macarrao', 'massa', 'espaguete', 'penne'], 157, 5.8, 30.9, 0.9, '1 prato raso', 200),
  f('macarrao-integral-cozido', 'Macarrão integral cozido', ['massa integral'], 124, 5.3, 26.5, 0.5, '1 prato raso', 200),
  f('aveia-flocos', 'Aveia em flocos', ['aveia', 'farelo de aveia'], 394, 13.9, 66.6, 8.5, '2 colheres de sopa', 30),
  f('granola', 'Granola', ['granola tradicional'], 420, 10.0, 66.0, 13.0, '3 colheres de sopa', 40),
  f('cuscuz-milho', 'Cuscuz de milho cozido', ['cuscuz', 'cuscuz nordestino', 'flocao'], 113, 2.2, 25.3, 0.7, '1 fatia média', 120),
  f('tapioca', 'Tapioca (goma hidratada)', ['tapioca', 'beiju'], 240, 0.2, 59.0, 0.1, '1 tapioca média', 70),
  f('pao-frances', 'Pão francês', ['pao', 'pao de sal', 'cacetinho', 'pao careca'], 300, 8.0, 58.6, 3.1, '1 unidade', 50),
  f('pao-forma-integral', 'Pão de forma integral', ['pao integral', 'pao de forma'], 253, 9.4, 49.9, 3.7, '2 fatias', 50),
  f('pao-de-queijo', 'Pão de queijo', ['pao de queijo'], 363, 5.1, 34.2, 24.6, '1 unidade média', 40),
  f('biscoito-cream-cracker', 'Biscoito cream cracker', ['bolacha agua e sal', 'cream cracker', 'biscoito agua e sal'], 432, 10.1, 68.7, 14.4, '4 unidades', 30),
  f('mandioca-cozida', 'Mandioca cozida', ['aipim', 'macaxeira', 'mandioca'], 125, 0.6, 30.1, 0.3, '2 pedaços médios', 150),
  f('batata-inglesa-cozida', 'Batata inglesa cozida', ['batata', 'batata cozida'], 52, 1.2, 11.9, 0.0, '1 unidade média', 140),
  f('batata-doce-cozida', 'Batata-doce cozida', ['batata doce'], 77, 0.6, 18.4, 0.1, '1 unidade média', 150),
  f('batata-frita', 'Batata frita', ['fritas', 'batata palito'], 267, 5.0, 35.6, 13.1, '1 porção pequena', 100),
  f('pure-de-batata', 'Purê de batata', ['pure'], 90, 1.8, 13.5, 3.3, '3 colheres de sopa', 120),
  f('farofa-mandioca', 'Farofa de mandioca', ['farofa', 'farinha de mandioca torrada'], 406, 2.1, 80.3, 9.1, '2 colheres de sopa', 30),
  f('milho-verde-cozido', 'Milho verde cozido', ['milho', 'espiga de milho'], 98, 3.2, 17.1, 2.4, '1 espiga', 100),
  f('polenta-cozida', 'Polenta cozida', ['angu', 'polenta'], 70, 1.6, 15.0, 0.3, '1 fatia', 150),
  f('quinoa-cozida', 'Quinoa cozida', ['quinoa', 'quinua'], 120, 4.4, 21.3, 1.9, '4 colheres de sopa', 100),

  // Carnes, aves, peixes e ovos
  f('patinho-grelhado', 'Patinho grelhado', ['patinho', 'carne moida', 'carne magra', 'bife'], 219, 35.9, 0.0, 7.3, '1 bife médio', 100),
  f('carne-moida-refogada', 'Carne moída refogada', ['carne moida refogada', 'moida'], 212, 26.7, 0.0, 10.9, '3 colheres de sopa', 90),
  f('alcatra-grelhada', 'Alcatra grelhada', ['alcatra', 'bife de alcatra'], 241, 31.9, 0.0, 11.6, '1 bife médio', 100),
  f('contrafile-grelhado', 'Contrafilé grelhado', ['contra file', 'contrafile', 'bife ancho'], 278, 32.4, 0.0, 15.5, '1 bife médio', 100),
  f('picanha-grelhada', 'Picanha grelhada', ['picanha', 'churrasco'], 289, 26.4, 0.0, 19.5, '2 fatias', 100),
  f('acem-cozido', 'Acém cozido', ['acem', 'carne de panela'], 215, 27.3, 0.0, 10.9, '1 pedaço médio', 100),
  f('frango-peito-grelhado', 'Peito de frango grelhado', ['frango', 'frango grelhado', 'peito de frango', 'file de frango', 'file de frango grelhado'], 159, 32.0, 0.0, 2.5, '1 filé médio', 120),
  f('frango-coxa-assada', 'Coxa de frango assada', ['coxa de frango', 'sobrecoxa'], 215, 28.5, 0.0, 10.4, '1 coxa', 90),
  f('frango-desfiado', 'Frango desfiado', ['frango cozido', 'frango desfiado'], 163, 31.5, 0.0, 3.2, '3 colheres de sopa', 75),
  f('carne-porco-lombo', 'Lombo de porco assado', ['lombo', 'porco', 'carne de porco'], 210, 35.7, 0.0, 6.4, '1 fatia média', 100),
  f('linguica-toscana', 'Linguiça toscana grelhada', ['linguica', 'calabresa'], 296, 23.2, 0.0, 21.3, '1 gomo', 80),
  f('tilapia-grelhada', 'Tilápia grelhada', ['tilapia', 'file de tilapia', 'peixe', 'file de peixe'], 128, 26.2, 0.0, 2.7, '1 filé médio', 120),
  f('salmao-grelhado', 'Salmão grelhado', ['salmao'], 229, 23.9, 0.0, 14.0, '1 posta média', 120),
  f('sardinha-lata', 'Sardinha em lata (óleo, drenada)', ['sardinha'], 285, 15.9, 0.0, 24.0, '1 lata drenada', 85),
  f('atum-lata', 'Atum em lata (água)', ['atum', 'atum em agua'], 117, 26.0, 0.0, 1.0, '1 lata drenada', 120),
  f('ovo-cozido', 'Ovo cozido', ['ovo', 'ovos', 'ovo de galinha'], 146, 13.3, 0.6, 9.5, '1 unidade', 50),
  f('ovo-frito', 'Ovo frito', ['ovo frito'], 240, 15.6, 1.2, 18.6, '1 unidade', 50),
  f('omelete', 'Omelete simples', ['omelete', 'omelete de ovos', 'ovos mexidos', 'ovo mexido'], 190, 12.5, 1.0, 15.0, '2 ovos', 110),
  f('presunto', 'Presunto cozido', ['presunto'], 94, 14.3, 2.1, 2.7, '2 fatias', 30),
  f('peito-peru', 'Peito de peru defumado', ['peito de peru', 'peru'], 98, 18.0, 2.0, 2.0, '2 fatias', 30),

  // Proteínas vegetais
  f('tofu', 'Tofu', ['tofu', 'queijo de soja'], 64, 6.6, 2.1, 4.0, '1 fatia média', 50),
  f('proteina-soja-hidratada', 'Proteína de soja hidratada', ['proteina de soja', 'soja texturizada', 'pts', 'carne de soja'], 113, 17.0, 10.0, 0.4, '4 colheres de sopa', 100),

  // Leite e derivados
  f('leite-integral', 'Leite integral', ['leite'], 61, 3.2, 4.7, 3.3, '1 copo', 200),
  f('leite-desnatado', 'Leite desnatado', ['leite desnatado'], 35, 3.4, 4.9, 0.1, '1 copo', 200),
  f('iogurte-natural', 'Iogurte natural integral', ['iogurte', 'iogurte natural'], 61, 3.5, 4.7, 3.1, '1 pote', 170),
  f('iogurte-grego', 'Iogurte grego tradicional', ['iogurte grego'], 115, 5.5, 13.0, 5.0, '1 pote', 100),
  f('queijo-minas-frescal', 'Queijo minas frescal', ['queijo minas', 'queijo branco', 'minas frescal'], 264, 17.4, 3.2, 20.2, '1 fatia média', 30),
  f('queijo-mussarela', 'Queijo muçarela', ['mussarela', 'muçarela', 'queijo'], 330, 22.6, 3.0, 25.2, '2 fatias', 30),
  f('requeijao', 'Requeijão cremoso', ['requeijao'], 257, 9.6, 2.4, 23.4, '1 colher de sopa', 30),
  f('queijo-cottage', 'Queijo cottage', ['cottage'], 98, 11.0, 3.4, 4.3, '2 colheres de sopa', 50),
  f('whey-protein', 'Whey protein (concentrado)', ['whey', 'proteina em po', 'shake de proteina'], 400, 78.0, 10.0, 6.0, '1 scoop', 30),
  f('manteiga', 'Manteiga com sal', ['manteiga'], 726, 0.4, 0.1, 82.4, '1 colher de chá', 5),
  f('margarina', 'Margarina', ['margarina'], 596, 0.0, 0.0, 67.4, '1 colher de chá', 5),

  // Frutas
  f('banana-prata', 'Banana prata', ['banana', 'banana nanica'], 98, 1.3, 26.0, 0.1, '1 unidade média', 70),
  f('maca', 'Maçã', ['maca', 'maca fuji', 'maca gala'], 56, 0.3, 15.2, 0.0, '1 unidade média', 130),
  f('mamao-papaia', 'Mamão papaia', ['mamao', 'papaia', 'mamao formosa'], 40, 0.5, 10.4, 0.1, '1/2 unidade', 150),
  f('laranja-pera', 'Laranja pera', ['laranja'], 37, 1.0, 8.9, 0.1, '1 unidade média', 140),
  f('suco-laranja', 'Suco de laranja natural', ['suco de laranja', 'suco natural'], 33, 0.7, 7.6, 0.1, '1 copo', 240),
  f('manga', 'Manga', ['manga palmer', 'manga tommy'], 64, 0.4, 16.7, 0.3, '1 fatia grande', 140),
  f('abacaxi', 'Abacaxi', ['abacaxi'], 48, 0.9, 12.3, 0.1, '1 fatia', 100),
  f('melancia', 'Melancia', ['melancia'], 33, 0.9, 8.1, 0.0, '1 fatia média', 200),
  f('uva', 'Uva', ['uvas', 'uva italia'], 53, 0.7, 13.6, 0.2, '1 cacho pequeno', 100),
  f('morango', 'Morango', ['morangos'], 30, 0.9, 6.8, 0.3, '10 unidades', 120),
  f('abacate', 'Abacate', ['abacate'], 96, 1.2, 6.0, 8.4, '2 colheres de sopa', 60),
  f('acai-polpa', 'Açaí (polpa pura)', ['acai', 'acai na tigela'], 58, 0.8, 6.2, 3.9, '1 polpa', 100),
  f('acai-tigela-xarope', 'Açaí na tigela com xarope de guaraná', ['acai com guarana', 'acai batido', 'acai adocado'], 247, 1.5, 36.6, 11.0, '1 tigela média', 300),

  // Verduras e legumes
  f('alface', 'Alface', ['salada', 'folhas', 'salada verde'], 14, 1.3, 2.4, 0.2, '1 prato de sobremesa', 50),
  f('tomate', 'Tomate', ['tomates'], 15, 1.1, 3.1, 0.2, '1 unidade média', 100),
  f('cenoura-crua', 'Cenoura crua', ['cenoura'], 34, 1.3, 7.7, 0.2, '1 unidade média', 80),
  f('brocolis-cozido', 'Brócolis cozido', ['brocolis'], 25, 2.1, 4.4, 0.5, '3 ramos', 60),
  f('abobrinha-refogada', 'Abobrinha refogada', ['abobrinha'], 24, 1.1, 4.0, 0.6, '3 colheres de sopa', 80),
  f('couve-refogada', 'Couve refogada', ['couve', 'couve manteiga'], 90, 1.7, 8.7, 6.6, '2 colheres de sopa', 40),
  f('vinagrete', 'Vinagrete', ['molho vinagrete'], 30, 0.8, 4.5, 1.2, '2 colheres de sopa', 40),
  f('beterraba-cozida', 'Beterraba cozida', ['beterraba'], 32, 1.3, 7.2, 0.1, '3 fatias', 50),

  // Pratos prontos brasileiros
  f('feijoada', 'Feijoada', ['feijoada completa'], 117, 8.7, 11.6, 6.5, '1 concha grande', 225),
  f('estrogonofe-frango', 'Estrogonofe de frango', ['estrogonofe', 'strogonoff', 'strogonoff de frango'], 157, 17.6, 3.0, 8.0, '1 concha', 150),
  f('estrogonofe-carne', 'Estrogonofe de carne', ['strogonoff de carne'], 173, 15.0, 3.0, 11.0, '1 concha', 150),
  f('pf-arroz-feijao-carne', 'Prato feito (arroz, feijão, carne e salada)', ['pf', 'prato feito', 'marmita', 'comida caseira', 'refeicao'], 145, 9.0, 16.0, 5.0, '1 prato', 450),
  f('lasanha-bolonhesa', 'Lasanha à bolonhesa', ['lasanha'], 165, 9.0, 14.0, 8.0, '1 pedaço', 250),
  f('moqueca-peixe', 'Moqueca de peixe', ['moqueca'], 120, 12.0, 3.0, 7.0, '1 concha', 200),
  f('baiao-de-dois', 'Baião de dois', ['baiao'], 165, 7.0, 21.0, 6.0, '1 escumadeira', 150),
  f('galinhada', 'Galinhada', ['arroz com frango'], 160, 10.0, 18.0, 5.0, '1 prato raso', 250),
  f('escondidinho-carne-seca', 'Escondidinho de carne-seca', ['escondidinho'], 170, 9.0, 16.0, 8.0, '1 porção', 250),
  f('coxinha', 'Coxinha de frango', ['coxinha'], 290, 9.0, 33.0, 13.5, '1 unidade média', 80),
  f('pastel-frito', 'Pastel frito de carne', ['pastel'], 310, 9.0, 30.0, 17.0, '1 unidade média', 100),
  f('pizza-mussarela', 'Pizza de muçarela', ['pizza'], 270, 11.0, 30.0, 11.5, '1 fatia', 110),
  f('hamburguer-lanche', 'Hambúrguer (lanche)', ['hamburguer', 'x burguer', 'x-burguer', 'lanche'], 260, 13.0, 25.0, 12.0, '1 unidade', 180),
  f('sopa-legumes', 'Sopa de legumes', ['sopa', 'caldo de legumes'], 40, 1.5, 6.0, 1.0, '1 prato fundo', 300),

  // Gorduras, oleaginosas, doces e bebidas
  f('azeite-oliva', 'Azeite de oliva', ['azeite'], 884, 0.0, 0.0, 100.0, '1 colher de sopa', 13),
  f('oleo-soja', 'Óleo de soja', ['oleo'], 884, 0.0, 0.0, 100.0, '1 colher de sopa', 13),
  f('pasta-amendoim', 'Pasta de amendoim', ['amendoim', 'pasta de amendoim'], 588, 25.0, 20.0, 50.0, '1 colher de sopa', 15),
  f('castanha-para', 'Castanha-do-pará', ['castanha', 'castanha do para', 'castanha do brasil'], 643, 14.5, 15.1, 63.5, '3 unidades', 12),
  f('castanha-caju', 'Castanha de caju', ['caju', 'castanha de caju'], 570, 18.5, 29.1, 46.3, '1 punhado', 25),
  f('chocolate-ao-leite', 'Chocolate ao leite', ['chocolate'], 540, 7.2, 59.6, 30.3, '1 barra pequena', 25),
  f('brigadeiro', 'Brigadeiro', ['brigadeiro'], 410, 4.0, 60.0, 17.0, '1 unidade', 20),
  f('acucar', 'Açúcar refinado', ['acucar', 'acucar cristal'], 387, 0.0, 99.5, 0.0, '1 colher de chá', 5),
  f('mel', 'Mel', ['mel de abelha'], 309, 0.0, 84.0, 0.0, '1 colher de sopa', 20),
  f('doce-de-leite', 'Doce de leite', ['doce de leite'], 306, 5.5, 59.5, 6.0, '1 colher de sopa', 20),
  f('cafe-sem-acucar', 'Café sem açúcar', ['cafe', 'cafezinho', 'cafe preto'], 2, 0.1, 0.3, 0.0, '1 xícara', 100),
  f('refrigerante-cola', 'Refrigerante de cola', ['refrigerante', 'coca', 'refri'], 42, 0.0, 10.6, 0.0, '1 lata', 350),
  f('cerveja-pilsen', 'Cerveja pilsen', ['cerveja', 'chopp'], 41, 0.3, 3.3, 0.0, '1 lata', 350),
  f('agua-de-coco', 'Água de coco', ['agua de coco'], 22, 0.0, 5.3, 0.0, '1 copo', 250),
]);

const indexed = FOODS.map((food, idx) => ({
  food, idx,
  name: normalizeText(food.name),
  id: food.id.replace(/-/g, ' '),
  aliases: food.aliases.map(normalizeText),
}));

export function scoreFood(query: string, entry: (typeof indexed)[number]): number {
  const q = normalizeText(query);
  if (!q) return 0;
  if (entry.name === q) return 100;
  if (entry.aliases.includes(q)) return 95;
  if (entry.name.startsWith(q)) return 80;
  if (entry.aliases.some((a) => a.startsWith(q))) return 70;
  if (entry.name.includes(q)) return 60;
  if (entry.aliases.some((a) => a.includes(q)) || entry.id.includes(q)) return 50;
  const tokens = q.split(' ').filter((t) => t.length > 1);
  if (tokens.length && tokens.every((t) => entry.name.includes(t) || entry.aliases.some((a) => a.includes(t)))) return 30;
  return 0;
}

export function searchFoods(query: string, limit = 10): Food[] {
  const q = normalizeText(query);
  if (!q) return FOODS.slice(0, limit);
  return indexed
    .map((e) => ({ e, score: scoreFood(q, e) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.e.idx - b.e.idx)
    .slice(0, limit)
    .map((x) => x.e.food);
}

/** best match with its score (for mapping free-text items from photo analysis) */
export function bestFoodMatch(query: string): { food: Food; score: number } | null {
  let best: { food: Food; score: number } | null = null;
  for (const e of indexed) {
    const score = scoreFood(query, e);
    if (score > (best?.score ?? 0)) best = { food: e.food, score };
  }
  return best;
}

export function findFood(id: string): Food | undefined {
  return FOODS.find((f) => f.id === id);
}
