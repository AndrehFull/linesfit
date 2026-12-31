import { describe, expect, it } from 'vitest';
import { interviewSchema, type BodyScan, type TrainingPlan, type Workout } from '@linesfit/contracts';
import { buildTimeline } from '../src/index.js';

const interview = interviewSchema.parse({ goal: 'hypertrophy', experience: 'intermediate', daysPerWeek: 3, sessionMinutes: 60, equipment: 'full_gym', sex: 'male', birthYear: 1994, heightCm: 178, weightKg: 84, activityLevel: 'moderate', measurements: { neckCm: 38 } });
const progress = (at: string, weightKg: number | null, measurements = {}) => ({ id: at, recordedAt: at, weightKg, measurements, notes: null });
const workout = (at: string, loadKg: number, status = 'completed') => ({ id: at + loadKg, status, startedAt: at, sets: [{ exerciseId: 'x', exerciseName: 'Supino', loadKg, repetitions: 8 }] }) as unknown as Workout;
const scan = (id: string, date: string, estimated: object, low: number) => ({ id, date, createdAt: `${date}T12:00:00.000Z`, status: 'complete', bodyFat: { low, high: low + 4, source: 'photo', disagree: false }, estimated, photos: [{ id, view: 'front' }] }) as unknown as BodyScan;
const plan = (version: number, at: string) => ({ version, status: 'archived', createdAt: at, content: { name: `P${version}` } }) as unknown as TrainingPlan;
const base = { timezone: 'America/Sao_Paulo', first: { interview, at: '2026-09-01T12:00:00.000Z' }, latest: interview, progress: [], scans: [], workouts: [], plans: [] };

describe('linha do tempo', () => {
  it('conta nova: só o começo', () => {
    expect(buildTimeline(base)).toMatchObject([{ date: '2026-09-01', events: [{ type: 'start' }], snapshot: { weightKg: 84 } }]);
  });
  it('agrupa por dia local, do mais novo ao mais antigo, com a foto no dia dela', () => {
    const t = buildTimeline({ ...base, progress: [progress('2026-10-02T01:30:00.000Z', 82)], scans: [scan('a', '2026-10-01', { waistCm: 90 }, 22)] });
    expect(t.map((d) => d.date)).toEqual(['2026-10-01', '2026-09-01']); // 22h30 em São Paulo ainda é dia 1
    expect(t[0]).toMatchObject({ weightKg: 82, scans: [{ id: 'a' }] });
    expect(t[1]).toMatchObject({ weightKg: null, scans: [] });
  });
  it('boneco de cada data usa o que se sabia ali e não mistura fita com foto', () => {
    const t = buildTimeline({
      ...base, progress: [progress('2026-10-10T12:00:00.000Z', 80, { waistCm: 85 })],
      scans: [scan('a', '2026-09-05', { waistCm: 92, chestCm: 100 }, 24), scan('b', '2026-11-01', { chestCm: 104 }, 18)],
    });
    const at = (d: string) => t.find((x) => x.date === d)!.snapshot;
    expect(at('2026-09-05')).toMatchObject({ weightKg: 84, bodyFatPct: 26, measurements: { waistCm: 85, chestCm: 100, neckCm: 38 }, estimatedKeys: ['chestCm'] });
    expect(at('2026-11-01')).toMatchObject({ weightKg: 80, bodyFatPct: 20, measurements: { waistCm: 85, chestCm: 104 } });
  });
  it('recorde só quando supera a carga anterior; treino em andamento não conta', () => {
    const t = buildTimeline({ ...base, workouts: [workout('2026-09-09T12:00:00.000Z', 90, 'in_progress'), workout('2026-09-08T12:00:00.000Z', 65), workout('2026-09-02T12:00:00.000Z', 60), workout('2026-09-05T12:00:00.000Z', 60), workout('2026-09-08T20:00:00.000Z', 70)] });
    expect(t.flatMap((d) => d.events.filter((e) => e.type === 'record').map((e) => [d.date, e]))).toEqual([['2026-09-08', { type: 'record', exercise: 'Supino', loadKg: 70, repetitions: 8, previousKg: 60 }]]);
  });
  it('vários ajustes de plano no mesmo dia viram um marco', () => {
    const t = buildTimeline({ ...base, plans: [plan(3, '2026-10-01T15:00:00.000Z'), plan(1, '2026-09-01T12:00:00.000Z'), plan(2, '2026-10-01T14:00:00.000Z')] });
    expect(t[0]!.events).toEqual([{ type: 'plan', name: 'P3', first: false }]);
    expect(t[1]!.events).toContainEqual({ type: 'plan', name: 'P1', first: true });
  });
});
