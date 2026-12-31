import type { Equipment, Exercise, Interview, MuscleGroup } from '@linesfit/contracts';
import { ALIASES, EXTRA_EXERCISES, ON_REQUEST_ONLY } from './catalog-extra.js';
import { normalizeText } from './util.js';
export { ON_REQUEST_ONLY } from './catalog-extra.js';

type Stress = Exercise['stresses'][number];

const GYM: Equipment[] = ['full_gym'];
const DB: Equipment[] = ['full_gym', 'home_dumbbells'];
const ALL: Equipment[] = ['full_gym', 'home_dumbbells', 'bodyweight'];
/** needs only a pull-up bar (gym or home with bar) */
const BAR: Equipment[] = ['full_gym', 'bodyweight'];

function ex(
  id: string, name: string, primary: MuscleGroup, secondary: MuscleGroup[], equipment: Equipment[],
  kind: Exercise['kind'], loadStepKg: number, stresses: Stress[], cues: string[],
): Exercise {
  return { id, name, primary, secondary, equipment, kind, loadStepKg, stresses, cues };
}

export const EXERCISES: readonly Exercise[] = Object.freeze([
  // Peito
  ex('barbell-bench-press', 'Supino reto com barra', 'chest', ['triceps', 'shoulders'], GYM, 'compound', 2.5, ['shoulder', 'elbow', 'wrist'], ['Escápulas retraídas e pés firmes no chão', 'Desça a barra até a linha do peito com controle', 'Cotovelos a ~45° do tronco']),
  ex('incline-barbell-bench-press', 'Supino inclinado com barra', 'chest', ['shoulders', 'triceps'], GYM, 'compound', 2.5, ['shoulder', 'elbow'], ['Banco a 30–45°', 'Barra desce na parte alta do peito', 'Mantenha as escápulas presas no banco']),
  ex('dumbbell-bench-press', 'Supino reto com halteres', 'chest', ['triceps', 'shoulders'], DB, 'compound', 2, ['shoulder', 'elbow'], ['Halteres alinhados ao meio do peito', 'Desça até alongar o peitoral sem dor', 'Suba aproximando os halteres']),
  ex('incline-dumbbell-press', 'Supino inclinado com halteres', 'chest', ['shoulders', 'triceps'], DB, 'compound', 2, ['shoulder'], ['Banco a 30–45°', 'Controle a descida em 2–3 s', 'Punhos neutros sobre os cotovelos']),
  ex('machine-chest-press', 'Supino na máquina', 'chest', ['triceps', 'shoulders'], GYM, 'compound', 2.5, ['shoulder'], ['Ajuste o banco para a pegada na altura do peito', 'Empurre sem perder o contato das costas']),
  ex('cable-crossover', 'Crucifixo no cross-over', 'chest', ['shoulders'], GYM, 'isolation', 2, ['shoulder'], ['Cotovelos levemente flexionados e fixos', 'Junte as mãos à frente do peito', 'Volte devagar sentindo o alongamento']),
  ex('dumbbell-fly', 'Crucifixo com halteres', 'chest', ['shoulders'], DB, 'isolation', 1, ['shoulder'], ['Abra em arco com cotovelos semiflexionados', 'Não desça além do conforto do ombro']),
  ex('push-up', 'Flexão de braço', 'chest', ['triceps', 'shoulders', 'core'], ALL, 'compound', 0, ['shoulder', 'wrist'], ['Corpo em linha reta da cabeça aos pés', 'Peito perto do chão, cotovelos a ~45°', 'Se precisar, apoie os joelhos']),
  ex('decline-push-up', 'Flexão com pés elevados', 'chest', ['shoulders', 'triceps'], ALL, 'compound', 0, ['shoulder', 'wrist'], ['Pés em um banco ou sofá', 'Abdômen contraído para não arquear a lombar']),
  ex('chest-dip', 'Mergulho nas paralelas', 'chest', ['triceps', 'shoulders'], GYM, 'compound', 2.5, ['shoulder', 'elbow'], ['Incline o tronco à frente', 'Desça só até onde o ombro tolera']),

  // Costas
  ex('barbell-row', 'Remada curvada com barra', 'back', ['biceps', 'forearms'], GYM, 'compound', 2.5, ['lower_back', 'elbow'], ['Tronco inclinado ~45° e coluna neutra', 'Puxe a barra em direção ao umbigo', 'Sem dar impulso com o tronco']),
  ex('lat-pulldown', 'Puxada frontal na polia', 'back', ['biceps'], GYM, 'compound', 2.5, ['shoulder', 'elbow'], ['Peito alto, puxe a barra até o queixo/peito', 'Pense em levar os cotovelos para baixo']),
  ex('seated-cable-row', 'Remada baixa na polia', 'back', ['biceps', 'forearms'], GYM, 'compound', 2.5, ['elbow'], ['Coluna neutra, sem balançar', 'Junte as escápulas no fim do movimento']),
  ex('one-arm-dumbbell-row', 'Remada unilateral com halter', 'back', ['biceps', 'forearms'], DB, 'compound', 2, ['lower_back', 'elbow'], ['Apoie mão e joelho no banco', 'Puxe o halter em direção ao quadril']),
  ex('pull-up', 'Barra fixa pronada', 'back', ['biceps', 'forearms'], BAR, 'compound', 0, ['shoulder', 'elbow'], ['Comece com braços estendidos', 'Leve o peito em direção à barra', 'Use elástico ou negativa se ainda não completar']),
  ex('inverted-row', 'Remada invertida', 'back', ['biceps'], ALL, 'compound', 0, ['elbow'], ['Corpo reto sob uma barra baixa ou mesa firme', 'Puxe o peito até a barra']),
  ex('chest-supported-dumbbell-row', 'Remada com halteres apoiada no banco', 'back', ['biceps'], DB, 'compound', 2, ['elbow'], ['Peito apoiado em banco inclinado', 'Poupa a lombar', 'Puxe com os cotovelos']),
  ex('machine-row', 'Remada articulada na máquina', 'back', ['biceps'], GYM, 'compound', 2.5, ['elbow'], ['Peito apoiado no suporte', 'Segure 1 s com as escápulas juntas']),
  ex('dumbbell-pullover', 'Pullover com halter', 'back', ['chest'], DB, 'isolation', 1, ['shoulder'], ['Braços quase estendidos', 'Desça atrás da cabeça só até onde o ombro permite']),
  ex('superman', 'Superman (extensão lombar no solo)', 'back', ['glutes'], ALL, 'isolation', 0, ['lower_back'], ['Deitado de bruços, eleve braços e pernas', 'Movimento curto e controlado']),

  // Ombros
  ex('overhead-press', 'Desenvolvimento militar com barra', 'shoulders', ['triceps', 'core'], GYM, 'compound', 2.5, ['shoulder', 'lower_back', 'elbow'], ['Glúteos e abdômen contraídos', 'Barra sobe em linha reta passando pelo rosto', 'Não arqueie a lombar']),
  ex('dumbbell-shoulder-press', 'Desenvolvimento com halteres', 'shoulders', ['triceps'], DB, 'compound', 2, ['shoulder', 'elbow'], ['Sentado com apoio nas costas', 'Halteres descem até a altura das orelhas']),
  ex('machine-shoulder-press', 'Desenvolvimento na máquina', 'shoulders', ['triceps'], GYM, 'compound', 2.5, ['shoulder'], ['Pegada na altura dos ombros', 'Empurre sem travar os cotovelos']),
  ex('lateral-raise', 'Elevação lateral com halteres', 'shoulders', [], DB, 'isolation', 1, ['shoulder'], ['Cotovelos levemente flexionados', 'Suba até a linha dos ombros', 'Sem balançar o tronco']),
  ex('cable-lateral-raise', 'Elevação lateral na polia', 'shoulders', [], GYM, 'isolation', 1, ['shoulder'], ['Cabo passando à frente do corpo', 'Movimento lento na descida']),
  ex('rear-delt-fly', 'Crucifixo inverso com halteres', 'shoulders', ['back'], DB, 'isolation', 1, ['shoulder'], ['Tronco inclinado à frente', 'Abra os braços pensando em afastar as mãos']),
  ex('face-pull', 'Face pull na polia', 'shoulders', ['back'], GYM, 'isolation', 2, ['shoulder'], ['Corda na altura do rosto', 'Puxe abrindo as mãos ao lado das orelhas']),
  ex('pike-push-up', 'Flexão pike', 'shoulders', ['triceps'], ALL, 'compound', 0, ['shoulder', 'wrist'], ['Quadril alto, corpo em V invertido', 'Leve a cabeça à frente das mãos']),
  ex('prone-y-raise', 'Elevação em Y deitado', 'shoulders', ['back'], ALL, 'isolation', 0, ['shoulder'], ['De bruços, braços em Y', 'Eleve os braços sem tirar o peito do chão']),

  // Bíceps
  ex('barbell-curl', 'Rosca direta com barra', 'biceps', ['forearms'], GYM, 'isolation', 2, ['elbow', 'wrist'], ['Cotovelos colados ao corpo', 'Sem jogar o tronco para trás']),
  ex('dumbbell-curl', 'Rosca alternada com halteres', 'biceps', ['forearms'], DB, 'isolation', 1, ['elbow'], ['Gire o punho (supinação) ao subir', 'Desça em 2–3 s']),
  ex('hammer-curl', 'Rosca martelo', 'biceps', ['forearms'], DB, 'isolation', 1, ['elbow'], ['Pegada neutra', 'Cotovelos fixos']),
  ex('cable-curl', 'Rosca na polia', 'biceps', ['forearms'], GYM, 'isolation', 1, ['elbow'], ['Tensão constante', 'Cotovelos parados ao lado do corpo']),
  ex('incline-dumbbell-curl', 'Rosca inclinada com halteres', 'biceps', [], DB, 'isolation', 1, ['elbow', 'shoulder'], ['Banco a ~60°, braços pendurados', 'Mantenha os ombros para trás']),
  ex('chin-up', 'Barra fixa supinada', 'biceps', ['back', 'forearms'], BAR, 'compound', 0, ['elbow', 'shoulder'], ['Palmas viradas para você', 'Queixo acima da barra', 'Desça até estender os braços']),
  ex('backpack-curl', 'Rosca com mochila', 'biceps', ['forearms'], ['bodyweight'], 'isolation', 0, ['elbow'], ['Mochila com livros ou garrafas como carga', 'Cotovelos fixos ao lado do corpo']),

  // Tríceps
  ex('triceps-pushdown', 'Tríceps na polia', 'triceps', [], GYM, 'isolation', 2, ['elbow'], ['Cotovelos colados ao corpo', 'Estenda totalmente sem mover os ombros']),
  ex('overhead-dumbbell-extension', 'Tríceps francês com halter', 'triceps', [], DB, 'isolation', 1, ['elbow', 'shoulder'], ['Cotovelos apontando para cima', 'Desça o halter atrás da cabeça com controle']),
  ex('skull-crusher', 'Tríceps testa com barra', 'triceps', [], GYM, 'isolation', 2, ['elbow'], ['Barra desce em direção à testa', 'Cotovelos fixos']),
  ex('close-grip-bench-press', 'Supino fechado', 'triceps', ['chest', 'shoulders'], GYM, 'compound', 2.5, ['elbow', 'wrist', 'shoulder'], ['Mãos na largura dos ombros', 'Cotovelos próximos ao tronco']),
  ex('bench-dip', 'Mergulho no banco', 'triceps', ['chest', 'shoulders'], ALL, 'compound', 0, ['shoulder', 'elbow', 'wrist'], ['Mãos no banco ou cadeira firme', 'Desça até ~90° de cotovelo']),
  ex('diamond-push-up', 'Flexão diamante', 'triceps', ['chest', 'shoulders'], ALL, 'compound', 0, ['wrist', 'elbow'], ['Mãos juntas formando um losango', 'Cotovelos próximos ao corpo']),
  ex('dumbbell-kickback', 'Tríceps coice com halter', 'triceps', [], DB, 'isolation', 1, ['elbow'], ['Braço paralelo ao tronco', 'Estenda o cotovelo e segure 1 s']),

  // Antebraços
  ex('wrist-curl', 'Rosca de punho com halter', 'forearms', [], DB, 'isolation', 1, ['wrist'], ['Antebraço apoiado na coxa', 'Movimento só do punho']),
  ex('farmers-walk', 'Caminhada do fazendeiro', 'forearms', ['core', 'shoulders'], DB, 'compound', 2, ['wrist'], ['Halteres pesados ao lado do corpo', 'Ande com postura alta por 20–40 s']),
  ex('dead-hang', 'Suspensão na barra', 'forearms', ['back'], BAR, 'isolation', 0, ['shoulder'], ['Pendure-se com braços estendidos', 'Ombros ativos, sem relaxar totalmente']),
  ex('reverse-curl', 'Rosca inversa', 'forearms', ['biceps'], DB, 'isolation', 1, ['wrist', 'elbow'], ['Pegada pronada', 'Cotovelos fixos']),

  // Core
  ex('plank', 'Prancha', 'core', ['shoulders'], ALL, 'isolation', 0, [], ['Cotovelos sob os ombros', 'Glúteos contraídos, sem deixar o quadril cair']),
  ex('crunch', 'Abdominal supra', 'core', [], ALL, 'isolation', 0, ['neck'], ['Tire só as escápulas do chão', 'Não puxe a cabeça com as mãos']),
  ex('hanging-leg-raise', 'Elevação de pernas na barra', 'core', ['forearms'], BAR, 'isolation', 0, ['shoulder'], ['Sem balançar', 'Suba os joelhos ou pernas retas']),
  ex('cable-crunch', 'Abdominal na polia', 'core', [], GYM, 'isolation', 2, [], ['Ajoelhado, flexione o tronco', 'Quadril parado']),
  ex('dead-bug', 'Dead bug', 'core', [], ALL, 'isolation', 0, [], ['Lombar colada no chão', 'Estenda braço e perna opostos devagar']),
  ex('side-plank', 'Prancha lateral', 'core', ['glutes'], ALL, 'isolation', 0, ['shoulder'], ['Cotovelo sob o ombro', 'Corpo alinhado']),
  ex('lying-leg-raise', 'Elevação de pernas deitado', 'core', [], ALL, 'isolation', 0, ['lower_back'], ['Mãos sob o quadril', 'Desça as pernas sem tirar a lombar do chão']),
  ex('ab-wheel', 'Roda abdominal', 'core', ['shoulders'], GYM, 'isolation', 0, ['lower_back', 'shoulder'], ['Comece ajoelhado', 'Vá só até onde mantém a lombar neutra']),

  // Glúteos
  ex('hip-thrust', 'Elevação pélvica com barra', 'glutes', ['hamstrings'], GYM, 'compound', 2.5, ['hip'], ['Costas apoiadas no banco', 'Queixo para baixo e costelas fechadas', 'Segure 1 s no topo']),
  ex('glute-bridge', 'Ponte de glúteo', 'glutes', ['hamstrings'], ALL, 'isolation', 0, [], ['Pés perto do quadril', 'Suba contraindo os glúteos']),
  ex('dumbbell-hip-thrust', 'Elevação pélvica com halter', 'glutes', ['hamstrings'], DB, 'compound', 2, ['hip'], ['Halter sobre o quadril', 'Extensão completa do quadril no topo']),
  ex('cable-kickback', 'Coice de glúteo na polia', 'glutes', [], GYM, 'isolation', 1, ['hip'], ['Tronco estável', 'Estenda o quadril sem arquear a lombar']),
  ex('single-leg-glute-bridge', 'Ponte de glúteo unilateral', 'glutes', ['hamstrings'], ALL, 'isolation', 0, ['hip'], ['Uma perna estendida', 'Quadril nivelado']),
  ex('conventional-deadlift', 'Levantamento terra', 'glutes', ['hamstrings', 'back', 'quads', 'forearms'], GYM, 'compound', 2.5, ['lower_back', 'hip', 'knee'], ['Barra colada às canelas', 'Coluna neutra do início ao fim', 'Empurre o chão com os pés']),

  // Quadríceps
  ex('barbell-back-squat', 'Agachamento livre com barra', 'quads', ['glutes', 'hamstrings', 'core'], GYM, 'compound', 2.5, ['knee', 'lower_back', 'hip'], ['Pés na largura dos ombros', 'Joelhos seguem a direção dos pés', 'Desça com o tronco firme']),
  ex('leg-press', 'Leg press 45°', 'quads', ['glutes'], GYM, 'compound', 2.5, ['knee', 'hip'], ['Lombar sempre apoiada', 'Não trave os joelhos no topo']),
  ex('goblet-squat', 'Agachamento goblet', 'quads', ['glutes', 'core'], DB, 'compound', 2, ['knee'], ['Halter junto ao peito', 'Cotovelos entre os joelhos no fundo']),
  ex('bulgarian-split-squat', 'Agachamento búlgaro', 'quads', ['glutes'], ALL, 'compound', 2, ['knee', 'hip'], ['Pé de trás apoiado no banco', 'Desça na vertical']),
  ex('leg-extension', 'Cadeira extensora', 'quads', [], GYM, 'isolation', 2, ['knee'], ['Ajuste o eixo no joelho', 'Segure 1 s no topo']),
  ex('bodyweight-squat', 'Agachamento livre (peso corporal)', 'quads', ['glutes'], ALL, 'compound', 0, ['knee'], ['Calcanhares no chão', 'Desça até onde mantém a coluna neutra']),
  ex('walking-lunge', 'Avanço caminhando', 'quads', ['glutes', 'hamstrings'], ALL, 'compound', 2, ['knee', 'hip'], ['Passo longo', 'Joelho de trás quase toca o chão']),
  ex('hack-squat', 'Agachamento hack', 'quads', ['glutes'], GYM, 'compound', 2.5, ['knee'], ['Costas apoiadas', 'Desça com controle']),
  ex('step-up', 'Subida no banco', 'quads', ['glutes'], ALL, 'compound', 2, ['knee'], ['Banco na altura do joelho', 'Empurre com a perna de cima']),

  // Posteriores
  ex('romanian-deadlift', 'Levantamento terra romeno com barra', 'hamstrings', ['glutes', 'back', 'forearms'], GYM, 'compound', 2.5, ['lower_back', 'hip'], ['Joelhos levemente flexionados', 'Quadril vai para trás, barra rente às pernas', 'Coluna neutra']),
  ex('dumbbell-romanian-deadlift', 'Terra romeno com halteres', 'hamstrings', ['glutes', 'back'], DB, 'compound', 2, ['lower_back', 'hip'], ['Halteres rente às coxas', 'Desça até sentir alongar o posterior']),
  ex('lying-leg-curl', 'Mesa flexora', 'hamstrings', [], GYM, 'isolation', 2, ['knee'], ['Quadril colado no banco', 'Desça devagar']),
  ex('seated-leg-curl', 'Cadeira flexora', 'hamstrings', [], GYM, 'isolation', 2, ['knee'], ['Trave as coxas no apoio', 'Flexione totalmente']),
  ex('nordic-curl', 'Flexão nórdica', 'hamstrings', ['glutes'], ALL, 'isolation', 0, ['knee'], ['Calcanhares presos', 'Desça o mais devagar possível']),
  ex('single-leg-rdl', 'Stiff unilateral', 'hamstrings', ['glutes', 'core'], ALL, 'compound', 1, ['hip', 'ankle'], ['Quadril nivelado', 'Perna de trás alinhada ao tronco']),
  ex('sliding-leg-curl', 'Flexora deslizante no chão', 'hamstrings', ['glutes'], ALL, 'isolation', 0, ['knee'], ['Calcanhares sobre toalha em piso liso', 'Quadril elevado durante todo o movimento']),

  // Panturrilhas
  ex('standing-calf-raise', 'Panturrilha em pé na máquina', 'calves', [], GYM, 'isolation', 2, ['ankle'], ['Amplitude completa', 'Pausa de 1 s embaixo']),
  ex('seated-calf-raise', 'Panturrilha sentado', 'calves', [], GYM, 'isolation', 2, ['ankle'], ['Joelhos a 90°', 'Suba o máximo possível']),
  ex('single-leg-calf-raise', 'Panturrilha unilateral no degrau', 'calves', [], ALL, 'isolation', 0, ['ankle'], ['Calcanhar desce abaixo do degrau', 'Segure em algo para equilíbrio']),
  ex('dumbbell-calf-raise', 'Panturrilha em pé com halteres', 'calves', [], DB, 'isolation', 1, ['ankle'], ['Halteres ao lado do corpo', 'Suba e desça devagar']),
  ex('leg-press-calf-raise', 'Panturrilha no leg press', 'calves', [], GYM, 'isolation', 2, ['ankle'], ['Ponta dos pés na plataforma', 'Joelhos estendidos sem travar']),
  // os de cima vêm primeiro: são a preferência na montagem automática do plano
  ...EXTRA_EXERCISES,
]);

/** isometric/time-based exercises: reps count as seconds */
export const TIMED_EXERCISES: ReadonlySet<string> = new Set(['plank', 'side-plank', 'dead-hang', 'farmers-walk', 'plate-pinch', 'hollow-hold', 'stomach-vacuum', 'wall-sit', 'mountain-climber', 'jump-rope', 'sled-push', 'wrist-roller']);

const byId = new Map(EXERCISES.map((e) => [e.id, e]));

export function findExercise(id: string): Exercise | undefined {
  return byId.get(id);
}

export function isEquipmentCompatible(exercise: Exercise, equipment: Equipment): boolean {
  return exercise.equipment.includes(equipment);
}

/** matches a free-text entry (id or name, accent-insensitive) against an exercise */
export function matchesExerciseRef(exercise: Exercise, ref: string): boolean {
  const r = normalizeText(ref);
  if (!r) return false;
  if (r === exercise.id) return true;
  const name = normalizeText(exercise.name);
  return name === r || (r.length >= 4 && name.includes(r));
}

export function isAvoided(exercise: Exercise, interview: Pick<Interview, 'avoidedExercises'>): boolean {
  return interview.avoidedExercises.some((ref) => matchesExerciseRef(exercise, ref));
}

export function isPreferred(exercise: Exercise, interview: Pick<Interview, 'preferredExercises'>): boolean {
  return interview.preferredExercises.some((ref) => matchesExerciseRef(exercise, ref));
}

export function searchExercises(query: string): Exercise[] {
  const plain = (text: string): string => normalizeText(text).replace(/[^a-z0-9]+/g, ' ').trim();
  const q = plain(query);
  if (!q) return [...EXERCISES];
  const tokens = q.split(' ');
  const scored: Array<{ e: Exercise; score: number; idx: number }> = [];
  EXERCISES.forEach((e, idx) => {
    const name = plain(e.name);
    const alias = ALIASES[e.id] ?? '';
    const id = e.id.replace(/-/g, ' ');
    let score = 0;
    if (name === q || id === q) score = 100;
    else if (name.startsWith(q)) score = 80;
    else if (name.includes(q)) score = 60;
    else if (id.includes(q)) score = 50;
    else if (alias.includes(q)) score = 40;
    else if (tokens.every((t) => name.includes(t) || id.includes(t) || alias.includes(t))) score = 30;
    if (score && name.includes('unilateral') && !q.includes('unilateral')) score -= 5;
    if (score > 0) scored.push({ e, score, idx });
  });
  return scored.sort((a, b) => b.score - a.score || a.idx - b.idx).map((s) => s.e);
}

/**
 * Alternatives: same primary muscle, compatible equipment, not avoided.
 * Ordered to prefer exercises that stress *different* joints than the original, then same kind.
 */
export function alternativesFor(exerciseId: string, interview: Pick<Interview, 'equipment' | 'avoidedExercises'>): Exercise[] {
  const original = findExercise(exerciseId);
  if (!original) return [];
  const candidates = EXERCISES.filter(
    (e) => e.id !== original.id && !ON_REQUEST_ONLY.has(e.id) && e.primary === original.primary && isEquipmentCompatible(e, interview.equipment) && !isAvoided(e, interview),
  );
  const overlap = (e: Exercise): number => e.stresses.filter((s) => original.stresses.includes(s)).length;
  return candidates
    .map((e, idx) => ({ e, idx, overlap: overlap(e), sameKind: e.kind === original.kind ? 0 : 1 }))
    .sort((a, b) => a.overlap - b.overlap || a.sameKind - b.sameKind || a.idx - b.idx)
    .map((x) => x.e);
}
