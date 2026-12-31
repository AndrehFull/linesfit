import { describe, expect, it } from 'vitest';
import type { MuscleState } from '@linesfit/contracts';
import {
  formatClock, formatDelta, formatKcal, formatKg, formatNumber, formatRelative, formatRepRange, formatRest,
  formatShortDate, localIsoDate, parseDecimal,
} from '@/lib/format';
import { COLORS, lineVisual, musclesSummary, muscleVisual } from '@/lib/muscles';
import { estimateMeasurement } from '@linesfit/contracts';
import { circumferenceToEllipse, deriveProportions, effectiveMeasurements, lerpProportions, DISPLAY_HEIGHT } from '@/lib/body-proportions';
import { ema, extent, normalize } from '@/lib/series';

describe('formatação pt-BR', () => {
  it('usa vírgula decimal e separador de milhar', () => {
    expect(formatNumber(1234.56, 1)).toBe('1.234,6');
    expect(formatKg(72.5)).toBe('72,5 kg');
    expect(formatKcal(2940.4)).toBe('2.940 kcal');
    expect(formatKg(null)).toBe('—');
  });
  it('formata deltas com sinal tipográfico', () => {
    expect(formatDelta(1.25, 'kg')).toBe('+1,3 kg');
    expect(formatDelta(-0.4, 'kg')).toBe('−0,4 kg');
    expect(formatDelta(0)).toBe('±0');
  });
  it('lê números digitados com vírgula', () => {
    expect(parseDecimal('72,5')).toBe(72.5);
    expect(parseDecimal(' 80 ')).toBe(80);
    expect(parseDecimal('')).toBeNull();
    expect(parseDecimal('abc')).toBeNull();
  });
  it('formata tempo, faixas e datas', () => {
    expect(formatClock(95)).toBe('01:35');
    expect(formatClock(-3)).toBe('00:00');
    expect(formatRepRange(8, 12)).toBe('8–12');
    expect(formatRepRange(10, 10)).toBe('10');
    expect(formatRest(90)).toBe('1min30');
    expect(formatRest(120)).toBe('2 min');
    expect(formatRest(45)).toBe('45s');
    expect(formatShortDate('2026-12-25')).toBe('25 dez');
    expect(localIsoDate(new Date(2026, 0, 5, 10))).toBe('2026-01-05');
  });
  it('datas relativas', () => {
    const now = new Date('2026-12-25T12:00:00Z');
    expect(formatRelative(new Date(now.getTime() - 30_000), now)).toBe('agora');
    expect(formatRelative(new Date(now.getTime() - 5 * 60_000), now)).toBe('há 5 min');
    expect(formatRelative(new Date(now.getTime() - 3 * 3_600_000), now)).toBe('há 3 h');
    expect(formatRelative(new Date(now.getTime() - 26 * 3_600_000), now)).toBe('ontem');
    expect(formatRelative(new Date(now.getTime() - 3 * 86_400_000), now)).toBe('há 3 dias');
  });
});

describe('músculo → cor', () => {
  it('mapeia cada estado para a cor da direção visual', () => {
    expect(muscleVisual('trained')).toEqual({ color: COLORS.cyan, intensity: 1, pulse: false });
    expect(muscleVisual('recovering').color).toBe(COLORS.violet);
    expect(muscleVisual('focus')).toMatchObject({ color: COLORS.amber, pulse: true });
    expect(muscleVisual('idle').intensity).toBeLessThan(0.5);
    expect(muscleVisual(undefined).color).toBe(COLORS.idle);
  });
  it('linhas: favorável usa cor própria, desfavorável vermelho, desconhecida esmaecida', () => {
    expect(lineVisual({ id: 'strength', favorable: true, trend: 'up' })).toEqual({ color: COLORS.cyan, opacity: 1 });
    expect(lineVisual({ id: 'weight', favorable: false, trend: 'down' }).color).toBe(COLORS.red);
    expect(lineVisual({ id: 'recovery', favorable: null, trend: 'unknown' }).opacity).toBeLessThan(0.5);
  });
  it('gera resumo textual acessível', () => {
    const muscles: MuscleState[] = [
      { muscle: 'chest', state: 'trained', weeklySets: 12, targetSets: 12, lastTrainedAt: null },
      { muscle: 'shoulders', state: 'focus', weeklySets: 4, targetSets: 10, lastTrainedAt: null },
    ];
    const s = musclesSummary(muscles);
    expect(s).toContain('Treinado: peito');
    expect(s).toContain('Foco do coach: ombros');
    expect(musclesSummary([])).toMatch(/Sem dados/);
  });
});

describe('proporções do corpo', () => {
  const base = { heightCm: 178, weightKg: 78, measurements: { chestCm: 100, waistCm: 82, hipCm: 97, armCm: 35, thighCm: 57, calfCm: 37, shouldersCm: 118, neckCm: 38 } };
  it('normaliza a altura e mantém relações das medidas', () => {
    const p = deriveProportions(base, 'male');
    expect(p.height).toBe(DISPLAY_HEIGHT);
    expect(p.chest.rx).toBeGreaterThan(p.waist.rx);
    expect(p.y.crown).toBeGreaterThan(p.y.shoulder);
    expect(p.y.shoulder).toBeGreaterThan(p.y.hip);
    expect(p.y.knee).toBeGreaterThan(p.y.ankle);
    const bigger = deriveProportions({ ...base, measurements: { ...base.measurements, armCm: 42 } }, 'male');
    expect(bigger.upperArmR).toBeGreaterThan(p.upperArmR);
  });
  it('estima medidas ausentes por sexo e IMC', () => {
    const f = estimateMeasurement('hipCm', 165, 60, 'female');
    const m = estimateMeasurement('hipCm', 165, 60, 'male');
    expect(f).toBeGreaterThan(m);
    const heavier = estimateMeasurement('waistCm', 175, 100, 'male');
    expect(heavier).toBeGreaterThan(estimateMeasurement('waistCm', 175, 70, 'male'));
    const eff = effectiveMeasurements({ heightCm: 170, weightKg: 70, measurements: { waistCm: 80 } }, 'male');
    expect(eff.waistCm).toBe(80);
    expect(eff.chestCm).toBeGreaterThan(70);
  });
  it('converte circunferência em elipse coerente', () => {
    const e = circumferenceToEllipse(100, 1.35);
    expect(e.rx / e.rz).toBeCloseTo(1.35, 5);
    expect(Math.PI * (e.rx + e.rz)).toBeCloseTo(100, 5);
  });
  it('interpola proporções entre primeira medição e hoje', () => {
    const a = deriveProportions({ ...base, measurements: { ...base.measurements, waistCm: 90 } }, 'male');
    const b = deriveProportions(base, 'male');
    expect(lerpProportions(a, b, 0).waist.rx).toBeCloseTo(a.waist.rx);
    expect(lerpProportions(a, b, 1).waist.rx).toBeCloseTo(b.waist.rx);
    const mid = lerpProportions(a, b, 0.5).waist.rx;
    expect(mid).toBeCloseTo((a.waist.rx + b.waist.rx) / 2);
    expect(lerpProportions(a, b, 2).waist.rx).toBeCloseTo(b.waist.rx); // clamp
  });
});

describe('séries', () => {
  it('EMA suaviza e começa no primeiro valor', () => {
    const e = ema([10, 20], 0.5);
    expect(e).toEqual([10, 15]);
    expect(extent([3, 1, 2])).toEqual([1, 3]);
    expect(extent([5])).toEqual([4, 6]);
    expect(normalize(2, [1, 3])).toBe(0.5);
  });
});
