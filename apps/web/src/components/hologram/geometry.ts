import { BufferGeometry, Euler, Float32BufferAttribute, Matrix4, Quaternion, Vector3 } from 'three';
import type { MetricLine, MuscleGroup, Sex } from '@linesfit/contracts';
import type { BodyProportions } from '@/lib/body-proportions';
import { dayNumber, extent, normalize } from '@/lib/series';

/* ================================================================== */
/* Perfis: anéis (seções transversais) suavizados por Catmull-Rom       */
/* ================================================================== */

/**
 * Seção transversal de um segmento do corpo.
 * `rz` = profundidade frontal (+z), `rzB` = profundidade dorsal (−z),
 * `z` = deslocamento do centro, `n` = expoente de superelipse (2 = elipse; >2 = mais "quadrado").
 */
export interface Ring { y: number; rx: number; rz: number; rzB?: number; z?: number; n?: number }

function catmull(p0: number, p1: number, p2: number, p3: number, t: number) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

/** Suaviza a lista de anéis com Catmull-Rom (interpola todos os campos). */
export function smoothRings(rings: Ring[], subdiv = 4): Ring[] {
  if (rings.length < 3) return rings;
  const out: Ring[] = [];
  const get = (i: number) => rings[Math.max(0, Math.min(rings.length - 1, i))]!;
  const f = (r: Ring, k: 'rzB' | 'z' | 'n') => (k === 'rzB' ? r.rzB ?? r.rz : k === 'n' ? r.n ?? 2 : r.z ?? 0);
  for (let i = 0; i < rings.length - 1; i++) {
    const a = get(i - 1), b = get(i), c = get(i + 1), d = get(i + 2);
    for (let s = 0; s < subdiv; s++) {
      const t = s / subdiv;
      out.push({
        y: catmull(a.y, b.y, c.y, d.y, t),
        rx: Math.max(0.002, catmull(a.rx, b.rx, c.rx, d.rx, t)),
        rz: Math.max(0.002, catmull(a.rz, b.rz, c.rz, d.rz, t)),
        rzB: Math.max(0.002, catmull(f(a, 'rzB'), f(b, 'rzB'), f(c, 'rzB'), f(d, 'rzB'), t)),
        z: catmull(f(a, 'z'), f(b, 'z'), f(c, 'z'), f(d, 'z'), t),
        n: Math.max(1.6, catmull(f(a, 'n'), f(b, 'n'), f(c, 'n'), f(d, 'n'), t)),
      });
    }
  }
  const last = rings[rings.length - 1]!;
  out.push({ ...last, rzB: last.rzB ?? last.rz, z: last.z ?? 0, n: last.n ?? 2 });
  return out;
}

/** Anel interpolado linearmente na altura `y` (anéis ordenados em qualquer direção). */
export function ringAt(rings: Ring[], y: number): Ring {
  const asc = rings[rings.length - 1]!.y >= rings[0]!.y;
  const n = rings.length;
  for (let i = 0; i < n - 1; i++) {
    const a = rings[i]!, b = rings[i + 1]!;
    const lo = Math.min(a.y, b.y), hi = Math.max(a.y, b.y);
    if (y >= lo && y <= hi) {
      const t = hi > lo ? (y - a.y) / (b.y - a.y) : 0;
      const l = (p: number, q: number) => p + (q - p) * t;
      return { y, rx: l(a.rx, b.rx), rz: l(a.rz, b.rz), rzB: l(a.rzB ?? a.rz, b.rzB ?? b.rz), z: l(a.z ?? 0, b.z ?? 0), n: l(a.n ?? 2, b.n ?? 2) };
    }
  }
  const edge = (asc ? y < rings[0]!.y : y > rings[0]!.y) ? rings[0]! : rings[n - 1]!;
  return { ...edge, y };
}

/** Ponto da superfície do anel no ângulo θ (θ = 0 → frente/+z, θ = π/2 → +x). */
export function sectionPoint(r: Ring, theta: number, out: [number, number, number] = [0, 0, 0]): [number, number, number] {
  const s = Math.sin(theta);
  const c = Math.cos(theta);
  const e = 2 / (r.n ?? 2);
  out[0] = r.rx * Math.sign(s) * Math.abs(s) ** e;
  out[1] = r.y;
  out[2] = (c >= 0 ? r.rz : r.rzB ?? r.rz) * Math.sign(c) * Math.abs(c) ** e + (r.z ?? 0);
  return out;
}

/* ================================================================== */
/* Geometria: casca contínua (tubo com tampas) a partir dos perfis      */
/* ================================================================== */

/** Gera um sólido fechado a partir de anéis ordenados (suavizados internamente). */
export function ringStackGeometry(input: Ring[], segments = 24, subdiv = 4): BufferGeometry {
  const rings = smoothRings(input, subdiv);
  const pos: number[] = [];
  const idx: number[] = [];
  const p: [number, number, number] = [0, 0, 0];
  for (const r of rings) {
    for (let j = 0; j < segments; j++) {
      sectionPoint(r, (j / segments) * Math.PI * 2, p);
      pos.push(p[0], p[1], p[2]);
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

/** Junta geometrias indexadas (position/normal/uv opcionais) numa só — 1 draw call. */
export function mergeGeometries(list: BufferGeometry[]): BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const withUv = list.length > 0 && list.every((g) => !!g.getAttribute('uv'));
  let offset = 0;
  for (const g of list) {
    const P = g.getAttribute('position');
    const N = g.getAttribute('normal');
    const U = g.getAttribute('uv');
    for (let i = 0; i < P.count; i++) {
      pos.push(P.getX(i), P.getY(i), P.getZ(i));
      if (N) nor.push(N.getX(i), N.getY(i), N.getZ(i));
      else nor.push(0, 1, 0);
      if (withUv && U) uv.push(U.getX(i), U.getY(i));
    }
    const I = g.getIndex();
    if (I) for (let i = 0; i < I.count; i++) idx.push(I.getX(i) + offset);
    else for (let i = 0; i < P.count; i++) idx.push(i + offset);
    offset += P.count;
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  if (withUv) out.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  out.setIndex(idx);
  out.computeBoundingSphere();
  return out;
}

/* ================================================================== */
/* Layout anatômico a partir das proporções (puro, testável)            */
/* ================================================================== */

export type Segment = 'torso' | 'neck' | 'head' | 'upperArm' | 'forearm' | 'hand' | 'thigh' | 'calf' | 'foot';

export interface BodyLayout {
  sex: Sex;
  torso: Ring[];
  neck: Ring[];
  head: Ring[];
  upperArm: Ring[];
  forearm: Ring[];
  hand: Ring[];
  thigh: Ring[];
  calf: Ring[];
  foot: Ring[];
  armJoint: [number, number, number];
  armAngle: number;
  legJoint: [number, number, number];
  thighLen: number;
  calfLen: number;
  footLen: number;
}

/**
 * Perfis anatômicos (seções transversais) de cada segmento.
 * Tudo deriva de `BodyProportions` (altura/peso/medidas) + ajustes suaves por sexo.
 */
export function bodyLayout(p: BodyProportions, sex: Sex = 'male'): BodyLayout {
  const { y } = p;
  const F = sex === 'female';
  const hip = p.hip, waist = p.waist, chest = p.chest;
  const gluteK = F ? 1.1 : 1.04;
  const bustK = F ? 1.16 : 1.06;
  const armpitY = y.shoulder - 0.07;
  const jointX = Math.max(p.shoulderX, chest.rx * (F ? 0.86 : 0.9));
  const upperChestRx = chest.rx * 0.94;

  const torso: Ring[] = [
    { y: y.crotch - 0.025, rx: hip.rx * 0.42, rz: hip.rz * 0.4, rzB: hip.rz * 0.45 },
    { y: y.crotch + 0.01, rx: hip.rx * 0.86, rz: hip.rz * 0.78, rzB: hip.rz * 0.95 * gluteK },
    { y: y.hip - 0.03, rx: hip.rx, rz: hip.rz * 0.86, rzB: hip.rz * 1.02 * gluteK, n: 2.05 },
    { y: (y.hip + y.waist) / 2, rx: (hip.rx + waist.rx) / 2 * (F ? 0.98 : 1), rz: (hip.rz + waist.rz) / 2, rzB: (hip.rz + waist.rz) / 2 * 0.92 },
    { y: y.waist, rx: waist.rx, rz: waist.rz, rzB: waist.rz * 0.86, n: 2.05 },
    { y: (y.waist + y.chest) / 2, rx: (waist.rx + chest.rx) / 2, rz: (waist.rz + chest.rz) / 2, rzB: (waist.rz + chest.rz) / 2 * 0.9, n: 2.1 },
    { y: y.chest - 0.01, rx: chest.rx, rz: chest.rz * bustK, rzB: chest.rz * 0.92, n: 2.15, z: 0.004 },
    { y: armpitY, rx: upperChestRx, rz: chest.rz * 0.98, rzB: chest.rz * 0.9, n: 2.2 },
    { y: y.shoulder - 0.025, rx: jointX * 0.86, rz: chest.rz * 0.8, rzB: chest.rz * 0.82, n: 2.15 },
    { y: y.shoulder + 0.008, rx: jointX * 0.68, rz: chest.rz * 0.56, rzB: chest.rz * 0.64, n: 2.05 },
    { y: y.shoulder + 0.032, rx: jointX * 0.46, rz: p.neckR * 1.2, rzB: p.neckR * 1.5 },
    { y: y.shoulder + 0.055, rx: p.neckR * (F ? 1.15 : 1.25), rz: p.neckR * 1.02, rzB: p.neckR * 1.15 },
    { y: y.shoulder + 0.075, rx: p.neckR * 1.02, rz: p.neckR * 0.98, rzB: p.neckR * 1.0 },
  ];

  const neck: Ring[] = [
    { y: y.shoulder + 0.0, rx: p.neckR * 1.15, rz: p.neckR * 1.05, rzB: p.neckR * 1.2 },
    { y: (y.shoulder + y.chin) / 2 + 0.01, rx: p.neckR, rz: p.neckR * 0.95, z: 0.006 },
    { y: y.chin + 0.03, rx: p.neckR * 0.95, rz: p.neckR * 0.9, z: 0.012 },
  ];

  const h = p.headR;
  const Hh = y.crown - y.chin;
  const hy = (f: number) => y.chin + f * Hh;
  const head: Ring[] = [
    { y: hy(-0.02), rx: h * 0.12, rz: h * 0.12, z: h * 0.36 },
    { y: hy(0.03), rx: h * 0.3, rz: h * 0.28, rzB: h * 0.3, z: h * 0.34 },
    { y: hy(0.15), rx: h * (F ? 0.5 : 0.57), rz: h * 0.48, rzB: h * 0.52, z: h * 0.18 },
    { y: hy(0.34), rx: h * 0.66, rz: h * 0.68, rzB: h * 0.72, z: h * 0.06 },
    { y: hy(0.56), rx: h * 0.72, rz: h * 0.8, rzB: h * 0.9, z: 0 },
    { y: hy(0.78), rx: h * 0.68, rz: h * 0.74, rzB: h * 0.86, z: -h * 0.03 },
    { y: hy(0.94), rx: h * 0.48, rz: h * 0.52, rzB: h * 0.62, z: -h * 0.04 },
    { y: hy(1.0), rx: h * 0.1, rz: h * 0.1, z: -h * 0.04 },
  ];

  const L = p.upperArmLen;
  const dR = p.deltoidR * (F ? 0.92 : 1.0);
  const aR = p.upperArmR;
  const upperArm: Ring[] = [
    { y: 0.045, rx: dR * 0.35, rz: dR * 0.35 },
    { y: 0.02, rx: dR * 0.82, rz: dR * 0.78 },
    { y: -0.05 * L, rx: dR * 1.0, rz: dR * 0.9 },
    { y: -0.22 * L, rx: dR * 0.88, rz: aR * 1.0 },
    { y: -0.45 * L, rx: aR * 0.96, rz: aR * 1.02, rzB: aR * 1.04 },
    { y: -0.62 * L, rx: aR * 0.92, rz: aR * 1.1, rzB: aR * 0.98 },
    { y: -0.86 * L, rx: p.forearmR * 0.86, rz: aR * 0.82, rzB: aR * 0.86 },
    { y: -L, rx: p.forearmR * 0.78, rz: p.forearmR * 0.74 },
    { y: -L - 0.022, rx: p.forearmR * 0.4, rz: p.forearmR * 0.4 },
  ];
  const Fa = p.forearmLen;
  const fR = p.forearmR;
  const forearm: Ring[] = [
    { y: 0.02, rx: fR * 0.5, rz: fR * 0.5 },
    { y: 0, rx: fR * 0.84, rz: fR * 0.8 },
    { y: -0.2 * Fa, rx: fR * 1.02, rz: fR * 0.92 },
    { y: -0.45 * Fa, rx: fR * 0.86, rz: fR * 0.78 },
    { y: -0.78 * Fa, rx: fR * 0.66, rz: fR * 0.56 },
    { y: -Fa, rx: p.wristR * 1.0, rz: p.wristR * 0.7 },
    { y: -Fa - 0.012, rx: p.wristR * 0.6, rz: p.wristR * 0.45 },
  ];
  // mão: lâmina fina no eixo x (palma voltada para a coxa), larga em z
  const hl = p.handLen;
  const w = p.wristR;
  const hand: Ring[] = [
    { y: 0.01, rx: w * 0.4, rz: w * 0.55 },
    { y: -0.04 * hl, rx: w * 0.62, rz: w * 0.95 },
    { y: -0.38 * hl, rx: w * 0.58, rz: w * 1.35 },
    { y: -0.62 * hl, rx: w * 0.48, rz: w * 1.22 },
    { y: -0.9 * hl, rx: w * 0.36, rz: w * 0.85 },
    { y: -hl, rx: w * 0.12, rz: w * 0.25 },
  ];

  const legTop = y.crotch + 0.075;
  const T = legTop - y.knee;
  const tR = p.thighR;
  const thigh: Ring[] = [
    { y: 0.04, rx: tR * 0.55, rz: tR * 0.55 },
    { y: 0, rx: tR * 1.0, rz: tR * 1.0, rzB: tR * 1.04 },
    { y: -0.22 * T, rx: tR * 0.98, rz: tR * 1.04, rzB: tR * 1.0 },
    { y: -0.55 * T, rx: tR * 0.84, rz: tR * 0.9, rzB: tR * 0.86, z: 0.004 },
    { y: -0.86 * T, rx: p.kneeR * 1.06, rz: p.kneeR * 1.08, z: 0.006 },
    { y: -T, rx: p.kneeR, rz: p.kneeR, z: 0.004 },
  ];
  const C = y.knee - y.ankle;
  const cR = p.calfR;
  const calf: Ring[] = [
    { y: 0.022, rx: p.kneeR * 0.7, rz: p.kneeR * 0.7 },
    { y: 0, rx: p.kneeR * 0.98, rz: p.kneeR * 0.95 },
    { y: -0.24 * C, rx: cR * 0.98, rz: cR * 0.78, rzB: cR * 1.18, z: -0.004 },
    { y: -0.42 * C, rx: cR * 0.9, rz: cR * 0.72, rzB: cR * 1.0 },
    { y: -0.72 * C, rx: cR * 0.62, rz: cR * 0.58, rzB: cR * 0.62 },
    { y: -C, rx: p.ankleR, rz: p.ankleR },
    { y: -C - 0.02, rx: p.ankleR * 0.7, rz: p.ankleR * 0.65 },
  ];
  // pé: perfil ao longo do comprimento (eixo −y local); depois girado para apontar em +z
  const footLen = 0.15 * p.height;
  const ar = p.ankleR;
  const foot: Ring[] = [
    { y: 0.012, rx: ar * 0.6, rz: ar * 0.6 },
    { y: 0, rx: ar * 0.95, rz: ar * 1.0 },
    { y: -0.3 * footLen, rx: ar * 1.15, rz: ar * 0.95 },
    { y: -0.68 * footLen, rx: ar * 1.4, rz: ar * 0.62 },
    { y: -0.92 * footLen, rx: ar * 1.15, rz: ar * 0.42 },
    { y: -footLen, rx: ar * 0.5, rz: ar * 0.24 },
  ];

  return {
    sex, torso, neck, head, upperArm, forearm, hand, thigh, calf, foot,
    armJoint: [jointX, y.shoulder - dR * 0.68, -0.004],
    armAngle: F ? 0.17 : 0.2,
    legJoint: [p.legX, legTop, 0],
    thighLen: T,
    calfLen: C,
    footLen,
  };
}

/** Largura (rx) do perfil numa altura — útil para testes de silhueta. */
export function widthAt(rings: Ring[], y: number): number {
  return ringAt(smoothRings(rings, 4), y).rx;
}

/* ================================================================== */
/* Montagem: matrizes de cada peça (articulações) e geometria única     */
/* ================================================================== */

export interface Piece { segment: Segment; side: -1 | 0 | 1; matrix: Matrix4 }

function mat(pos: [number, number, number], rot: [number, number, number] = [0, 0, 0]): Matrix4 {
  return new Matrix4().compose(new Vector3(...pos), new Quaternion().setFromEuler(new Euler(...rot)), new Vector3(1, 1, 1));
}

/** Posiciona cada segmento no espaço do corpo (pose "A" relaxada). */
export function bodyPieces(p: BodyProportions, l: BodyLayout): Piece[] {
  const out: Piece[] = [
    { segment: 'torso', side: 0, matrix: new Matrix4() },
    { segment: 'neck', side: 0, matrix: new Matrix4() },
    { segment: 'head', side: 0, matrix: new Matrix4() },
  ];
  for (const side of [-1, 1] as const) {
    const [ax, ay, az] = l.armJoint;
    const arm = mat([ax * side, ay, az], [0, 0, l.armAngle * side]);
    const fore = arm.clone().multiply(mat([0, -p.upperArmLen, 0], [-0.14, 0, -0.07 * side]));
    const hand = fore.clone().multiply(mat([0, -p.forearmLen - 0.006, 0.004], [0, -0.55 * side, -0.03 * side]));
    const [lx, ly, lz] = l.legJoint;
    const thigh = mat([lx * side, ly, lz], [0, 0, 0.035 * side]);
    const calf = thigh.clone().multiply(mat([0, -l.thighLen, 0], [0, 0, -0.035 * side]));
    const foot = calf.clone().multiply(mat([0, -l.calfLen + p.ankleR * 0.15, -0.045], [-Math.PI / 2, 0, 0]));
    out.push(
      { segment: 'upperArm', side, matrix: arm },
      { segment: 'forearm', side, matrix: fore },
      { segment: 'hand', side, matrix: hand },
      { segment: 'thigh', side, matrix: thigh },
      { segment: 'calf', side, matrix: calf },
      { segment: 'foot', side, matrix: foot },
    );
  }
  return out;
}

const SEG_RES: Record<Segment, [number, number]> = {
  torso: [44, 5], neck: [24, 3], head: [32, 4], upperArm: [24, 4], forearm: [20, 4], hand: [16, 3], thigh: [28, 4], calf: [24, 4], foot: [16, 3],
};

/** Casca completa do corpo numa única geometria (1 draw call por passe). */
export function bodyShellGeometry(p: BodyProportions, l: BodyLayout): BufferGeometry {
  const cache = new Map<Segment, BufferGeometry>();
  const parts: BufferGeometry[] = [];
  for (const piece of bodyPieces(p, l)) {
    let g = cache.get(piece.segment);
    if (!g) {
      const [seg, sub] = SEG_RES[piece.segment];
      g = ringStackGeometry(l[piece.segment], seg, sub);
      cache.set(piece.segment, g);
    }
    parts.push(g.clone().applyMatrix4(piece.matrix));
  }
  const merged = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  cache.forEach((g) => g.dispose());
  return merged;
}

/* ================================================================== */
/* Músculos: superfícies que acompanham a pele                          */
/* ================================================================== */

export interface MusclePatch {
  muscle: MuscleGroup;
  segment: Segment;
  side: -1 | 0 | 1;
  /** faixa vertical (coordenadas locais do segmento) */
  y0: number;
  y1: number;
  /** centro angular em v=0 e v=1 (interpolado) */
  theta0: number;
  theta1: number;
  /** meia-largura angular em v=0 e v=1 */
  half0: number;
  half1: number;
  /** volume do ventre muscular (unidades de cena) */
  bulge: number;
}

/** Desenho das 11 regiões (MuscleGroup) sobre os perfis. Lado: +1 = direita da cena (+x). */
export function musclePatches(p: BodyProportions, l: BodyLayout): MusclePatch[] {
  const { y } = p;
  const F = l.sex === 'female';
  const L = p.upperArmLen, Fa = p.forearmLen, T = l.thighLen, C = l.calfLen;
  const out: MusclePatch[] = [];
  const PI = Math.PI;
  for (const s of [-1, 1] as const) {
    // tronco
    out.push({ muscle: 'chest', segment: 'torso', side: s, y0: y.chest - (F ? 0.055 : 0.045), y1: y.shoulder - 0.055, theta0: s * 0.44, theta1: s * 0.7, half0: 0.46, half1: 0.4, bulge: F ? 0.006 : 0.011 });
    out.push({ muscle: 'back', segment: 'torso', side: s, y0: y.waist + 0.01, y1: y.shoulder - 0.06, theta0: s * (PI - 0.5), theta1: s * (PI - 0.85), half0: 0.22, half1: 0.62, bulge: 0.009 });
    out.push({ muscle: 'glutes', segment: 'torso', side: s, y0: y.crotch - 0.005, y1: y.hip + 0.045, theta0: s * (PI - 0.5), theta1: s * (PI - 0.55), half0: 0.5, half1: 0.42, bulge: F ? 0.011 : 0.01 });
    // braço
    // deltoide em três feixes (anterior, lateral, posterior) convergindo para a inserção
    out.push({ muscle: 'shoulders', segment: 'upperArm', side: s, y0: 0.025, y1: -0.34 * L, theta0: s * 0.5, theta1: s * 0.95, half0: 0.62, half1: 0.22, bulge: 0.006 });
    out.push({ muscle: 'shoulders', segment: 'upperArm', side: s, y0: 0.035, y1: -0.4 * L, theta0: s * PI / 2, theta1: s * PI / 2, half0: 0.66, half1: 0.22, bulge: 0.008 });
    out.push({ muscle: 'shoulders', segment: 'upperArm', side: s, y0: 0.025, y1: -0.34 * L, theta0: s * (PI - 0.5), theta1: s * (PI - 0.95), half0: 0.62, half1: 0.22, bulge: 0.006 });
    out.push({ muscle: 'biceps', segment: 'upperArm', side: s, y0: -0.3 * L, y1: -0.9 * L, theta0: s * 0.15, theta1: s * 0.05, half0: 0.7, half1: 0.55, bulge: 0.009 });
    out.push({ muscle: 'triceps', segment: 'upperArm', side: s, y0: -0.2 * L, y1: -0.88 * L, theta0: s * (PI - 0.45), theta1: s * (PI - 0.2), half0: 0.85, half1: 0.6, bulge: 0.008 });
    out.push({ muscle: 'forearms', segment: 'forearm', side: s, y0: -0.02 * Fa, y1: -0.68 * Fa, theta0: s * 0.7, theta1: s * 0.5, half0: 1.75, half1: 1.0, bulge: 0.006 });
    // perna
    out.push({ muscle: 'quads', segment: 'thigh', side: s, y0: -0.05 * T, y1: -0.9 * T, theta0: s * 0.3, theta1: s * 0.05, half0: 1.3, half1: 0.75, bulge: 0.011 });
    out.push({ muscle: 'hamstrings', segment: 'thigh', side: s, y0: -0.12 * T, y1: -0.86 * T, theta0: s * (PI - 0.1), theta1: s * PI, half0: 1.0, half1: 0.7, bulge: 0.009 });
    out.push({ muscle: 'calves', segment: 'calf', side: s, y0: -0.04 * C, y1: -0.6 * C, theta0: s * (PI - 0.05), theta1: s * PI, half0: 1.25, half1: 0.7, bulge: 0.01 });
  }
  // tronco central
  out.push({ muscle: 'core', segment: 'torso', side: 0, y0: y.hip + 0.0, y1: y.chest - 0.065, theta0: 0, theta1: 0, half0: 0.42, half1: 0.56, bulge: 0.007 });
  out.push({ muscle: 'back', segment: 'torso', side: 0, y0: y.chest - 0.02, y1: y.shoulder + 0.045, theta0: PI, theta1: PI, half0: 0.22, half1: 0.95, bulge: 0.006 }); // trapézio
  return out;
}

const EPS = 0.0035;

/** Geometria de uma região (grade u×v com uv; u atravessa, v desce o músculo), já deslocada para fora da pele. */
export function patchGeometry(rings: Ring[], patch: MusclePatch, nu = 14, nv = 16): BufferGeometry {
  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  const surf = (yy: number, th: number) => sectionPoint(ringAt(rings, yy), th, [0, 0, 0]);
  const dy = Math.abs(patch.y1 - patch.y0) * 0.01 + 0.0005;
  const dt = 0.01;
  for (let j = 0; j < nv; j++) {
    const v = j / (nv - 1);
    const yy = patch.y0 + (patch.y1 - patch.y0) * v;
    const half = patch.half0 + (patch.half1 - patch.half0) * v;
    const tc = patch.theta0 + (patch.theta1 - patch.theta0) * v;
    for (let i = 0; i < nu; i++) {
      const u = i / (nu - 1);
      const th = tc + (u - 0.5) * 2 * half;
      const P = surf(yy, th);
      const a = surf(yy, th + dt), b = surf(yy, th - dt), c = surf(yy + dy, th), d = surf(yy - dy, th);
      const tx = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
      const ty = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
      let nx = ty[1]! * tx[2]! - ty[2]! * tx[1]!;
      let ny = ty[2]! * tx[0]! - ty[0]! * tx[2]!;
      let nz = ty[0]! * tx[1]! - ty[1]! * tx[0]!;
      const zc = ringAt(rings, yy).z ?? 0;
      if (nx * P[0] + nz * (P[2] - zc) < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const len = Math.hypot(nx, ny, nz) || 1;
      const bell = Math.sin(Math.PI * u) ** 0.9 * Math.sin(Math.PI * Math.min(1, v * 1.08)) ** 0.7;
      const off = EPS + patch.bulge * bell;
      pos.push(P[0] + (nx / len) * off, P[1] + (ny / len) * off, P[2] + (nz / len) * off);
      uvs.push(u, v);
    }
  }
  for (let j = 0; j < nv - 1; j++) {
    for (let i = 0; i < nu - 1; i++) {
      const a = j * nu + i, b = a + 1, c = a + nu, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Uma geometria por grupo muscular (esquerda + direita juntas), no espaço do corpo. */
export function muscleGeometries(p: BodyProportions, l: BodyLayout): Map<MuscleGroup, BufferGeometry> {
  const pieces = bodyPieces(p, l);
  const smooth = new Map<Segment, Ring[]>();
  const ringsOf = (s: Segment) => {
    let r = smooth.get(s);
    if (!r) { r = smoothRings(l[s], SEG_RES[s][1]); smooth.set(s, r); }
    return r;
  };
  const byMuscle = new Map<MuscleGroup, BufferGeometry[]>();
  for (const patch of musclePatches(p, l)) {
    const piece = pieces.find((x) => x.segment === patch.segment && (patch.segment === 'torso' || x.side === patch.side));
    if (!piece) continue;
    const g = patchGeometry(ringsOf(patch.segment), { ...patch, bulge: patch.bulge * p.definition }).applyMatrix4(piece.matrix);
    const list = byMuscle.get(patch.muscle) ?? [];
    list.push(g);
    byMuscle.set(patch.muscle, list);
  }
  const out = new Map<MuscleGroup, BufferGeometry>();
  byMuscle.forEach((list, m) => {
    out.set(m, mergeGeometries(list));
    list.forEach((g) => g.dispose());
  });
  return out;
}

/* ================================================================== */
/* Hélices de métricas (estilo DNA: dois pares entrelaçados)            */
/* ================================================================== */

export interface HelixPoint { position: [number, number, number]; size: number; date: string; value: number; /** 0–1 normalizado na própria série */ level: number }
export interface HelixData {
  id: MetricLine['id'];
  path: Array<[number, number, number]>;
  /** 0 (mais antigo) → 1 (mais recente) para cada vértice do caminho */
  pathAge: number[];
  points: HelixPoint[];
  radius: number;
  phase: number;
}

export const HELIX = { y0: 0.16, y1: 1.8, turns: 1.6, wobble: 0.03 };

/** Raio e fase por linha: força/peso formam um par (fases opostas); nutrição/recuperação o par externo. */
export const HELIX_TRACK: Record<MetricLine['id'], { radius: number; phase: number }> = {
  strength: { radius: 0.5, phase: 0 },
  weight: { radius: 0.5, phase: Math.PI },
  nutrition: { radius: 0.585, phase: Math.PI / 2 },
  recovery: { radius: 0.585, phase: (3 * Math.PI) / 2 },
};

export function helixPosition(id: MetricLine['id'], u: number, v01: number): [number, number, number] {
  const tr = HELIX_TRACK[id];
  const a = u * HELIX.turns * Math.PI * 2 + tr.phase;
  const r = tr.radius + (v01 - 0.5) * HELIX.wobble;
  return [Math.sin(a) * r, HELIX.y0 + u * (HELIX.y1 - HELIX.y0), Math.cos(a) * r];
}

/**
 * Converte linhas de métricas em hélices: altura = tempo (baixo = antigo), raio oscila com o valor.
 * Sem pontos → sem caminho e sem esferas; 1 ponto → só a esfera (linha = dado real).
 */
export function helixData(lines: MetricLine[]): HelixData[] {
  const all = lines.flatMap((l) => l.points.map((p) => dayNumber(p.date)));
  const empty = (l: MetricLine): HelixData => ({ id: l.id, path: [], pathAge: [], points: [], ...HELIX_TRACK[l.id] });
  if (!all.length) return lines.map(empty);
  const dMin = Math.min(...all);
  const dMax = Math.max(...all);
  const span = Math.max(1, dMax - dMin);
  return lines.map((line) => {
    const pts = [...line.points].sort((a, b) => a.date.localeCompare(b.date));
    if (!pts.length) return empty(line);
    const ext = extent(pts.map((p) => p.value));
    const us = pts.map((p) => (dMax === dMin ? 1 : (dayNumber(p.date) - dMin) / span));
    const vs = pts.map((p) => normalize(p.value, ext));
    const points: HelixPoint[] = pts.map((p, k) => ({ position: helixPosition(line.id, us[k]!, vs[k]!), size: 0.008 + vs[k]! * 0.009, date: p.date, value: p.value, level: vs[k]! }));
    const path: Array<[number, number, number]> = [];
    const pathAge: number[] = [];
    if (pts.length >= 2) {
      const uStart = us[0]!;
      const uEnd = us[us.length - 1]!;
      const steps = Math.max(24, Math.round((uEnd - uStart) * 200));
      let k = 0;
      for (let s = 0; s <= steps; s++) {
        const u = uStart + ((uEnd - uStart) * s) / steps;
        while (k < us.length - 2 && us[k + 1]! < u) k++;
        const u0 = us[k]!, u1 = us[k + 1] ?? u0;
        const t = u1 > u0 ? (u - u0) / (u1 - u0) : 0;
        const tt = Math.min(1, Math.max(0, t));
        const e = tt * tt * (3 - 2 * tt); // suaviza o valor entre registros
        const v = vs[k]! + ((vs[k + 1] ?? vs[k]!) - vs[k]!) * e;
        path.push(helixPosition(line.id, u, v));
        pathAge.push(s / steps);
      }
    }
    return { id: line.id, path, pathAge, points, ...HELIX_TRACK[line.id] };
  });
}
