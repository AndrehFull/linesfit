import { BufferGeometry, Float32BufferAttribute } from 'three';
import type { MetricLine, MuscleGroup } from '@linesfit/contracts';
import type { BodyProportions } from '@/lib/body-proportions';
import { dayNumber, extent, normalize } from '@/lib/series';

/* ================================================================== */
/* Pilha de anéis elípticos (forma orgânica, sem assets)               */
/* ================================================================== */

export interface Ring { y: number; rx: number; rz: number; z?: number }

function catmull(p0: number, p1: number, p2: number, p3: number, t: number) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

/** Suaviza a lista de anéis com Catmull-Rom. */
export function smoothRings(rings: Ring[], subdiv = 4): Ring[] {
  if (rings.length < 3) return rings;
  const out: Ring[] = [];
  const get = (i: number) => rings[Math.max(0, Math.min(rings.length - 1, i))]!;
  for (let i = 0; i < rings.length - 1; i++) {
    const a = get(i - 1), b = get(i), c = get(i + 1), d = get(i + 2);
    for (let s = 0; s < subdiv; s++) {
      const t = s / subdiv;
      out.push({
        y: catmull(a.y, b.y, c.y, d.y, t),
        rx: Math.max(0.001, catmull(a.rx, b.rx, c.rx, d.rx, t)),
        rz: Math.max(0.001, catmull(a.rz, b.rz, c.rz, d.rz, t)),
        z: catmull(a.z ?? 0, b.z ?? 0, c.z ?? 0, d.z ?? 0, t),
      });
    }
  }
  out.push(rings[rings.length - 1]!);
  return out;
}

/** Gera geometria fechada (com tampas) a partir de anéis ordenados de baixo para cima ou vice-versa. */
export function ringStackGeometry(input: Ring[], segments = 24, subdiv = 4): BufferGeometry {
  const rings = smoothRings(input, subdiv);
  const pos: number[] = [];
  const idx: number[] = [];
  for (const r of rings) {
    for (let j = 0; j < segments; j++) {
      const a = (j / segments) * Math.PI * 2;
      pos.push(Math.sin(a) * r.rx, r.y, Math.cos(a) * r.rz + (r.z ?? 0));
    }
  }
  const ascending = rings[rings.length - 1]!.y >= rings[0]!.y;
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < segments; j++) {
      const a = i * segments + j;
      const b = i * segments + ((j + 1) % segments);
      const c = (i + 1) * segments + j;
      const d = (i + 1) * segments + ((j + 1) % segments);
      if (ascending) idx.push(a, b, c, b, d, c);
      else idx.push(a, c, b, b, c, d);
    }
  }
  // tampas
  const first = rings[0]!;
  const last = rings[rings.length - 1]!;
  const bottom = pos.length / 3;
  pos.push(0, first.y, first.z ?? 0);
  const top = pos.length / 3;
  pos.push(0, last.y, last.z ?? 0);
  const lastRing = (rings.length - 1) * segments;
  for (let j = 0; j < segments; j++) {
    const j2 = (j + 1) % segments;
    if (ascending) {
      idx.push(bottom, j2, j);
      idx.push(top, lastRing + j, lastRing + j2);
    } else {
      idx.push(bottom, j, j2);
      idx.push(top, lastRing + j2, lastRing + j);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* ================================================================== */
/* Layout do corpo a partir das proporções                             */
/* ================================================================== */

export interface BodyLayout {
  torso: Ring[];
  neck: Ring[];
  upperArm: Ring[];
  forearm: Ring[];
  thigh: Ring[];
  calf: Ring[];
  head: { y: number; scale: [number, number, number] };
  hand: { scale: [number, number, number] };
  foot: { scale: [number, number, number] };
  armJoint: [number, number, number];
  armAngle: number;
  legJoint: [number, number, number];
  thighLen: number;
  calfLen: number;
}

export function bodyLayout(p: BodyProportions): BodyLayout {
  const { y } = p;
  const underBust = (y.waist + y.chest) / 2;
  const torso: Ring[] = [
    { y: y.crotch, rx: p.hip.rx * 0.8, rz: p.hip.rz * 0.78 },
    { y: (y.crotch + y.hip) / 2, rx: p.hip.rx * 0.96, rz: p.hip.rz * 0.96, z: -0.005 },
    { y: y.hip, rx: p.hip.rx, rz: p.hip.rz, z: -0.008 },
    { y: y.waist, rx: p.waist.rx, rz: p.waist.rz },
    { y: underBust, rx: (p.waist.rx + p.chest.rx) / 2, rz: (p.waist.rz + p.chest.rz) / 2 },
    { y: y.chest, rx: p.chest.rx, rz: p.chest.rz, z: 0.008 },
    { y: y.shoulder - 0.035, rx: Math.max(p.chest.rx, p.shoulderX * 1.02), rz: p.chest.rz * 0.86 },
    { y: y.shoulder + 0.01, rx: p.shoulderX * 0.78, rz: p.chest.rz * 0.62 },
    { y: y.shoulder + 0.04, rx: p.neckR * 1.5, rz: p.neckR * 1.3 },
  ];
  const neck: Ring[] = [
    { y: y.shoulder + 0.02, rx: p.neckR * 1.15, rz: p.neckR * 1.1 },
    { y: (y.shoulder + y.chin) / 2 + 0.01, rx: p.neckR, rz: p.neckR },
    { y: y.chin + 0.02, rx: p.neckR * 0.95, rz: p.neckR * 0.95, z: 0.005 },
  ];
  const L = p.upperArmLen;
  const upperArm: Ring[] = [
    { y: 0.02, rx: p.deltoidR * 0.6, rz: p.deltoidR * 0.6 },
    { y: -0.04 * L, rx: p.deltoidR * 0.82, rz: p.deltoidR * 0.8 },
    { y: -0.3 * L, rx: p.upperArmR * 1.02, rz: p.upperArmR * 1.06 },
    { y: -0.6 * L, rx: p.upperArmR * 0.96, rz: p.upperArmR },
    { y: -L, rx: p.forearmR * 0.8, rz: p.forearmR * 0.82 },
  ];
  const F = p.forearmLen;
  const forearm: Ring[] = [
    { y: 0.01, rx: p.forearmR * 0.82, rz: p.forearmR * 0.84 },
    { y: -0.25 * F, rx: p.forearmR, rz: p.forearmR * 0.92 },
    { y: -0.65 * F, rx: p.forearmR * 0.72, rz: p.forearmR * 0.62 },
    { y: -F, rx: p.wristR, rz: p.wristR * 0.7 },
  ];
  const legTop = y.crotch + 0.07;
  const T = legTop - y.knee;
  const thigh: Ring[] = [
    { y: 0, rx: p.thighR * 1.0, rz: p.thighR * 1.02 },
    { y: -0.18 * T, rx: p.thighR, rz: p.thighR * 1.02 },
    { y: -0.6 * T, rx: p.thighR * 0.8, rz: p.thighR * 0.84, z: 0.004 },
    { y: -T, rx: p.kneeR, rz: p.kneeR },
  ];
  const C = y.knee - y.ankle;
  const calf: Ring[] = [
    { y: 0.01, rx: p.kneeR * 0.98, rz: p.kneeR },
    { y: -0.28 * C, rx: p.calfR * 0.96, rz: p.calfR, z: -0.008 },
    { y: -0.7 * C, rx: p.calfR * 0.62, rz: p.calfR * 0.6 },
    { y: -C, rx: p.ankleR, rz: p.ankleR },
  ];
  return {
    torso, neck, upperArm, forearm, thigh, calf,
    head: { y: y.crown - p.headR * 1.08, scale: [p.headR * 0.82, p.headR * 1.08, p.headR * 0.95] },
    hand: { scale: [p.wristR * 1.15, p.handLen * 0.5, p.wristR * 0.55] },
    foot: { scale: [p.ankleR * 1.25, 0.032, 0.12] },
    armJoint: [p.shoulderX, y.shoulder - p.deltoidR * 0.45, 0],
    armAngle: 0.2,
    legJoint: [p.legX, legTop, 0],
    thighLen: T,
    calfLen: C,
  };
}

/* ================================================================== */
/* Regiões musculares                                                  */
/* ================================================================== */

export type Segment = 'torso' | 'upperArm' | 'forearm' | 'thigh' | 'calf';

export interface MuscleBlob {
  muscle: MuscleGroup;
  segment: Segment;
  /** -1 esquerda, 1 direita, 0 central */
  side: -1 | 0 | 1;
  position: [number, number, number];
  scale: [number, number, number];
}

/** Posições dos "volumes" de cada região, relativas ao segmento correspondente. */
export function muscleBlobs(p: BodyProportions, layout: BodyLayout): MuscleBlob[] {
  const { y } = p;
  const L = p.upperArmLen;
  const F = p.forearmLen;
  const T = layout.thighLen;
  const C = layout.calfLen;
  const out: MuscleBlob[] = [];
  const both = (b: Omit<MuscleBlob, 'side'>, mirrorX = true) => {
    for (const side of [-1, 1] as const) {
      out.push({ ...b, side, position: [mirrorX ? b.position[0] * side : b.position[0], b.position[1], b.position[2]] });
    }
  };
  both({ muscle: 'chest', segment: 'torso', position: [p.chest.rx * 0.44, y.chest + 0.025, p.chest.rz * 0.6], scale: [p.chest.rx * 0.44, 0.075, p.chest.rz * 0.42] });
  out.push({ muscle: 'core', segment: 'torso', side: 0, position: [0, (y.waist + y.chest) / 2 - 0.035, p.waist.rz * 0.58], scale: [p.waist.rx * 0.56, 0.135, p.waist.rz * 0.46] });
  both({ muscle: 'back', segment: 'torso', position: [p.chest.rx * 0.42, y.chest - 0.01, -p.chest.rz * 0.58], scale: [p.chest.rx * 0.5, 0.155, p.chest.rz * 0.42] });
  both({ muscle: 'shoulders', segment: 'torso', position: [layout.armJoint[0] + 0.005, y.shoulder - 0.02, 0], scale: [p.deltoidR * 1.0, p.deltoidR * 1.12, p.deltoidR * 1.02] });
  both({ muscle: 'glutes', segment: 'torso', position: [p.hip.rx * 0.42, y.hip - 0.035, -p.hip.rz * 0.52], scale: [p.hip.rx * 0.48, 0.1, p.hip.rz * 0.52] });
  both({ muscle: 'biceps', segment: 'upperArm', position: [0, -0.52 * L, p.upperArmR * 0.42], scale: [p.upperArmR * 0.74, L * 0.3, p.upperArmR * 0.68] }, false);
  both({ muscle: 'triceps', segment: 'upperArm', position: [0, -0.45 * L, -p.upperArmR * 0.42], scale: [p.upperArmR * 0.8, L * 0.34, p.upperArmR * 0.7] }, false);
  both({ muscle: 'forearms', segment: 'forearm', position: [0, -0.33 * F, 0], scale: [p.forearmR * 1.06, F * 0.36, p.forearmR * 1.0] }, false);
  both({ muscle: 'quads', segment: 'thigh', position: [0, -0.45 * T, p.thighR * 0.32], scale: [p.thighR * 0.9, T * 0.42, p.thighR * 0.76] }, false);
  both({ muscle: 'hamstrings', segment: 'thigh', position: [0, -0.5 * T, -p.thighR * 0.38], scale: [p.thighR * 0.8, T * 0.38, p.thighR * 0.66] }, false);
  both({ muscle: 'calves', segment: 'calf', position: [0, -0.3 * C, -p.calfR * 0.3], scale: [p.calfR * 0.86, C * 0.3, p.calfR * 0.76] }, false);
  return out;
}

/* ================================================================== */
/* Hélices de métricas                                                 */
/* ================================================================== */

export interface HelixPoint { position: [number, number, number]; size: number; date: string; value: number }
export interface HelixData { id: MetricLine['id']; path: Array<[number, number, number]>; points: HelixPoint[] }

const HELIX = { y0: 0.12, y1: 1.86, turns: 2.25, baseR: 0.6, stepR: 0.075, wobble: 0.05 };

/**
 * Converte linhas de métricas em hélices: altura = tempo (baixo = antigo), raio oscila com o valor.
 * Sem pontos → sem caminho e sem esferas (linha = dado real).
 */
export function helixData(lines: MetricLine[]): HelixData[] {
  const all = lines.flatMap((l) => l.points.map((p) => dayNumber(p.date)));
  if (!all.length) return lines.map((l) => ({ id: l.id, path: [], points: [] }));
  const dMin = Math.min(...all);
  const dMax = Math.max(...all);
  const span = Math.max(1, dMax - dMin);
  return lines.map((line, i) => {
    const pts = [...line.points].sort((a, b) => a.date.localeCompare(b.date));
    if (!pts.length) return { id: line.id, path: [], points: [] };
    const ext = extent(pts.map((p) => p.value));
    const phase = (i * Math.PI) / 2;
    const at = (u: number, v01: number): [number, number, number] => {
      const a = u * HELIX.turns * Math.PI * 2 + phase;
      const r = HELIX.baseR + i * HELIX.stepR + (v01 - 0.5) * HELIX.wobble;
      return [Math.sin(a) * r, HELIX.y0 + u * (HELIX.y1 - HELIX.y0), Math.cos(a) * r];
    };
    const us = pts.map((p) => (dayNumber(p.date) - dMin) / span);
    const vs = pts.map((p) => normalize(p.value, ext));
    const points: HelixPoint[] = pts.map((p, k) => ({ position: at(us[k]!, vs[k]!), size: 0.007 + vs[k]! * 0.008, date: p.date, value: p.value }));
    const path: Array<[number, number, number]> = [];
    if (pts.length >= 2) {
      const uStart = us[0]!;
      const uEnd = us[us.length - 1]!;
      const steps = Math.max(24, Math.round((uEnd - uStart) * 160));
      let k = 0;
      for (let s = 0; s <= steps; s++) {
        const u = uStart + ((uEnd - uStart) * s) / steps;
        while (k < us.length - 2 && us[k + 1]! < u) k++;
        const u0 = us[k]!, u1 = us[k + 1] ?? u0;
        const t = u1 > u0 ? (u - u0) / (u1 - u0) : 0;
        const v = vs[k]! + ((vs[k + 1] ?? vs[k]!) - vs[k]!) * Math.min(1, Math.max(0, t));
        path.push(at(u, v));
      }
    }
    return { id: line.id, path, points };
  });
}
