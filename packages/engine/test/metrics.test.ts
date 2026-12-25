import { describe, expect, it } from 'vitest';
import { alertSchema, metricLineSchema, muscleStateSchema, statusSignalSchema, type TrainingPlanContent } from '@linesfit/contracts';
import { computeMetricLines, computeMuscleStates, computeStatusSignals, detectAlerts, estimateOneRepMax, streakWeeks, weightTrend } from '../src/index.js';
import { TARGETS, checkIn, daysAgo, history, interview, localDateOf, meal, pe, plan, weighIn, workout } from './fixtures.js';

const benchPlan: TrainingPlanContent = {
  name: 'Teste', split: 'Upper/Lower', weeks: 6, deload: false,
  days: [
    { key: 'A', name: 'Superior', focus: ['chest'], exercises: [pe('barbell-bench-press', 3, 8, 10), pe('seated-cable-row', 3)] },
    { key: 'B', name: 'Inferior', focus: ['quads'], exercises: [pe('barbell-back-squat', 3, 6, 10)] },
    { key: 'C', name: 'Superior 2', focus: ['back'], exercises: [pe('lat-pulldown', 3)] },
    { key: 'D', name: 'Inferior 2', focus: ['hamstrings'], exercises: [pe('romanian-deadlift', 3)] },
  ],
};

describe('estimateOneRepMax', () => {
  it('Epley até 12 reps, limitado acima', () => {
    expect(estimateOneRepMax(100, 1)).toBe(100);
    expect(estimateOneRepMax(100, 10)).toBe(133.3);
    expect(estimateOneRepMax(100, 12)).toBe(140);
    expect(estimateOneRepMax(100, 25)).toBe(140);
    expect(estimateOneRepMax(0, 10)).toBe(0);
    expect(estimateOneRepMax(100, 0)).toBe(0);
  });
});

describe('weightTrend', () => {
  it('sem dados → null', () => {
    expect(weightTrend([])).toEqual({ emaKg: null, weeklyRatePct: null });
    expect(weightTrend([weighIn(daysAgo(0), null)])).toEqual({ emaKg: null, weeklyRatePct: null });
  });
  it('peso estável → taxa 0', () => {
    const p = [0, 3, 6, 9, 12].map((d) => weighIn(daysAgo(d), 80));
    expect(weightTrend(p)).toEqual({ emaKg: 80, weeklyRatePct: 0 });
  });
  it('EMA α=0,25 e taxa negativa em perda', () => {
    expect(weightTrend([weighIn(daysAgo(7), 80), weighIn(daysAgo(0), 84)]).emaKg).toBe(81);
    const p = Array.from({ length: 22 }, (_, i) => weighIn(daysAgo(21 - i), 80 - i * 0.1));
    const t = weightTrend(p);
    expect(t.weeklyRatePct).toBeLessThan(-0.4);
    expect(t.weeklyRatePct).toBeGreaterThan(-1.2);
    expect(t.emaKg).toBeGreaterThan(77.9);
  });
  it('menos de 6 dias de janela → taxa null', () => {
    expect(weightTrend([weighIn(daysAgo(2), 80), weighIn(daysAgo(0), 81)]).weeklyRatePct).toBeNull();
  });
});

describe('computeStatusSignals', () => {
  it('sempre 4 áreas válidas; sem dados → insufficient_data', () => {
    const s = computeStatusSignals(history());
    expect(s.map((x) => x.area)).toEqual(['training', 'nutrition', 'recovery', 'body']);
    for (const x of s) {
      expect(statusSignalSchema.safeParse(x).success).toBe(true);
      expect(x.level).toBe('insufficient_data');
      expect(x.headline.length).toBeLessThan(40);
    }
  });

  it('training: aderência alta → on_track; baixa → off_track', () => {
    const p = plan(benchPlan, 30);
    const many = [1, 3, 5, 7, 8, 10, 12].map((d) => workout(daysAgo(d), { 'barbell-bench-press': [{ load: 60, reps: 8 }] }));
    const s1 = computeStatusSignals(history({ activePlan: p, workouts: many }))[0]!;
    expect(s1.level).toBe('on_track');
    expect(s1.value).toBe(88);
    const s2 = computeStatusSignals(history({ activePlan: p, workouts: many.slice(0, 3) }))[0]!;
    expect(s2.level).toBe('off_track');
  });

  it('training: plano recém-criado → insufficient_data', () => {
    expect(computeStatusSignals(history({ activePlan: plan(benchPlan, 1) }))[0]!.level).toBe('insufficient_data');
  });

  it('nutrition: na meta → on_track; muito acima → off_track; poucos dias → insufficient', () => {
    const days = [1, 2, 3, 4, 5, 6, 7];
    const ok = days.map((d) => meal(daysAgo(d), 2500, 165));
    expect(computeStatusSignals(history({ nutritionTargets: TARGETS, meals: ok }))[1]!.level).toBe('on_track');
    const over = days.map((d) => meal(daysAgo(d), 3300, 165));
    const s = computeStatusSignals(history({ nutritionTargets: TARGETS, meals: over }))[1]!;
    expect(s.level).toBe('off_track');
    expect(s.headline).toMatch(/acima/);
    expect(computeStatusSignals(history({ nutritionTargets: TARGETS, meals: ok.slice(0, 2) }))[1]!.level).toBe('insufficient_data');
    const lowProt = days.map((d) => meal(daysAgo(d), 2500, 120));
    expect(computeStatusSignals(history({ nutritionTargets: TARGETS, meals: lowProt }))[1]!.level).toBe('off_track');
  });

  it('recovery: check-ins bons → on_track; ruins → off_track', () => {
    const good = [0, 1, 2].map((d) => checkIn(localDateOf(daysAgo(d))));
    expect(computeStatusSignals(history({ checkIns: good }))[2]!.level).toBe('on_track');
    const bad = [0, 1, 2].map((d) => checkIn(localDateOf(daysAgo(d)), { sleepQuality: 1, energy: 1, soreness: 5 }));
    expect(computeStatusSignals(history({ checkIns: bad }))[2]!.level).toBe('off_track');
  });

  it('body: taxa dentro da faixa do objetivo → on_track; contrária → off_track', () => {
    const gaining = Array.from({ length: 15 }, (_, i) => weighIn(daysAgo(28 - i * 2), 80 * (1 + 0.0025 * ((i * 2) / 7))));
    const hyp = computeStatusSignals(history({ progress: gaining }))[3]!;
    expect(hyp.level).toBe('on_track');
    expect(hyp.unit).toBe('%/sem');
    const loss = computeStatusSignals(history({ progress: gaining, interview: interview({ goal: 'fat_loss' }) }))[3]!;
    expect(loss.level).toBe('off_track');
  });
});

describe('detectAlerts', () => {
  const kinds = (input: Parameters<typeof detectAlerts>[0]) => detectAlerts(input).map((a) => a.kind);

  it('nenhum alerta sem dados', () => {
    expect(detectAlerts(history())).toEqual([]);
  });

  it('estagnação: e1RM sem aumento em 3 sessões/≥ 2 semanas', () => {
    const ws = [28, 21, 14, 7, 0].map((d) => workout(daysAgo(d), { 'barbell-bench-press': [{ load: 60, reps: 10 }, { load: 60, reps: 9 }] }));
    const alerts = detectAlerts(history({ activePlan: plan(benchPlan, 30), workouts: ws }));
    const st = alerts.find((a) => a.kind === 'stagnation');
    expect(st).toBeDefined();
    expect(st!.exerciseId).toBe('barbell-bench-press');
    expect(st!.dedupeKey).toBe('stagnation:barbell-bench-press:2026-W52');
    expect(alertSchema.safeParse(st).success).toBe(true);
  });

  it('sem estagnação quando a carga sobe', () => {
    const ws = [28, 21, 14, 7, 0].map((d, i) => workout(daysAgo(d), { 'barbell-bench-press': [{ load: 60 + i * 2.5, reps: 10 }] }));
    expect(kinds(history({ activePlan: plan(benchPlan, 30), workouts: ws }))).not.toContain('stagnation');
  });

  it('esforço alto: RPE ≥ 9 por 2 semanas', () => {
    const ws = [1, 3, 5, 8, 10, 12].map((d) => workout(daysAgo(d), { 'seated-cable-row': [{ load: 50, reps: 8, rpe: 9.5 }, { load: 50, reps: 8, rpe: 9 }] }));
    const a = detectAlerts(history({ activePlan: plan(benchPlan, 30), workouts: ws })).find((x) => x.kind === 'high_effort');
    expect(a).toBeDefined();
    expect(a!.evidence.join(' ')).toMatch(/RPE/);
  });

  it('esforço alto: queda de e1RM > 5%', () => {
    const ws = [
      workout(daysAgo(26), { 'barbell-back-squat': [{ load: 100, reps: 8 }] }),
      workout(daysAgo(18), { 'barbell-back-squat': [{ load: 100, reps: 8 }] }),
      workout(daysAgo(9), { 'barbell-back-squat': [{ load: 92.5, reps: 8 }] }),
      workout(daysAgo(5), { 'barbell-back-squat': [{ load: 90, reps: 8 }] }),
    ];
    expect(kinds(history({ activePlan: plan(benchPlan, 40), workouts: ws }))).toContain('high_effort');
  });

  it('esforço alto: uma única sessão fraca não basta (ruído)', () => {
    const ws = [
      workout(daysAgo(30), { 'barbell-back-squat': [{ load: 100, reps: 8 }] }),
      workout(daysAgo(20), { 'barbell-back-squat': [{ load: 100, reps: 8 }] }),
      workout(daysAgo(5), { 'barbell-back-squat': [{ load: 90, reps: 8 }] }),
    ];
    expect(kinds(history({ activePlan: plan(benchPlan, 40), workouts: ws }))).not.toContain('high_effort');
  });

  it('volta de pausa: sem high_effort nem low_adherence (só missed_workouts)', () => {
    const before = [40, 37, 35, 33, 30, 28, 26, 23, 21, 19, 16].map((d) => workout(daysAgo(d), { 'barbell-back-squat': [{ load: 100, reps: 8 }] }));
    const k = kinds(history({ activePlan: plan(benchPlan, 42), workouts: before }));
    expect(k).toContain('missed_workouts');
    expect(k).not.toContain('low_adherence');
    expect(k).not.toContain('high_effort');
  });

  it('estagnação: exercício 2x/semana também é detectado (janela por dias, não por 3 sessões)', () => {
    const ws = [27, 24, 20, 17, 13, 10, 6, 3].map((d, i) => workout(daysAgo(d), { 'barbell-bench-press': [{ load: 60, reps: i === 2 ? 10 : 9 }, { load: 60, reps: 8 }] }));
    const st = detectAlerts(history({ activePlan: plan(benchPlan, 30), workouts: ws })).find((a) => a.kind === 'stagnation');
    expect(st?.exerciseId).toBe('barbell-bench-press');
    expect(st!.message).toMatch(/60 kg × 10, 8/);
  });

  it('sem estagnação quando as séries de trás evoluem no topo da faixa (best set limitado pela faixa)', () => {
    const reps = [[10, 8, 7], [10, 8, 8], [10, 9, 8], [10, 9, 9], [10, 10, 9]];
    const ws = [28, 21, 14, 7, 0].map((d, i) => workout(daysAgo(d), { 'barbell-bench-press': reps[i]!.map((r) => ({ load: 60, reps: r })) }));
    expect(kinds(history({ activePlan: plan(benchPlan, 30), workouts: ws }))).not.toContain('stagnation');
  });

  it('perda de gordura: estagnação de força não gera alerta (manter força é o objetivo no déficit)', () => {
    const ws = [28, 21, 14, 7, 0].map((d) => workout(daysAgo(d), { 'barbell-bench-press': [{ load: 60, reps: 10 }, { load: 60, reps: 9 }] }));
    expect(kinds(history({ activePlan: plan(benchPlan, 30), workouts: ws, interview: interview({ goal: 'fat_loss' }) }))).not.toContain('stagnation');
  });

  it('dor recorrente: ≥ 2 vezes em 14 dias no mesmo local', () => {
    const cs = [checkIn(localDateOf(daysAgo(1)), { painLocations: ['shoulder'] }), checkIn(localDateOf(daysAgo(6)), { painLocations: ['shoulder'] }), checkIn(localDateOf(daysAgo(20)), { painLocations: ['knee'] })];
    const alerts = detectAlerts(history({ activePlan: plan(benchPlan, 10), checkIns: cs }));
    const pain = alerts.filter((a) => a.kind === 'recurring_pain');
    expect(pain).toHaveLength(1);
    // aponta para o exercício que dá para trocar (puxada → remada poupa o ombro); supino não tem variação sem ombro
    expect(pain[0]!.exerciseId).toBe('lat-pulldown');
    expect(pain[0]!.message).toMatch(/Dor no ombro/);
    expect(pain[0]!.evidence.join(' ')).toMatch(/Supino reto com barra/);
  });

  it('fim de bloco: 6 semanas no mesmo plano', () => {
    expect(kinds(history({ activePlan: plan(benchPlan, 43) }))).toContain('block_finished');
    expect(kinds(history({ activePlan: plan(benchPlan, 30) }))).not.toContain('block_finished');
  });

  it('aderência baixa (< 60% em 2 semanas) e treinos perdidos', () => {
    const ws = [6, 12].map((d) => workout(daysAgo(d), { 'barbell-bench-press': [{ load: 60, reps: 8 }] }));
    const k = kinds(history({ activePlan: plan(benchPlan, 20), workouts: ws }));
    expect(k).toContain('low_adherence');
    expect(k).toContain('missed_workouts');
  });

  it('peso fora da meta', () => {
    const gaining = Array.from({ length: 15 }, (_, i) => weighIn(daysAgo(28 - i * 2), 80 + i * 0.2));
    const a = detectAlerts(history({ progress: gaining, interview: interview({ goal: 'fat_loss' }) })).find((x) => x.kind === 'weight_off_target');
    expect(a).toBeDefined();
    expect(a!.message).toMatch(/subindo/);
  });

  it('dedupeKey estável entre execuções', () => {
    const p = plan(benchPlan, 43);
    const input = history({ activePlan: p });
    expect(detectAlerts(input).map((a) => a.dedupeKey)).toEqual(detectAlerts(input).map((a) => a.dedupeKey));
    expect(detectAlerts(input).every((a) => a.dedupeKey.endsWith('2026-W52'))).toBe(true);
  });
});

describe('computeMuscleStates', () => {
  it('11 músculos; recovering < 48h; trained ≥ 60%; focus por parâmetro; idle', () => {
    const ws = [
      workout(daysAgo(1), { 'barbell-bench-press': [{ load: 60, reps: 8 }, { load: 60, reps: 8 }, { load: 60, reps: 8 }, { load: 60, reps: 8 }] }),
    ];
    const states = computeMuscleStates(history({ workouts: ws, now: new Date(Date.parse(daysAgo(0)) + 0) }), ['calves']);
    expect(states).toHaveLength(11);
    for (const s of states) expect(muscleStateSchema.safeParse(s).success).toBe(true);
    const by = Object.fromEntries(states.map((s) => [s.muscle, s]));
    expect(by.chest!.state).toBe('recovering');
    expect(by.chest!.weeklySets).toBe(4);
    expect(by.triceps!.weeklySets).toBe(2); // secundário conta 0,5
    expect(by.calves!.state).toBe('focus');
    expect(by.biceps!.state).toBe('idle');
    expect(by.chest!.targetSets).toBe(14);
  });

  it('trained quando volume ≥ 60% do alvo e fora da janela de 48h', () => {
    const squats = Array.from({ length: 10 }, () => ({ load: 100, reps: 8 }));
    const ws = [workout(daysAgo(3), { 'barbell-back-squat': squats }), workout(daysAgo(4), { 'barbell-bench-press': [{ load: 60, reps: 8 }] })];
    const by = Object.fromEntries(computeMuscleStates(history({ workouts: ws })).map((s) => [s.muscle, s]));
    expect(by.quads!.state).toBe('trained');
    expect(by.biceps!.state).toBe('focus'); // bem abaixo do alvo com ≥ 2 treinos na semana
  });
});

describe('computeMetricLines', () => {
  it('4 linhas válidas e tendências', () => {
    const ws = [35, 28, 21, 14, 7, 0].map((d, i) => workout(daysAgo(d), { 'barbell-bench-press': [{ load: 60 + i * 2.5, reps: 8 }], 'barbell-back-squat': [{ load: 90 + i * 2.5, reps: 8 }] }));
    const progress = Array.from({ length: 10 }, (_, i) => weighIn(daysAgo(27 - i * 3), 80 + i * 0.1));
    const meals = [1, 2, 3, 4, 5].map((d) => meal(daysAgo(d), 2500));
    const cs = [0, 1, 2, 3].map((d) => checkIn(localDateOf(daysAgo(d))));
    const lines = computeMetricLines(history({ workouts: ws, progress, meals, checkIns: cs, nutritionTargets: TARGETS }));
    expect(lines.map((l) => l.id)).toEqual(['strength', 'weight', 'nutrition', 'recovery']);
    for (const l of lines) expect(metricLineSchema.safeParse(l).success).toBe(true);
    const [strength, weight, nutrition, recovery] = lines;
    expect(strength!.points.length).toBe(6);
    expect(strength!.trend).toBe('up');
    expect(strength!.favorable).toBe(true);
    expect(weight!.trend).toBe('up');
    expect(weight!.favorable).toBe(true); // hipertrofia
    expect(nutrition!.points.every((p) => p.value === 100)).toBe(true);
    expect(nutrition!.favorable).toBe(true);
    expect(recovery!.favorable).toBe(true);
  });

  it('sem dados → linhas vazias com trend unknown', () => {
    for (const l of computeMetricLines(history())) {
      expect(l.points).toEqual([]);
      expect(l.trend).toBe('unknown');
    }
  });
});

describe('streakWeeks', () => {
  const at = (date: string) => `${date}T15:00:00.000Z`;
  const w = (date: string) => workout(at(date), { 'barbell-bench-press': [{ load: 60, reps: 8 }] });

  it('conta semanas consecutivas com ≥ 2 treinos e ≥ 1 registro corporal (inclui a atual se cumprida)', () => {
    const input = history({
      workouts: [w('2026-12-21'), w('2026-12-22'), w('2026-12-15'), w('2026-12-17'), w('2026-12-09')],
      progress: [weighIn(at('2026-12-22'), 80), weighIn(at('2026-12-16'), 80.2), weighIn(at('2026-12-09'), 80.5)],
    });
    expect(streakWeeks(input)).toBe(2);
  });

  it('semana atual incompleta não quebra a sequência', () => {
    const input = history({
      workouts: [w('2026-12-21'), w('2026-12-15'), w('2026-12-17'), w('2026-12-08'), w('2026-12-10')],
      progress: [weighIn(at('2026-12-16'), 80.2), weighIn(at('2026-12-09'), 80.5)],
    });
    expect(streakWeeks(input)).toBe(2);
  });

  it('sem registro corporal → 0', () => {
    expect(streakWeeks(history({ workouts: [w('2026-12-21'), w('2026-12-22')] }))).toBe(0);
  });
});
