import { describe, expect, it } from 'vitest';
import { coachTriggerSchema, proposalPayloadSchema, trainingPlanContentSchema, type Alert, type TrainingPlanContent } from '@linesfit/contracts';
import { applyProposalToPlan, detectAlerts, findExercise, runCoachAgent } from '../src/index.js';
import { TARGETS, checkIn, coachContext, daysAgo, history, interview, localDateOf, pe, plan, recordingTools, workout } from './fixtures.js';

const content: TrainingPlanContent = {
  name: 'Teste', split: 'Upper/Lower', weeks: 6, deload: false,
  days: [
    { key: 'A', name: 'Superior', focus: ['chest'], exercises: [pe('barbell-bench-press', 3, 8, 10), pe('seated-cable-row', 3)] },
    { key: 'B', name: 'Inferior', focus: ['quads'], exercises: [pe('barbell-back-squat', 3, 6, 10)] },
    { key: 'C', name: 'Superior 2', focus: ['back'], exercises: [pe('lat-pulldown', 3)] },
  ],
};

const alert = (kind: Alert['kind'], extra: Partial<Alert> = {}): Alert => ({ kind, severity: 'warning', message: `alerta ${kind}`, evidence: ['evidência'], dedupeKey: `${kind}:all:2026-W52`, ...extra });

describe('modo offline', () => {
  it('responde a todos os gatilhos sem LLM', async () => {
    for (const trigger of coachTriggerSchema.options) {
      const r = await runCoachAgent({
        context: coachContext({
          trigger, userText: trigger === 'user_message' ? 'oi' : undefined as never,
          event: { workout: workout(daysAgo(0), { 'barbell-bench-press': [{ load: 60, reps: 10, rpe: 8 }] }), checkIn: checkIn('2026-12-23') },
          signals: [{ area: 'training', level: 'on_track', headline: 'Aderência 90%', detail: '', value: 90, unit: '%' }],
        }),
        tools: recordingTools(), llm: null,
      });
      expect(r.mode, trigger).toBe('offline');
      expect(r.messages).toHaveLength(1);
      expect(r.messages[0]!.length, trigger).toBeGreaterThan(15);
      expect(r.usage).toBeNull();
      expect(r.error).toBeUndefined();
    }
  });

  it('fadiga explica a estagnação: high_effort → só deload, sem troca de exercício', async () => {
    const p = plan(content, 45);
    const alerts: Alert[] = [
      alert('stagnation', { exerciseId: 'barbell-bench-press', dedupeKey: 'stagnation:barbell-bench-press:2026-W52' }),
      alert('high_effort'),
    ];
    const tools = recordingTools();
    await runCoachAgent({ context: coachContext({ trigger: 'alert', activePlan: p, alerts }), tools, llm: null });
    expect(tools.proposals.map((x) => x.kind)).toEqual(['deload']);
  });

  it('alertas viram propostas válidas e aplicáveis, sem duplicatas', async () => {
    const p = plan(content, 30);
    const alerts: Alert[] = [
      alert('stagnation', { exerciseId: 'barbell-bench-press', dedupeKey: 'stagnation:barbell-bench-press:2026-W52' }),
      alert('stagnation', { exerciseId: 'barbell-bench-press', dedupeKey: 'stagnation:barbell-bench-press:2026-W52' }),
      alert('weight_off_target', { evidence: ['Últimas 3 semanas: 80 → 81 kg (+0,6%/sem)'] }),
    ];
    const tools = recordingTools();
    const r = await runCoachAgent({ context: coachContext({ trigger: 'alert', activePlan: p, alerts }), tools, llm: null });
    expect(tools.proposals).toHaveLength(2);
    expect(r.proposalIds).toHaveLength(2);
    const swap = tools.proposals.find((x) => x.kind === 'swap_exercise');
    expect(tools.proposals.some((x) => x.kind === 'nutrition_target')).toBe(true);
    for (const prop of tools.proposals) {
      expect(proposalPayloadSchema.safeParse(prop.payload).success).toBe(true);
      expect(prop.evidence.length).toBeGreaterThan(0);
      const applied = applyProposalToPlan(p.content, prop.payload, interview());
      expect(trainingPlanContentSchema.safeParse(applied).success).toBe(true);
    }
    if (swap!.payload.type === 'swap_exercise') {
      const to = findExercise(swap!.payload.toExerciseId)!;
      expect(to.primary).toBe('chest');
      expect(to.equipment).toContain('full_gym');
      expect(swap!.payload.dayKey).toBe('A');
    }
    expect(r.messages[0]).toMatch(/proposta/);
  });

  it('low_adherence → reduce_days (que já gera plano novo, então sem new_block duplicado)', async () => {
    const tools = recordingTools();
    await runCoachAgent({ context: coachContext({ trigger: 'weekly_review', activePlan: plan(content, 45), alerts: [alert('low_adherence'), alert('block_finished')] }), tools, llm: null });
    expect(tools.proposals.map((p) => p.payload)).toEqual([{ type: 'reduce_days', daysPerWeek: 2 }]);
  });

  it('block_finished sozinho → new_block', async () => {
    const tools = recordingTools();
    await runCoachAgent({ context: coachContext({ trigger: 'weekly_review', activePlan: plan(content, 45), alerts: [alert('block_finished')] }), tools, llm: null });
    expect(tools.proposals.map((p) => p.payload)).toEqual([{ type: 'new_block' }]);
  });

  it('reduce_days usa a frequência real (aderência 30% de 4 dias → 2 dias)', async () => {
    const four: TrainingPlanContent = { ...content, days: [...content.days, { key: 'D', name: 'Inferior 2', focus: ['hamstrings'], exercises: [pe('romanian-deadlift', 3)] }] };
    const tools = recordingTools();
    await runCoachAgent({
      context: coachContext({ trigger: 'alert', activePlan: plan(four, 30), alerts: [alert('low_adherence')], signals: [{ area: 'training', level: 'off_track', headline: '', detail: '', value: 30, unit: '%' }] }),
      tools, llm: null,
    });
    expect(tools.proposals[0]!.payload).toEqual({ type: 'reduce_days', daysPerWeek: 2 });
  });

  it('dor recorrente → troca por exercício que não estressa a região', async () => {
    const tools = recordingTools();
    const withRow: TrainingPlanContent = { ...content, days: [{ key: 'A', name: 'Superior', focus: ['back'], exercises: [pe('barbell-row', 3), pe('seated-cable-row', 3)] }] };
    const a = alert('recurring_pain', { exerciseId: 'barbell-row', dedupeKey: 'recurring_pain:lower_back-barbell-row:2026-W52' });
    const r = await runCoachAgent({ context: coachContext({ trigger: 'alert', activePlan: plan(withRow, 10), alerts: [a] }), tools, llm: null });
    const prop = tools.proposals[0]!;
    expect(prop.payload.type).toBe('swap_exercise');
    if (prop.payload.type === 'swap_exercise') {
      expect(findExercise(prop.payload.toExerciseId)!.stresses).not.toContain('lower_back');
      expect(prop.payload.toExerciseId).not.toBe('seated-cable-row'); // já está no dia
    }
    expect(r.messages[0]).toMatch(/profissional|fisioterapeuta/);
  });

  it('peso fora da meta → nutrition_target dentro dos limites', async () => {
    const tools = recordingTools();
    await runCoachAgent({
      context: coachContext({
        trigger: 'alert', interview: interview({ goal: 'fat_loss' }), alerts: [alert('weight_off_target')],
        signals: [{ area: 'body', level: 'off_track', headline: 'Peso +0,5%/sem', detail: '', value: 0.5, unit: '%/sem' }],
      }),
      tools, llm: null,
    });
    const p = tools.proposals[0]!.payload as { type: string; energyKcal: number; proteinGrams: number };
    expect(p.type).toBe('nutrition_target');
    expect(TARGETS.energyKcal - p.energyKcal).toBeGreaterThanOrEqual(100);
    expect(TARGETS.energyKcal - p.energyKcal).toBeLessThanOrEqual(300);
    expect(p.proteinGrams).toBe(TARGETS.proteinGrams);
  });

  it('peso fora da meta, mas comendo acima da meta → sem mudar a meta, orienta voltar à meta', async () => {
    const tools = recordingTools();
    const r = await runCoachAgent({
      context: coachContext({
        trigger: 'alert', interview: interview({ goal: 'fat_loss' }), alerts: [alert('weight_off_target')],
        signals: [
          { area: 'body', level: 'off_track', headline: '', detail: '', value: 0.5, unit: '%/sem' },
          { area: 'nutrition', level: 'off_track', headline: '', detail: '', value: 125, unit: '%' },
        ],
      }),
      tools, llm: null,
    });
    expect(tools.proposals).toHaveLength(0);
    expect(r.messages[0]).toMatch(/125% da meta/);
  });

  it('meta já no piso de segurança → não reduz', async () => {
    const tools = recordingTools();
    const iv = interview({ goal: 'fat_loss', sex: 'female', weightKg: 55, heightCm: 160 });
    await runCoachAgent({
      context: coachContext({
        trigger: 'alert', interview: iv, alerts: [alert('weight_off_target')],
        nutritionToday: { targets: { ...TARGETS, energyKcal: 1250, proteinGrams: 120 }, energyKcal: 0, proteinGrams: 0 },
        signals: [{ area: 'body', level: 'off_track', headline: '', detail: '', value: 0.1, unit: '%/sem' }],
      }),
      tools, llm: null,
    });
    expect(tools.proposals).toHaveLength(0);
  });

  it('fluxo ponta a ponta: detectAlerts → offline → propostas válidas', async () => {
    const p = plan(content, 45);
    const ws = [28, 21, 14, 7, 1].map((d) => workout(daysAgo(d), { 'barbell-bench-press': [{ load: 60, reps: 10, rpe: 9.5 }, { load: 60, reps: 9, rpe: 9.5 }] }));
    const cs = [1, 4].map((d) => checkIn(localDateOf(daysAgo(d)), { painLocations: ['shoulder'] }));
    const alerts = detectAlerts(history({ activePlan: p, workouts: ws, checkIns: cs }));
    expect(alerts.length).toBeGreaterThan(2);
    const tools = recordingTools();
    await runCoachAgent({ context: coachContext({ trigger: 'weekly_review', activePlan: p, alerts }), tools, llm: null });
    expect(tools.proposals.length).toBeGreaterThan(0);
    expect(tools.proposals.length).toBeLessThanOrEqual(2);
    const keys = tools.proposals.map((x) => JSON.stringify(x.payload));
    expect(new Set(keys).size).toBe(keys.length);
    for (const prop of tools.proposals) expect(proposalPayloadSchema.safeParse(prop.payload).success).toBe(true);
  });

  it('dor recorrente no ombro: troca o que tem alternativa (puxada) e orienta carga sem dor no que não tem (supino)', async () => {
    const tools = recordingTools();
    const a = alert('recurring_pain', { exerciseId: 'barbell-bench-press', dedupeKey: 'recurring_pain:shoulder-barbell-bench-press:2026-W52' });
    const r = await runCoachAgent({ context: coachContext({ trigger: 'alert', activePlan: plan(content, 10), alerts: [a] }), tools, llm: null });
    expect(tools.proposals.map((p) => p.payload.type === 'swap_exercise' && p.payload.fromExerciseId)).toEqual(['lat-pulldown']);
    expect(r.messages[0]).toMatch(/Supino reto com barra não há variação/);
    expect(r.messages[0]).toMatch(/fisioterapeuta|médico/);
  });

  it('dor recorrente em exercício presente em 2 dias → troca em todos os dias (dayKey "*")', async () => {
    const twice: TrainingPlanContent = { ...content, days: [content.days[0]!, { key: 'B', name: 'Superior 2', focus: ['back'], exercises: [pe('barbell-row', 3), pe('lat-pulldown', 3)] }] };
    const withRow: TrainingPlanContent = { ...twice, days: [{ ...twice.days[0]!, exercises: [pe('barbell-row', 3), pe('seated-cable-row', 3)] }, twice.days[1]!] };
    const tools = recordingTools();
    const a = alert('recurring_pain', { exerciseId: 'barbell-row', dedupeKey: 'recurring_pain:lower_back-barbell-row:2026-W52' });
    await runCoachAgent({ context: coachContext({ trigger: 'alert', activePlan: plan(withRow, 10), alerts: [a] }), tools, llm: null });
    const prop = tools.proposals[0]!;
    expect(prop.payload).toMatchObject({ type: 'swap_exercise', dayKey: '*', fromExerciseId: 'barbell-row' });
    const applied = applyProposalToPlan(withRow, prop.payload, interview());
    expect(applied.days.flatMap((d) => d.exercises.map((e) => e.exerciseId))).not.toContain('barbell-row');
  });

  it('sem plano: não cria propostas de treino', async () => {
    const tools = recordingTools();
    await runCoachAgent({ context: coachContext({ trigger: 'alert', activePlan: null, alerts: [alert('high_effort'), alert('block_finished')] }), tools, llm: null });
    expect(tools.proposals).toHaveLength(0);
  });
});

describe('offline user_message por intenção', () => {
  const run = async (text: string, extra = {}) => {
    const tools = recordingTools();
    const r = await runCoachAgent({ context: coachContext({ userText: text, ...extra }), tools, llm: null });
    return { r, tools };
  };

  it('dor → orienta e salva nota de lesão', async () => {
    const { r, tools } = await run('senti uma dor no joelho no agachamento');
    expect(r.messages[0]).toMatch(/joelho/);
    expect(r.messages[0]).toMatch(/fisioterapeuta|médico/);
    expect(tools.notes[0]!.category).toBe('injury');
    expect(r.noteIds).toHaveLength(1);
    expect(r.safety).toBe('warning');
  });

  it('não duplica nota já existente', async () => {
    const text = 'vou viajar semana que vem';
    const first = await run(text);
    const content = first.tools.notes[0]!.content;
    const { tools } = await run(text, { notes: [{ id: '00000000-0000-4000-8000-000000000000', category: 'routine', content, createdAt: '2026-12-01T00:00:00Z' }] });
    expect(tools.notes).toHaveLength(0);
  });

  it('sono, viagem, dieta e motivação', async () => {
    expect((await run('dormi mal essa noite')).r.messages[0]).toMatch(/série/);
    const travel = await run('vou viajar e ficar em hotel');
    expect(travel.r.messages[0]).toMatch(/peso corporal/);
    expect(travel.tools.notes[0]!.category).toBe('routine');
    expect((await run('quanto falta de proteína hoje?')).r.messages[0]).toMatch(/90 g de proteína/);
    expect((await run('estou desanimado')).r.messages[0]).toMatch(/Consistência/);
  });

  it('troca de exercício sugere alternativas do catálogo e salva preferência', async () => {
    const { r, tools } = await run('não gosto de agachamento livre com barra, quero trocar');
    expect(r.messages[0]).toMatch(/Agachamento livre com barra/);
    expect(r.messages[0]).toMatch(/alternativas/);
    expect(tools.notes.some((n) => n.category === 'preference')).toBe(true);
  });

  it('mensagem genérica → ajuda e resumo', async () => {
    const { r } = await run('oi', { signals: [{ area: 'training', level: 'on_track', headline: 'Aderência 90%', detail: '', value: 90, unit: '%' }] });
    expect(r.messages[0]).toMatch(/André/);
    expect(r.messages[0]).toMatch(/Aderência 90%/);
  });
});
