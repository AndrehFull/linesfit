import { describe, expect, it } from 'vitest';
import { equipmentSchema, experienceSchema, goalSchema, trainingPlanContentSchema } from '@linesfit/contracts';
import { applyProposalToPlan, estimateDayMinutes, findExercise, generateTrainingPlan } from '../src/index.js';
import { interview } from './fixtures.js';

const DAYS = [2, 3, 4, 5, 6] as const;

describe('generateTrainingPlan', () => {
  it('gera planos válidos para todas as combinações de dias × equipamento × experiência', () => {
    for (const daysPerWeek of DAYS) {
      for (const equipment of equipmentSchema.options) {
        for (const experience of experienceSchema.options) {
          for (const sessionMinutes of [25, 45, 90]) {
            const iv = interview({ daysPerWeek, equipment, experience, sessionMinutes, avoidedExercises: ['push-up', 'Agachamento goblet'] });
            const { content, rationale } = generateTrainingPlan(iv);
            const label = `${daysPerWeek}d ${equipment} ${experience} ${sessionMinutes}min`;
            expect(trainingPlanContentSchema.safeParse(content).success, label).toBe(true);
            expect(content.days.length, label).toBe(daysPerWeek);
            expect(rationale.length).toBeGreaterThan(50);
            for (const day of content.days) {
              expect(estimateDayMinutes(day), label).toBeLessThanOrEqual(sessionMinutes);
              for (const e of day.exercises) {
                const ex = findExercise(e.exerciseId);
                expect(ex, e.exerciseId).toBeDefined();
                expect(ex!.equipment, label).toContain(equipment);
                expect(['push-up', 'goblet-squat']).not.toContain(e.exerciseId);
                expect(e.repMin).toBeLessThanOrEqual(e.repMax);
              }
              expect(new Set(day.exercises.map((e) => e.exerciseId)).size).toBe(day.exercises.length);
            }
          }
        }
      }
    }
  });

  it('é determinístico', () => {
    const iv = interview();
    expect(generateTrainingPlan(iv)).toEqual(generateTrainingPlan(iv));
  });

  it('escolhe a divisão pelo número de dias e experiência', () => {
    expect(generateTrainingPlan(interview({ daysPerWeek: 2 })).content.split).toMatch(/Full body/);
    expect(generateTrainingPlan(interview({ daysPerWeek: 3, experience: 'beginner' })).content.split).toMatch(/Full body/);
    expect(generateTrainingPlan(interview({ daysPerWeek: 3, experience: 'advanced' })).content.split).toBe('Push/Pull/Legs');
    expect(generateTrainingPlan(interview({ daysPerWeek: 4 })).content.split).toBe('Upper/Lower');
    expect(generateTrainingPlan(interview({ daysPerWeek: 5 })).content.split).toBe('PPL + Upper/Lower');
    expect(generateTrainingPlan(interview({ daysPerWeek: 6 })).content.split).toBe('PPL 2x');
  });

  it('volume cresce com a experiência', () => {
    const total = (exp: 'beginner' | 'intermediate' | 'advanced') =>
      generateTrainingPlan(interview({ experience: exp, sessionMinutes: 150, daysPerWeek: 4 })).content.days.flatMap((d) => d.exercises).reduce((s, e) => s + e.sets, 0);
    expect(total('beginner')).toBeLessThan(total('intermediate'));
    expect(total('intermediate')).toBeLessThan(total('advanced'));
  });

  it('faixas de reps por objetivo', () => {
    for (const goal of goalSchema.options) {
      const { content } = generateTrainingPlan(interview({ goal }));
      const compound = content.days.flatMap((d) => d.exercises).find((e) => findExercise(e.exerciseId)?.kind === 'compound' && findExercise(e.exerciseId)!.loadStepKg > 0)!;
      if (goal === 'strength') expect([compound.repMin, compound.repMax]).toEqual([3, 6]);
      if (goal === 'hypertrophy') expect([compound.repMin, compound.repMax]).toEqual([6, 12]);
      if (goal === 'fat_loss' || goal === 'recomposition') expect([compound.repMin, compound.repMax]).toEqual([8, 15]);
    }
  });

  it('lesão no joelho exclui exercícios que estressam o joelho e explica no rationale', () => {
    const { content, rationale } = generateTrainingPlan(interview({ injuries: 'Tenho condromalacia no joelho direito' }));
    for (const e of content.days.flatMap((d) => d.exercises)) expect(findExercise(e.exerciseId)!.stresses).not.toContain('knee');
    expect(rationale).toMatch(/joelho/);
    expect(rationale).toMatch(/profissional/);
  });

  it('lesão no ombro e lombar', () => {
    const { content, rationale } = generateTrainingPlan(interview({ injuries: 'hérnia de disco lombar e dor no ombro' }));
    for (const e of content.days.flatMap((d) => d.exercises)) {
      const st = findExercise(e.exerciseId)!.stresses;
      expect(st).not.toContain('shoulder');
      expect(st).not.toContain('lower_back');
    }
    expect(rationale).toMatch(/ombro/);
    expect(rationale).toMatch(/lombar/);
  });

  it('"nenhuma" lesão não exclui nada', () => {
    const a = generateTrainingPlan(interview({ injuries: 'nenhuma' }));
    const b = generateTrainingPlan(interview({ injuries: '' }));
    expect(a.content).toEqual(b.content);
  });

  it('inclui exercícios preferidos', () => {
    const { content, rationale } = generateTrainingPlan(interview({ preferredExercises: ['Levantamento terra'] }));
    expect(content.days.flatMap((d) => d.exercises).some((e) => e.exerciseId === 'conventional-deadlift')).toBe(true);
    expect(rationale).toMatch(/preferidos/);
  });

  it('deload reduz séries ~40%', () => {
    const iv = interview({ sessionMinutes: 120 });
    const normal = generateTrainingPlan(iv).content;
    const deload = generateTrainingPlan(iv, { deload: true }).content;
    expect(deload.deload).toBe(true);
    expect(deload.weeks).toBe(1);
    const sum = (c: typeof normal) => c.days.flatMap((d) => d.exercises).reduce((s, e) => s + e.sets, 0);
    const ratio = sum(deload) / sum(normal);
    expect(ratio).toBeGreaterThan(0.5);
    expect(ratio).toBeLessThan(0.75);
  });

  it('novo bloco varia exercícios em relação ao anterior', () => {
    const iv = interview();
    const first = generateTrainingPlan(iv).content;
    const next = generateTrainingPlan(iv, { previous: first }).content;
    const ids = (c: typeof first) => new Set(c.days.flatMap((d) => d.exercises.map((e) => e.exerciseId)));
    const a = ids(first);
    const overlap = [...ids(next)].filter((id) => a.has(id)).length;
    expect(overlap).toBeLessThan(a.size);
  });
});

describe('applyProposalToPlan', () => {
  const iv = interview();
  const base = generateTrainingPlan(iv).content;
  const dayA = base.days[0]!;
  const fromId = dayA.exercises[0]!.exerciseId;

  it('swap_exercise troca no dia indicado', () => {
    const out = applyProposalToPlan(base, { type: 'swap_exercise', dayKey: dayA.key, fromExerciseId: fromId, toExerciseId: 'machine-chest-press' }, iv);
    expect(out.days[0]!.exercises[0]!.exerciseId).toBe('machine-chest-press');
    expect(out.days[0]!.exercises[0]!.name).toBe('Supino na máquina');
    expect(base.days[0]!.exercises[0]!.exerciseId).toBe(fromId); // sem mutação
    expect(trainingPlanContentSchema.safeParse(out).success).toBe(true);
  });

  it('swap com exercício inexistente não muda', () => {
    expect(applyProposalToPlan(base, { type: 'swap_exercise', dayKey: dayA.key, fromExerciseId: fromId, toExerciseId: 'nope' }, iv)).toEqual(base);
  });

  it('adjust_volume altera séries', () => {
    const out = applyProposalToPlan(base, { type: 'adjust_volume', dayKey: dayA.key, exerciseId: fromId, sets: 5 }, iv);
    expect(out.days[0]!.exercises[0]!.sets).toBe(5);
  });

  it('deload, new_block e reduce_days', () => {
    const d = applyProposalToPlan(base, { type: 'deload' }, iv);
    expect(d.deload).toBe(true);
    expect(d.days[0]!.exercises[0]!.sets).toBeLessThan(base.days[0]!.exercises[0]!.sets + 1);
    const nb = applyProposalToPlan(base, { type: 'new_block' }, iv);
    expect(trainingPlanContentSchema.safeParse(nb).success).toBe(true);
    expect(nb.deload).toBe(false);
    const rd = applyProposalToPlan(base, { type: 'reduce_days', daysPerWeek: 3 }, iv);
    expect(rd.days.length).toBe(3);
  });

  it('nutrition_target e none não mudam o plano', () => {
    expect(applyProposalToPlan(base, { type: 'nutrition_target', energyKcal: 2200, proteinGrams: 150 }, iv)).toEqual(base);
    expect(applyProposalToPlan(base, { type: 'none' }, iv)).toEqual(base);
  });
});
