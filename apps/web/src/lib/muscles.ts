import type { MetricLine, MuscleGroup, MuscleState } from '@linesfit/contracts';
import { MUSCLE_LABEL, MUSCLE_STATE_LABEL } from './labels';

export const COLORS = {
  bg: '#05070D',
  cyan: '#3DE0FF',
  violet: '#8B7CFF',
  green: '#3DFFB0',
  amber: '#FFC24D',
  red: '#FF5C7A',
  idle: '#2A4A63',
} as const;

export interface MuscleVisual {
  color: string;
  /** 0–1: intensidade do brilho */
  intensity: number;
  pulse: boolean;
}

/** Estado muscular → cor/brilho no holograma. */
export function muscleVisual(state: MuscleState['state'] | undefined): MuscleVisual {
  switch (state) {
    case 'trained': return { color: COLORS.cyan, intensity: 1, pulse: false };
    case 'recovering': return { color: COLORS.violet, intensity: 0.8, pulse: false };
    case 'focus': return { color: COLORS.amber, intensity: 1, pulse: true };
    default: return { color: COLORS.idle, intensity: 0.28, pulse: false };
  }
}

export const LINE_COLORS: Record<MetricLine['id'], string> = {
  strength: COLORS.cyan,
  weight: COLORS.violet,
  nutrition: COLORS.amber,
  recovery: COLORS.green,
};

/** Cor e opacidade de uma linha helicoidal conforme a tendência. */
export function lineVisual(line: Pick<MetricLine, 'id' | 'favorable' | 'trend'>): { color: string; opacity: number } {
  if (line.favorable === false) return { color: COLORS.red, opacity: 0.95 };
  if (line.favorable === true) return { color: LINE_COLORS[line.id], opacity: 1 };
  return { color: LINE_COLORS[line.id], opacity: line.trend === 'unknown' ? 0.35 : 0.55 };
}

/** Resumo textual do estado muscular (para leitores de tela). */
export function musclesSummary(muscles: MuscleState[]): string {
  if (!muscles.length) return 'Sem dados musculares ainda.';
  const groups: Record<MuscleState['state'], string[]> = { trained: [], recovering: [], focus: [], idle: [] };
  for (const m of muscles) groups[m.state].push(MUSCLE_LABEL[m.muscle].toLowerCase());
  const parts = (Object.keys(groups) as MuscleState['state'][])
    .filter((k) => groups[k].length)
    .map((k) => `${MUSCLE_STATE_LABEL[k]}: ${groups[k].join(', ')}`);
  return `Holograma do corpo. ${parts.join('. ')}.`;
}

export function muscleState(muscles: MuscleState[], m: MuscleGroup): MuscleState | undefined {
  return muscles.find((x) => x.muscle === m);
}
