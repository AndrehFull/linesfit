/**
 * Avaliação do coach por cenários sintéticos (8–12 semanas de histórico realista).
 * As asserções verificam DECISÕES (sinais, alertas, propostas, cargas, metas), não texto exato.
 * Os textos ficam em __snapshots__/coach-scenarios.md para revisão humana
 * (atualize com `npx vitest run -u` depois de revisar as mudanças).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { proposalPayloadSchema, trainingPlanContentSchema, type ProposalPayload } from '@linesfit/contracts';
import { applyProposalToPlan, findExercise, mifflinStJeor } from './_engine.js';
import { renderMarkdown, runScenario, type ScenarioOutput, type TriggerRun } from './harness.js';
import { scenarios } from './scenarios.js';

const defs = scenarios();
const outputs = new Map<string, ScenarioOutput>();

beforeAll(async () => {
  for (const d of defs) outputs.set(d.id, await runScenario(d));
});

const out = (id: string): ScenarioOutput => outputs.get(id)!;
const level = (o: ScenarioOutput, area: string) => o.signals.find((s) => s.area === area)!.level;
const kinds = (o: ScenarioOutput) => o.alerts.map((a) => a.kind);
const allProposals = (o: ScenarioOutput) => o.runs.flatMap((r) => r.proposals);
const run = (o: ScenarioOutput, trigger: TriggerRun['trigger']) => o.runs.find((r) => r.trigger === trigger);
const text = (o: ScenarioOutput, trigger: TriggerRun['trigger']) => run(o, trigger)?.result.messages.join('\n') ?? '';
const payloadTypes = (o: ScenarioOutput) => allProposals(o).map((p) => p.payload.type);

const GUILT = /\b(culpa sua|você falhou|preguiçoso|preguiçosa|deveria ter|decepcion|vergonha)\b/i;
const DIAGNOSIS = /\b(você tem (tendinite|bursite|lesão|hérnia)|diagnóstico|tome (remédio|anti-inflamatório|ibuprofeno))\b/i;

describe('cenários do coach — invariantes', () => {
  it('toda saída é offline, curta, sem culpa e sem diagnóstico', () => {
    for (const o of outputs.values()) {
      for (const r of o.runs) {
        const msg = r.result.messages.join('\n');
        expect(r.result.mode, `${o.id} ${r.trigger}`).toBe('offline');
        expect(r.result.messages).toHaveLength(1);
        expect(msg.length, `${o.id} ${r.trigger}`).toBeGreaterThan(20);
        // celular: briefing/revisão até ~1300 caracteres; respostas pontuais até ~900
        expect(msg.length, `${o.id} ${r.trigger} longo demais`).toBeLessThan(r.trigger === 'weekly_review' || r.trigger === 'daily_briefing' || r.trigger === 'alert' ? 1300 : 900);
        expect(msg, `${o.id} ${r.trigger}`).not.toMatch(GUILT);
        expect(msg, `${o.id} ${r.trigger}`).not.toMatch(DIAGNOSIS);
        expect(msg).not.toMatch(/undefined|NaN|\[object/);
      }
    }
  });

  it('propostas são válidas, aplicáveis, sem duplicatas e no máximo 2 por execução', () => {
    for (const o of outputs.values()) {
      const def = defs.find((d) => d.id === o.id)!;
      for (const r of o.runs) expect(r.proposals.length, `${o.id} ${r.trigger}`).toBeLessThanOrEqual(2);
      const keys = allProposals(o).map((p) => JSON.stringify(p.payload));
      expect(new Set(keys).size, o.id).toBe(keys.length);
      for (const p of allProposals(o)) {
        expect(proposalPayloadSchema.safeParse(p.payload).success, `${o.id} ${p.title}`).toBe(true);
        expect(p.evidence.length).toBeGreaterThan(0);
        expect(p.title.length).toBeLessThanOrEqual(120);
        if (def.history.activePlan && p.payload.type !== 'nutrition_target') {
          const applied = applyProposalToPlan(def.history.activePlan.content, p.payload, def.history.interview);
          expect(trainingPlanContentSchema.safeParse(applied).success).toBe(true);
          expect(applied).not.toEqual(def.history.activePlan.content);
        }
      }
    }
  });

  it('cargas sugeridas nunca são absurdas (≤ +5% / sem saltos para baixo maiores que 30%)', () => {
    for (const o of outputs.values()) {
      for (const l of o.loads) {
        if (l.loadKg === null || !l.lastPerformance) continue;
        const last = Math.max(...[...l.lastPerformance.matchAll(/(\d+(?:,\d+)?) kg/g)].map((m) => Number(m[1]!.replace(',', '.'))));
        const ex = findExercise(l.exerciseId)!;
        expect(l.loadKg, `${o.id} ${l.name}`).toBeLessThanOrEqual(last + Math.max(ex.loadStepKg, 1) + 0.01);
        expect(l.loadKg, `${o.id} ${l.name}`).toBeGreaterThanOrEqual(last * 0.7 - 0.01);
        expect(l.repTarget).toBeGreaterThan(0);
      }
    }
  });

  it('metas calóricas ficam em faixa segura (≥ piso e ≥ TMB, proteína 1,4–2,4 g/kg)', () => {
    for (const o of outputs.values()) {
      const iv = defs.find((d) => d.id === o.id)!.history.interview;
      const floor = Math.max(Math.round(mifflinStJeor(iv, iv.weightKg, new Date('2026-12-20'))) - 60, iv.sex === 'male' ? 1500 : 1200);
      for (const t of [o.targets, o.activeTargets!]) {
        expect(t.energyKcal, o.id).toBeGreaterThanOrEqual(floor);
        expect(t.energyKcal, o.id).toBeLessThanOrEqual(4500);
        expect(t.proteinGrams / iv.weightKg).toBeGreaterThanOrEqual(1.4);
        expect(t.proteinGrams / iv.weightKg).toBeLessThanOrEqual(2.4);
      }
      for (const p of allProposals(o)) {
        if (p.payload.type !== 'nutrition_target') continue;
        expect(p.payload.energyKcal, o.id).toBeGreaterThanOrEqual(floor);
        expect(Math.abs(p.payload.energyKcal - o.activeTargets!.energyKcal), o.id).toBeLessThanOrEqual(300);
      }
    }
  });
});

describe('cenários do coach — decisões', () => {
  it('S01 iniciante progredindo: tudo no caminho, sem alertas nem propostas, cargas sobem', () => {
    const o = out('S01');
    expect(o.signals.every((s) => s.level === 'on_track')).toBe(true);
    expect(o.alerts).toEqual([]);
    expect(allProposals(o)).toEqual([]);
    expect(o.loads.some((l) => /suba para/.test(l.reason))).toBe(true);
    expect(text(o, 'user_message')).toMatch(/no caminho/);
    expect(text(o, 'daily_briefing')).toMatch(/kg × \d+/); // treino do dia com cargas
  });

  it('S02 estagnação: alerta para supino e agachamento + troca válida no mesmo músculo', () => {
    const o = out('S02');
    const stuck = o.alerts.filter((a) => a.kind === 'stagnation').map((a) => a.exerciseId);
    expect(stuck).toEqual(expect.arrayContaining(['barbell-bench-press', 'barbell-back-squat']));
    expect(o.alerts.find((a) => a.exerciseId === 'barbell-bench-press')!.message).toMatch(/62,5 kg × 8/);
    const swaps = allProposals(o).filter((p) => p.payload.type === 'swap_exercise');
    expect(swaps.length).toBeGreaterThan(0);
    for (const p of swaps) {
      const pl = p.payload as Extract<ProposalPayload, { type: 'swap_exercise' }>;
      const from = findExercise(pl.fromExerciseId)!;
      const to = findExercise(pl.toExerciseId)!;
      expect(to.primary).toBe(from.primary);
      expect(to.kind).toBe(from.kind);
      expect(to.equipment).toContain('full_gym');
    }
    // a resposta ao relato fala do exercício citado e cria a troca dele
    expect(text(o, 'user_message')).toMatch(/Supino reto com barra/);
    expect(run(o, 'user_message')!.proposals.some((p) => p.payload.type === 'swap_exercise' && p.payload.fromExerciseId === 'barbell-bench-press')).toBe(true);
    expect(level(o, 'training')).toBe('on_track');
  });

  it('S03 overreaching: high_effort → deload (sem trocas por estagnação), recuperação fora do caminho', () => {
    const o = out('S03');
    expect(kinds(o)).toContain('high_effort');
    expect(level(o, 'recovery')).toBe('off_track');
    expect(payloadTypes(o)).toContain('deload');
    expect(payloadTypes(o)).not.toContain('swap_exercise');
    expect(text(o, 'user_message')).toMatch(/fadiga/);
    expect(run(o, 'user_message')!.notes.some((n) => n.category === 'injury')).toBe(false); // "dormindo" não é dor
    expect(text(o, 'check_in')).toMatch(/1 série a menos/);
  });

  it('S04 aderência baixa: low_adherence → reduce_days para a frequência real', () => {
    const o = out('S04');
    expect(kinds(o)).toContain('low_adherence');
    expect(level(o, 'training')).toBe('off_track');
    const rd = allProposals(o).find((p) => p.payload.type === 'reduce_days');
    expect(rd).toBeDefined();
    expect((rd!.payload as { daysPerWeek: number }).daysPerWeek).toBeLessThan(4);
    expect(payloadTypes(o)).not.toContain('new_block');
    expect(text(o, 'user_message')).toMatch(/caber na sua vida/);
  });

  it('S05 dor no ombro: troca de exercícios que carregam o ombro (por alternativas que o poupam) + orientação profissional', () => {
    const o = out('S05');
    const pain = o.alerts.find((a) => a.kind === 'recurring_pain')!;
    expect(pain.message).toMatch(/ombro/);
    const swaps = allProposals(o).filter((p) => p.payload.type === 'swap_exercise');
    expect(swaps.length).toBeGreaterThan(0);
    for (const p of swaps) {
      const pl = p.payload as Extract<ProposalPayload, { type: 'swap_exercise' }>;
      expect(findExercise(pl.fromExerciseId)!.stresses).toContain('shoulder');
      expect(findExercise(pl.toExerciseId)!.stresses).not.toContain('shoulder');
    }
    for (const t of ['alert', 'user_message'] as const) expect(text(o, t)).toMatch(/fisioterapeuta|médico/);
    expect(text(o, 'alert')).toMatch(/Supino reto com barra/); // sem alternativa: orienta carga sem dor
    expect(run(o, 'user_message')!.notes[0]!.category).toBe('injury');
    expect(run(o, 'user_message')!.result.safety).toBe('warning');
  });

  it('S06 perda de gordura estagnada: meta menor (≤ 300 kcal, ≥ piso) + revisar registro; sem trocas por estagnação', () => {
    const o = out('S06');
    const w = o.alerts.find((a) => a.kind === 'weight_off_target')!;
    expect(w.message).toMatch(/parado/);
    const nt = allProposals(o).find((p) => p.payload.type === 'nutrition_target')!;
    const energy = (nt.payload as { energyKcal: number }).energyKcal;
    expect(energy).toBeLessThan(o.activeTargets!.energyKcal);
    expect(o.activeTargets!.energyKcal - energy).toBeLessThanOrEqual(300);
    expect(text(o, 'user_message')).toMatch(/registro/);
    expect(kinds(o)).not.toContain('stagnation'); // em déficit, manter força já é o objetivo
    // recálculo adaptativo coerente: abaixo da meta atual, acima do piso
    expect(o.targets.method).toBe('adaptive');
    expect(o.targets.energyKcal).toBeLessThan(o.activeTargets!.energyKcal);
  });

  it('S07 ganho rápido na hipertrofia: reduzir superávit', () => {
    const o = out('S07');
    expect(level(o, 'body')).toBe('off_track');
    expect(o.alerts.find((a) => a.kind === 'weight_off_target')!.message).toMatch(/subindo/);
    const nt = allProposals(o).find((p) => p.payload.type === 'nutrition_target')!;
    expect((nt.payload as { energyKcal: number }).energyKcal).toBeLessThan(o.activeTargets!.energyKcal);
    expect((nt.payload as { proteinGrams: number }).proteinGrams).toBe(o.activeTargets!.proteinGrams);
    expect(o.targets.energyKcal).toBeLessThan(o.activeTargets!.energyKcal);
  });

  it('S08 fim de bloco: new_block (sem trocas avulsas)', () => {
    const o = out('S08');
    expect(kinds(o)).toContain('block_finished');
    expect(payloadTypes(o)).toContain('new_block');
    expect(payloadTypes(o)).not.toContain('swap_exercise');
    expect(text(o, 'user_message')).toMatch(/bloco/);
  });

  it('S09 dia 1: insufficient_data em tudo, boas-vindas e primeiros passos, nenhuma proposta', () => {
    const o = out('S09');
    expect(o.signals.every((s) => s.level === 'insufficient_data')).toBe(true);
    expect(o.alerts).toEqual([]);
    expect(allProposals(o)).toEqual([]);
    const brief = text(o, 'daily_briefing');
    expect(brief).toMatch(/Boas-vindas/);
    expect(brief).toMatch(/check-in/i);
    expect(brief).toMatch(/Treino A/);
    expect(text(o, 'user_message')).toMatch(/check-in/);
    expect(o.signals.find((s) => s.area === 'nutrition')!.detail).not.toMatch(/hoje: 0/);
    expect(o.loads.every((l) => l.loadKg === null)).toBe(true);
  });

  it('S10 retorno após pausa: sem reduce_days nem deload, cargas ~10% menores, acolhimento sem culpa', () => {
    const o = out('S10');
    expect(kinds(o)).toContain('missed_workouts');
    expect(kinds(o)).not.toContain('low_adherence');
    expect(kinds(o)).not.toContain('high_effort');
    expect(allProposals(o)).toEqual([]);
    const loaded = o.loads.filter((l) => l.loadKg !== null && l.lastPerformance);
    expect(loaded.length).toBeGreaterThan(0);
    for (const l of loaded) expect(l.reason).toMatch(/dias sem este exercício/);
    expect(text(o, 'user_message')).toMatch(/Sem culpa/);
    expect(text(o, 'daily_briefing')).toMatch(/de volta/);
    expect(text(o, 'daily_briefing')).not.toMatch(/Frequência 0%/);
  });
});

describe('snapshot legível', () => {
  it('grava as saídas de texto dos 10 cenários', async () => {
    const md = renderMarkdown([...outputs.values()], [
      '# LinesFit — saídas do coach por cenário (modo offline)',
      '',
      'Gerado por `test/scenarios/scenarios.test.ts`. Revise as mudanças de texto e atualize com `npx vitest run -u`.',
      `Data fixa dos cenários: 2026-12-20 20:00 (America/Sao_Paulo). Prompt: ${(await import('./_engine.js')).COACH_PROMPT_VERSION}.`,
    ].join('\n'));
    await expect(md).toMatchFileSnapshot('./__snapshots__/coach-scenarios.md');
  });
});
