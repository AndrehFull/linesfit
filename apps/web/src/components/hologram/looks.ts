import type { MetricLine, MuscleState } from '@linesfit/contracts';
import { COLORS, LINE_COLORS } from '@/lib/muscles';

/** Cor da pele do holograma: azul um pouco mais profundo que o ciano, para os músculos "treinados" saltarem. */
export const SKIN_COLOR = '#2AA6FF';

/** Aparência de uma região muscular no holograma 3D. */
export interface MuscleLook {
  color: string;
  /** brilho base da superfície (0 ≈ invisível) */
  intensity: number;
  /** 1 = pulsa (foco do coach) */
  pulse: number;
  /** 1 = região selecionada (contorno + brilho extra) */
  selected: number;
  /** multiplicador quando outra região está selecionada (esmaece o resto) */
  dim: number;
}

/**
 * Estado → aparência. trained = ciano forte, recovering = violeta, focus = âmbar pulsando,
 * idle = quase invisível. Com seleção ativa, as demais regiões esmaecem.
 */
export function muscleLook(state: MuscleState['state'] | undefined, isSelected: boolean, anySelected: boolean): MuscleLook {
  const base = ((): Pick<MuscleLook, 'color' | 'intensity' | 'pulse'> => {
    switch (state) {
      case 'trained': return { color: COLORS.cyan, intensity: 1.6, pulse: 0 };
      case 'recovering': return { color: COLORS.violet, intensity: 1.35, pulse: 0 };
      case 'focus': return { color: COLORS.amber, intensity: 1.45, pulse: 1 };
      default: return { color: '#4F86AD', intensity: 0.12, pulse: 0 };
    }
  })();
  return {
    ...base,
    // selecionar uma região "idle" ainda precisa mostrá-la
    intensity: isSelected ? Math.max(base.intensity, 0.7) : base.intensity,
    selected: isSelected ? 1 : 0,
    dim: anySelected && !isSelected ? 0.28 : 1,
  };
}

/**
 * Aparência de uma hélice: a cor é a identidade da métrica (igual à legenda),
 * para as 4 linhas continuarem distintas; tendência desfavorável vira um alerta no ponto atual.
 */
export function helixLook(line: Pick<MetricLine, 'id' | 'favorable' | 'trend' | 'points'>): { color: string; opacity: number; alert: boolean; visible: boolean } {
  const opacity = line.favorable === true ? 1 : line.favorable === false ? 0.9 : line.trend === 'unknown' ? 0.55 : 0.75;
  return { color: LINE_COLORS[line.id], opacity, alert: line.favorable === false, visible: line.points.length > 0 };
}

export const ALERT_COLOR = COLORS.red;
