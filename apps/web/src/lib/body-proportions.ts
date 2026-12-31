import type { BodySnapshot, Measurements, Sex } from '@linesfit/contracts';
import { estimateMeasurement, MEASURE_KEYS } from '@linesfit/contracts';
import { clamp } from './format';

/** Altura de exibição do holograma (unidades de cena). */
export const DISPLAY_HEIGHT = 1.8;

export interface Ellipse { rx: number; rz: number }

/** Proporções do corpo em unidades de cena (altura normalizada para DISPLAY_HEIGHT). */
export interface BodyProportions {
  height: number;
  headR: number;
  neckR: number;
  /** distância do centro até a articulação do ombro */
  shoulderX: number;
  deltoidR: number;
  chest: Ellipse;
  waist: Ellipse;
  hip: Ellipse;
  upperArmR: number;
  forearmR: number;
  wristR: number;
  thighR: number;
  kneeR: number;
  calfR: number;
  ankleR: number;
  /** marcos verticais */
  y: { crown: number; chin: number; shoulder: number; chest: number; waist: number; hip: number; crotch: number; knee: number; ankle: number };
  upperArmLen: number;
  forearmLen: number;
  handLen: number;
  /** relevo dos músculos: 1 = normal; sobe com pouca gordura */
  definition: number;
  /** afastamento lateral do centro da coxa */
  legX: number;
}

type MeasureKey = keyof Measurements;
export type FullMeasurements = Record<MeasureKey, number>;
/** Medida efetiva (cm): informada se existir, senão estimada. */
export function effectiveMeasurements(s: Pick<BodySnapshot, 'heightCm' | 'weightKg' | 'measurements'>, sex: Sex): FullMeasurements {
  const out = {} as FullMeasurements;
  MEASURE_KEYS.forEach((k) => {
    out[k] = s.measurements[k] ?? estimateMeasurement(k, s.heightCm, s.weightKg, sex);
  });
  return out;
}

/** Converte circunferência em semi-eixos de elipse com razão rx:rz. */
export function circumferenceToEllipse(circ: number, ratio = 1.35): Ellipse {
  const sum = circ / Math.PI; // aproximação a + b ≈ C/π
  return { rx: (sum * ratio) / (1 + ratio), rz: sum / (1 + ratio) };
}

/** 20% (homem) ou 28% (mulher) = relevo normal; 10 pontos a menos deixam 40% mais marcado. */
export function definitionFor(bodyFatPct: number | null, sex: Sex): number {
  if (bodyFatPct === null) return 1;
  return clamp(1 + ((sex === 'male' ? 20 : 28) - bodyFatPct) * 0.04, 0.35, 1.5);
}

export function deriveProportions(snapshot: Pick<BodySnapshot, 'heightCm' | 'weightKg' | 'measurements'> & { bodyFatPct?: number | null }, sex: Sex): BodyProportions {
  const H = DISPLAY_HEIGHT;
  const heightCm = clamp(snapshot.heightCm, 120, 230);
  const s = H / heightCm; // unidades por cm
  const m = effectiveMeasurements({ ...snapshot, heightCm }, sex);
  const limb = (c: number, lo: number, hi: number) => clamp((c / (2 * Math.PI)) * s, lo * H, hi * H);
  const torso = (c: number, ratio: number) => {
    const e = circumferenceToEllipse(c, ratio);
    return { rx: clamp(e.rx * s, 0.06 * H, 0.2 * H), rz: clamp(e.rz * s, 0.045 * H, 0.16 * H) };
  };

  const chest = torso(m.chestCm, sex === 'male' ? 1.38 : 1.3);
  const waist = torso(m.waistCm, 1.3);
  const hip = torso(m.hipCm, sex === 'male' ? 1.3 : 1.38);
  const upperArmR = limb(m.armCm, 0.022, 0.05);
  const deltoid = circumferenceToEllipse(m.shouldersCm, 1.25);
  const shoulderOuter = clamp(deltoid.rx * s, chest.rx * 1.02, 0.2 * H);
  const thighR = limb(m.thighCm, 0.035, 0.075);
  const calfR = limb(m.calfCm, 0.024, 0.05);
  const female = sex === 'female';

  return {
    height: H,
    headR: 0.064 * H,
    neckR: limb(m.neckCm, 0.024, 0.05),
    shoulderX: Math.max(chest.rx * 0.82, shoulderOuter - upperArmR * 1.1),
    deltoidR: upperArmR * 1.35,
    chest, waist, hip,
    upperArmR,
    forearmR: upperArmR * 0.86,
    wristR: upperArmR * 0.5,
    thighR,
    kneeR: thighR * 0.62,
    calfR,
    ankleR: calfR * 0.55,
    y: {
      crown: H,
      chin: 0.868 * H,
      shoulder: (female ? 0.812 : 0.818) * H,
      chest: 0.725 * H,
      waist: (female ? 0.615 : 0.625) * H,
      hip: 0.53 * H,
      crotch: 0.47 * H,
      knee: 0.285 * H,
      ankle: 0.045 * H,
    },
    upperArmLen: 0.186 * H,
    forearmLen: 0.146 * H,
    handLen: 0.1 * H,
    definition: definitionFor(snapshot.bodyFatPct ?? null, sex),
    legX: Math.max(thighR * 0.98, hip.rx * 0.48),
  };
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Interpola proporções (slider "primeira medição ↔ hoje"). */
export function lerpProportions(a: BodyProportions, b: BodyProportions, t: number): BodyProportions {
  const k = clamp(t, 0, 1);
  const walk = (x: unknown, y: unknown): unknown => {
    if (typeof x === 'number' && typeof y === 'number') return lerp(x, y, k);
    if (x && y && typeof x === 'object' && typeof y === 'object') {
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(x)) out[key] = walk((x as Record<string, unknown>)[key], (y as Record<string, unknown>)[key]);
      return out;
    }
    return k < 0.5 ? x : y;
  };
  return walk(a, b) as BodyProportions;
}

/** Interpola dois snapshots diretamente (útil para exibir medidas no slider). */
export function lerpSnapshot(a: BodySnapshot, b: BodySnapshot, t: number, sex: Sex): { weightKg: number; measurements: FullMeasurements } {
  const k = clamp(t, 0, 1);
  const ma = effectiveMeasurements(a, sex);
  const mb = effectiveMeasurements(b, sex);
  const measurements = {} as FullMeasurements;
  (Object.keys(ma) as MeasureKey[]).forEach((key) => { measurements[key] = lerp(ma[key], mb[key], k); });
  return { weightKg: lerp(a.weightKg, b.weightKg, k), measurements };
}
