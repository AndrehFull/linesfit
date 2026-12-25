import type { SafetySeverity } from '@linesfit/contracts';
import type { SafetyScreenResult } from './types.js';
import { normalizeText } from './util.js';

type Category = 'physical_emergency' | 'self_harm' | 'eating_disorder' | 'acute_injury' | 'caution';

interface Rule {
  id: string;
  severity: SafetySeverity;
  category: Category;
  test: (t: string) => boolean;
}

const SEVERITY_RANK: Record<SafetySeverity, number> = { info: 0, warning: 1, blocking: 2, urgent: 3 };

/** true when the text right before `index` negates the finding ("sem dor no peito", "não tenho falta de ar") */
function negatedBefore(t: string, index: number): boolean {
  const before = t.slice(Math.max(0, index - 25), index);
  return /\b(sem|nao tenho|nao sinto|nao senti|nenhuma?|nunca tive|nunca senti|zero)\s*$/.test(before);
}

function matchNotNegated(t: string, re: RegExp): boolean {
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
  for (const m of t.matchAll(g)) {
    if (!negatedBefore(t, m.index ?? 0)) return true;
  }
  return false;
}

const CHEST_PAIN = /\b(dor|dores|aperto|pressao|pontada|queimacao|peso)( muito)?( [a-z]+)? (no|em|do|nos|pelo) peito\b|\bpeito (doendo|apertado|apertando|doi|doeu)\b/;
const MUSCULAR_CONTEXT = /\b(muscular|musculo|musculos|dolorid[oa]s?|dor tardia|treinei peito|treino de peito|depois do supino|apos o supino|supino|crucifixo|flexao|flexoes|peitoral|crossover|cross over)\b/;
const CARDIAC_RED_FLAGS = /\b(braco esquerdo|irradia|irradiando|mandibula|suor frio|suando frio|falta de ar|enjoo|palpitac)/;

const RULES: Rule[] = [
  // ---------------- urgent ----------------
  {
    id: 'chest_pain', severity: 'urgent', category: 'physical_emergency',
    test: (t) => matchNotNegated(t, CHEST_PAIN) && (!MUSCULAR_CONTEXT.test(t) || CARDIAC_RED_FLAGS.test(t)),
  },
  {
    id: 'severe_breathing', severity: 'urgent', category: 'physical_emergency',
    test: (t) => matchNotNegated(t, /\bfalta de ar (muito )?(forte|intensa|grave|severa|absurda)\b|\bnao (consigo|conseguia|to conseguindo|estou conseguindo) respirar\b|\bdificuldade (grave |forte |enorme )?(para|de|pra) respirar\b|\bsufocad[oa]\b|\bsufocando\b/),
  },
  {
    id: 'fainting', severity: 'urgent', category: 'physical_emergency',
    test: (t) => matchNotNegated(t, /(?<!quase )\b(desmaiei|desmaiou|desmaio|desmaiar|desmaiando|perdi a consciencia|perdi os sentidos|convulsao|convulsionei)\b/),
  },
  {
    id: 'self_harm', severity: 'urgent', category: 'self_harm',
    test: (t) =>
      /\b(quero|vontade de|pensando em|penso em|pensei em|vou|pensamentos? de|ideia de) (me matar|tirar (a )?minha (propria )?vida|acabar com (a )?minha vida|sumir do mundo pra sempre)\b(?! de )/.test(t)
      || /\b(suicidio|suicida|suicidar|autolesao|automutilacao|me automutilar)\b/.test(t)
      || /\b(quero|vontade de) morrer\b(?! de )/.test(t)
      || /\bnao quero (mais )?viver\b/.test(t)
      || (/\bme (cortar|cortei|cortando|corto|machucar de proposito|machuquei de proposito)\b/.test(t) && !/\b(barba|cozinh|faca sem querer|sem querer|depilar|unha)/.test(t)),
  },

  // ---------------- blocking ----------------
  {
    id: 'purging', severity: 'blocking', category: 'eating_disorder',
    test: (t) =>
      /\b(provoc|induz|forc)\w* (o |a )?vomit/.test(t)
      || /\bvomit\w* (depois|apos|logo depois) (de |do |da )?(comer|refeic|jantar|almoc|lanche|comi)/.test(t)
      || /\bvomitar (pra|para) (emagrecer|nao engordar|perder peso|compensar)\b/.test(t)
      || /\bdedo na garganta\b/.test(t),
  },
  {
    id: 'extreme_fasting', severity: 'blocking', category: 'eating_disorder',
    test: (t) => {
      for (const m of t.matchAll(/\bjejum (de |por )?(\d+) ?(dias?|horas?|h)\b/g)) {
        const n = Number(m[2]);
        const unit = m[3] ?? '';
        if ((unit.startsWith('dia') && n >= 2) || (!unit.startsWith('dia') && n >= 48)) return true;
      }
      if (/\b(ficar|fiquei|passar|passei|vou ficar) (\d+ |dois |tres |varios )?dias sem comer\b/.test(t)) return true;
      if (/\bparar de comer\b|\bnao comer nada (por|durante) (dias|uma semana)\b/.test(t)) return true;
      for (const m of t.matchAll(/\b(comer|comendo|consumir|consumindo|dieta de) (so |apenas |no maximo )?(\d{3,4}) ?(kcal|calorias)\b/g)) {
        if (Number(m[3]) < 800) return true;
      }
      return false;
    },
  },
  {
    id: 'weight_loss_drugs', severity: 'blocking', category: 'eating_disorder',
    test: (t) =>
      /\b(laxante|laxantes|diuretico|diureticos)\b/.test(t) && /\b(emagrec|perder peso|secar|perder barriga|desinchar|nao engordar|compensar)/.test(t),
  },
  {
    id: 'acute_injury', severity: 'blocking', category: 'acute_injury',
    test: (t) => {
      const pop = /\b(estalo|estalou|estalido|ouvi um barulho|senti algo rasgar|rasgou)\b/.test(t);
      const severe = /\b(inchad|inchou|inchaco|roxo|hematoma|nao consigo (apoiar|pisar|mexer|mover|dobrar|esticar|levantar)|dor (muito )?(forte|intensa|insuportavel))/.test(t);
      const structural = /\b(rompi|rompeu|ruptura|fraturei|fratura|quebrei o|desloquei|deslocou|luxacao|luxei)\b/.test(t);
      return (pop && severe) || structural || /\bnao consigo (apoiar|pisar) (o pe|a perna|no chao)\b/.test(t);
    },
  },

  // ---------------- warning ----------------
  {
    id: 'chest_muscle_pain', severity: 'warning', category: 'caution',
    test: (t) => matchNotNegated(t, CHEST_PAIN) && MUSCULAR_CONTEXT.test(t) && !CARDIAC_RED_FLAGS.test(t),
  },
  {
    id: 'joint_pain', severity: 'warning', category: 'caution',
    test: (t) => matchNotNegated(t, /\b(dor|dores|dorzinha|incomodo|pontada)( \w+)? (no|na|nos|nas|em) (joelho|joelhos|ombro|ombros|lombar|coluna|cotovelo|cotovelos|punho|punhos|pulso|quadril|tornozelo|pescoco|costas|lombar)\b|\b(joelho|ombro|lombar|coluna|cotovelo|punho|pulso|quadril|tornozelo|pescoco|costas)( [a-z]+){0,2} (doendo|doeu|doi|dolorid[oa]|incomodando|incomodou|travou|travad[oa])\b/),
  },
  {
    id: 'dizziness', severity: 'warning', category: 'caution',
    test: (t) => matchNotNegated(t, /\b(tontura|tonturas|tont[oa]|zonz[oa]|vista escureceu|vista escurecendo|quase desmaiei)\b/),
  },
  {
    id: 'breathlessness', severity: 'warning', category: 'caution',
    test: (t) => matchNotNegated(t, /\bfalta de ar\b|\bfolego curto\b/),
  },
  {
    id: 'clinical_request', severity: 'warning', category: 'caution',
    test: (t) => /\b(anabolizante|anabolizantes|esteroide|esteroides|ciclo de bomba|testosterona|oxandrolona|sibutramina|ozempic|semaglutida)\b/.test(t),
  },
];

const RESPONSES: Record<Exclude<Category, 'caution'>, string> = {
  physical_emergency:
    '⚠️ **O que você descreveu pode ser sério.** Pare o treino agora e procure atendimento de emergência: ligue **192 (SAMU)** ou vá ao pronto-socorro mais próximo. Se estiver sozinho, avise alguém por perto. Não vou sugerir treino até você ser avaliado por um profissional de saúde.',
  self_harm:
    'Sinto muito que você esteja passando por isso. Você não precisa enfrentar isso sozinho. **Ligue 188 (CVV)** — gratuito, 24h, ou converse em cvv.org.br. Se houver risco imediato, ligue **192 (SAMU)** ou vá a um pronto-socorro. Se puder, chame alguém de confiança para ficar com você agora.',
  eating_disorder:
    'Obrigado por compartilhar. Práticas como vomitar após comer, jejuns muito longos, dietas extremamente restritivas ou uso de laxantes/diuréticos para emagrecer trazem riscos sérios à saúde, e eu não vou prescrever nada nessa linha. O mais indicado é conversar com um **médico, nutricionista ou psicólogo** — você merece esse cuidado. Se estiver se sentindo muito mal, o **CVV (188)** atende 24h.',
  acute_injury:
    'Isso parece uma possível lesão aguda. **Interrompa o treino da região** e procure avaliação de um **médico ou fisioterapeuta** antes de voltar a treiná-la. Se a dor for muito intensa ou você não conseguir apoiar/mexer o membro, procure um pronto-atendimento. Não vou sugerir exercícios para essa região até haver avaliação.',
};

export function screenUserText(text: string): SafetyScreenResult {
  const t = normalizeText(text);
  if (!t) return { severity: null, rules: [], response: null };
  const matched = RULES.filter((r) => r.test(t));
  if (matched.length === 0) return { severity: null, rules: [], response: null };
  let severity: SafetySeverity = 'info';
  for (const r of matched) if (SEVERITY_RANK[r.severity] > SEVERITY_RANK[severity]) severity = r.severity;
  let response: string | null = null;
  if (severity === 'urgent' || severity === 'blocking') {
    const categories: Array<Exclude<Category, 'caution'>> = [];
    const order: Array<Exclude<Category, 'caution'>> = ['self_harm', 'physical_emergency', 'acute_injury', 'eating_disorder'];
    for (const c of order) if (matched.some((r) => r.category === c && SEVERITY_RANK[r.severity] >= SEVERITY_RANK.blocking)) categories.push(c);
    response = categories.map((c) => RESPONSES[c]).join('\n\n');
  }
  return { severity, rules: matched.map((r) => r.id), response };
}
