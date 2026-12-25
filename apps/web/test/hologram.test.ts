import { describe, expect, it } from 'vitest';
import type { MetricLine } from '@linesfit/contracts';
import { MUSCLE_GROUPS } from '@linesfit/contracts';
import { deriveProportions, lerpProportions } from '@/lib/body-proportions';
import { COLORS, LINE_COLORS } from '@/lib/muscles';
import {
  HELIX_TRACK, bodyLayout, bodyShellGeometry, helixData, muscleGeometries, musclePatches, ringAt, smoothRings, widthAt,
} from '@/components/hologram/geometry';
import { helixLook, muscleLook } from '@/components/hologram/looks';

const male = deriveProportions({ heightCm: 178, weightKg: 78, measurements: {} }, 'male');
const female = deriveProportions({ heightCm: 164, weightKg: 60, measurements: {} }, 'female');

describe('perfis do holograma', () => {
  it('Catmull-Rom mantém as pontas e interpola entre os anéis', () => {
    const rings = [{ y: 0, rx: 0.1, rz: 0.1 }, { y: 0.5, rx: 0.3, rz: 0.2 }, { y: 1, rx: 0.1, rz: 0.1 }];
    const s = smoothRings(rings, 4);
    expect(s).toHaveLength(9);
    expect(s[0]!.y).toBe(0);
    expect(s[s.length - 1]!.y).toBe(1);
    expect(ringAt(s, 0.5).rx).toBeCloseTo(0.3, 5);
    expect(ringAt(s, 0.25).rx).toBeGreaterThan(0.1);
  });

  it('tronco tem cintura: mais estreito que peito e quadril', () => {
    const l = bodyLayout(male, 'male');
    const w = widthAt(l.torso, male.y.waist);
    expect(w).toBeLessThan(widthAt(l.torso, male.y.chest));
    expect(w).toBeLessThan(widthAt(l.torso, male.y.hip - 0.03));
    // ombros arredondados: o tronco afina até o pescoço
    expect(widthAt(l.torso, male.y.shoulder + 0.05)).toBeLessThan(widthAt(l.torso, male.y.shoulder - 0.03));
  });

  it('membros afinam: bíceps > cotovelo, panturrilha > tornozelo', () => {
    const l = bodyLayout(male, 'male');
    expect(widthAt(l.upperArm, -0.5 * male.upperArmLen)).toBeGreaterThan(widthAt(l.upperArm, -male.upperArmLen));
    expect(widthAt(l.forearm, -0.2 * male.forearmLen)).toBeGreaterThan(widthAt(l.forearm, -male.forearmLen));
    expect(widthAt(l.thigh, -0.2 * l.thighLen)).toBeGreaterThan(widthAt(l.thigh, -l.thighLen));
    expect(widthAt(l.calf, -0.25 * l.calfLen)).toBeGreaterThan(widthAt(l.calf, -l.calfLen));
  });

  it('proporções diferem por sexo (quadril/ombro maior no feminino)', () => {
    const lm = bodyLayout(male, 'male');
    const lf = bodyLayout(female, 'female');
    const ratio = (p: typeof male, l: typeof lm) => widthAt(l.torso, p.y.hip - 0.03) / (l.armJoint[0] + p.deltoidR);
    expect(ratio(female, lf)).toBeGreaterThan(ratio(male, lm));
    expect(lf.armAngle).toBeLessThan(lm.armAngle);
  });

  it('casca única cobre do pé à cabeça e acompanha o slider de interpolação', () => {
    const g = bodyShellGeometry(male, bodyLayout(male, 'male'));
    g.computeBoundingBox();
    const bb = g.boundingBox!;
    expect(bb.max.y).toBeCloseTo(male.height, 1);
    expect(bb.min.y).toBeLessThan(0.08);
    expect(bb.max.x).toBeLessThan(0.45);
    expect(g.getAttribute('normal').count).toBe(g.getAttribute('position').count);

    const heavy = deriveProportions({ heightCm: 178, weightKg: 100, measurements: { waistCm: 104 } }, 'male');
    const mid = lerpProportions(male, heavy, 0.5);
    const wa = widthAt(bodyLayout(male).torso, male.y.waist);
    const wb = widthAt(bodyLayout(heavy).torso, heavy.y.waist);
    const wm = widthAt(bodyLayout(mid).torso, mid.y.waist);
    expect(wm).toBeGreaterThan(wa);
    expect(wm).toBeLessThan(wb);
  });

  it('as 11 regiões musculares têm superfície própria (com uv) sobre a pele', () => {
    const l = bodyLayout(male, 'male');
    const groups = new Set(musclePatches(male, l).map((p) => p.muscle));
    expect([...groups].sort()).toEqual([...MUSCLE_GROUPS].sort());
    const geos = muscleGeometries(male, l);
    for (const m of MUSCLE_GROUPS) {
      const g = geos.get(m);
      expect(g, m).toBeDefined();
      expect(g!.getAttribute('uv')).toBeDefined();
      expect(g!.getAttribute('position').count).toBeGreaterThan(50);
    }
  });
});

describe('estados musculares no holograma', () => {
  it('trained ciano forte, recovering violeta, focus âmbar pulsando, idle quase invisível', () => {
    const t = muscleLook('trained', false, false);
    const r = muscleLook('recovering', false, false);
    const f = muscleLook('focus', false, false);
    const i = muscleLook('idle', false, false);
    expect(t.color).toBe(COLORS.cyan);
    expect(r.color).toBe(COLORS.violet);
    expect(f.color).toBe(COLORS.amber);
    expect(f.pulse).toBe(1);
    expect(t.pulse + r.pulse + i.pulse).toBe(0);
    expect(i.intensity).toBeLessThan(0.2);
    expect(t.intensity).toBeGreaterThan(1);
    expect(muscleLook(undefined, false, false).intensity).toBe(i.intensity);
  });

  it('seleção destaca a região e esmaece o restante', () => {
    const sel = muscleLook('idle', true, true);
    expect(sel.selected).toBe(1);
    expect(sel.dim).toBe(1);
    expect(sel.intensity).toBeGreaterThan(0.5); // idle selecionado precisa aparecer
    const other = muscleLook('trained', false, true);
    expect(other.dim).toBeLessThan(0.5);
    expect(muscleLook('trained', false, false).dim).toBe(1);
  });
});

describe('hélices (estilo DNA)', () => {
  const line = (id: MetricLine['id'], n: number, favorable: boolean | null = true): MetricLine => ({
    id, label: id, unit: '', trend: n >= 3 ? 'up' : 'unknown', favorable,
    points: Array.from({ length: n }, (_, k) => ({ date: `2026-11-${String(k + 1).padStart(2, '0')}`, value: 10 + k })),
  });

  it('4 trilhas distintas (raio/fase) e cor de identidade igual à legenda', () => {
    const tracks = Object.values(HELIX_TRACK).map((t) => `${t.radius}:${t.phase.toFixed(3)}`);
    expect(new Set(tracks).size).toBe(4);
    const data = helixData([line('strength', 5), line('weight', 5), line('nutrition', 5), line('recovery', 5)]);
    const starts = data.map((d) => d.path[0]!.map((v) => v.toFixed(3)).join(','));
    expect(new Set(starts).size).toBe(4);
    expect(helixLook(line('weight', 5, false)).color).toBe(LINE_COLORS.weight);
    expect(helixLook(line('weight', 5, false)).alert).toBe(true);
  });

  it('sem dado, sem linha: vazia some, 1 ponto vira só esfera, caminho envelhece de 0 a 1', () => {
    const data = helixData([line('strength', 4), line('weight', 0), line('recovery', 1)]);
    expect(data[1]!.path).toHaveLength(0);
    expect(data[1]!.points).toHaveLength(0);
    expect(helixLook(line('weight', 0)).visible).toBe(false);
    expect(data[2]!.points).toHaveLength(1);
    expect(data[2]!.path).toHaveLength(0);
    const age = data[0]!.pathAge;
    expect(age[0]).toBe(0);
    expect(age[age.length - 1]).toBe(1);
    // valor maior → esfera maior
    const pts = data[0]!.points;
    expect(pts[pts.length - 1]!.size).toBeGreaterThan(pts[0]!.size);
  });
});

describe('simetria dos músculos', () => {
  it('cada região do lado esquerdo espelha a do direito e nenhuma dá a volta no membro', () => {
    const patches = musclePatches(male, bodyLayout(male, 'male'));
    const right = patches.filter((p) => p.side === 1);
    const left = patches.filter((p) => p.side === -1);
    expect(left).toHaveLength(right.length);
    right.forEach((r, i) => {
      expect(left[i]!.muscle).toBe(r.muscle);
      expect(left[i]!.theta0).toBeCloseTo(-r.theta0, 6);
      expect(left[i]!.theta1).toBeCloseTo(-r.theta1, 6);
    });
    for (const p of patches) expect(Math.abs(p.theta1 - p.theta0)).toBeLessThan(1);
  });
});
