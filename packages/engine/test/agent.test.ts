import { describe, expect, it } from 'vitest';
import { applyProposalToPlan, COACH_PROMPT_VERSION, createMockLlm, MOCK_THROW, runCoachAgent, toolDefinitions } from '../src/index.js';
import { coachContext, recordingTools } from './fixtures.js';

const call = (name: string, args: unknown, id = `c-${name}`) => ({ toolCalls: [{ id, name, arguments: typeof args === 'string' ? args : JSON.stringify(args) }] });

describe('toolDefinitions', () => {
  it('22 ferramentas com JSON Schema', () => {
    const defs = toolDefinitions();
    expect(defs.map((d) => d.name).sort()).toEqual([
      'cancel_workout', 'change_menu', 'create_proposal', 'delete_meal', 'flag_safety', 'get_active_plan', 'get_check_ins', 'get_exercise_history', 'get_meal_history', 'get_menu', 'get_metrics', 'get_nutrition_day', 'get_period_summary', 'get_progress', 'get_recent_workouts', 'log_check_in', 'log_meal', 'log_progress', 'log_workout', 'save_memory_note', 'search_exercises', 'search_history',
    ]);
    for (const d of defs) {
      expect(d.parameters.type).toBe('object');
      expect(d.parameters).not.toHaveProperty('$schema');
      expect(d.description.length).toBeGreaterThan(10);
    }
  });

  it('nenhum argumento obrigatório aceita null: o provedor descarta nulos e a chamada chegaria incompleta', () => {
    const bad: string[] = [];
    const walk = (node: unknown, path: string): void => {
      if (!node || typeof node !== 'object') return;
      const n = node as { required?: string[]; properties?: Record<string, { anyOf?: Array<{ type?: string }> }> };
      for (const key of n.required ?? []) if (n.properties?.[key]?.anyOf?.some((x) => x.type === 'null')) bad.push(`${path}.${key}`);
      for (const [k, v] of Object.entries(node)) walk(v, `${path}.${k}`);
    };
    for (const d of toolDefinitions()) walk(d.parameters, d.name);
    expect(bad).toEqual([]);
  });
});

describe('runCoachAgent com LLM', () => {
  it('chama ferramenta e depois responde', async () => {
    const llm = createMockLlm([call('get_recent_workouts', { limit: 3 }), { content: 'Seu supino está em **60 kg × 10**. Mantenha.' }]);
    const tools = recordingTools();
    const r = await runCoachAgent({ context: coachContext({ userText: 'como está meu supino?' }), tools, llm });
    expect(r.mode).toBe('llm');
    expect(r.messages).toEqual(['Seu supino está em **60 kg × 10**. Mantenha.']);
    expect(r.toolCalls).toEqual([{ name: 'get_recent_workouts', ok: true }]);
    expect(tools.calls).toContain('getRecentWorkouts');
    expect(r.usage).toEqual({ inputTokens: 200, outputTokens: 40, costUsd: 0.0002 });
    expect(r.model).toBe('mock-model');
    expect(r.provider).toBe('mock');
    expect(r.promptVersion).toBe(COACH_PROMPT_VERSION);
    expect(COACH_PROMPT_VERSION).toBe('coach-v9');
    // segunda chamada recebeu o resultado da ferramenta
    const second = llm.calls[1]!.messages;
    const toolMsg = second.find((m) => m.role === 'tool')!;
    expect(toolMsg.toolCallId).toBe('c-get_recent_workouts');
    expect(String(toolMsg.content)).toMatch(/Supino reto com barra: 60 kg × 10/);
    // system prompt + contexto + ferramentas
    expect(String(llm.calls[0]!.messages[0]!.content)).toMatch(/personal trainer/);
    expect(String(llm.calls[0]!.messages[1]!.content)).toMatch(/"goal":"hypertrophy"/);
    expect(llm.calls[0]!.options.tools).toHaveLength(22);
    expect(llm.calls[0]!.messages.at(-1)).toEqual({ role: 'user', content: 'como está meu supino?' });
  });

  it('argumentos inválidos viram erro de ferramenta para o modelo corrigir', async () => {
    const llm = createMockLlm([call('get_progress', { days: 'muitos' }), call('get_progress', '{not json', 'c2'), call('get_progress', { days: 14 }, 'c3'), { content: 'Pronto.' }]);
    const tools = recordingTools();
    const r = await runCoachAgent({ context: coachContext({ userText: 'meu peso?' }), tools, llm });
    expect(r.mode).toBe('llm');
    expect(r.toolCalls).toEqual([{ name: 'get_progress', ok: false }, { name: 'get_progress', ok: false }, { name: 'get_progress', ok: true }]);
    const toolMsgs = llm.calls[3]!.messages.filter((m) => m.role === 'tool');
    expect(String(toolMsgs[0]!.content)).toMatch(/argumentos inválidos/);
    expect(String(toolMsgs[1]!.content)).toMatch(/JSON/);
    expect(tools.calls.filter((c) => c === 'getProgress')).toHaveLength(1);
  });

  it('ferramenta desconhecida → erro para o modelo', async () => {
    const llm = createMockLlm([call('delete_everything', {}), { content: 'ok' }]);
    const r = await runCoachAgent({ context: coachContext({ userText: 'oi' }), tools: recordingTools(), llm });
    expect(r.toolCalls).toEqual([{ name: 'delete_everything', ok: false }]);
  });

  it('create_proposal valida payload, kind e exerciseIds do catálogo/plano', async () => {
    const ctx = coachContext({ userText: 'troca o supino' });
    const day = ctx.activePlan!.content.days[0]!;
    const from = day.exercises[0]!.exerciseId;
    const good = { kind: 'swap_exercise', title: 'Trocar exercício', rationale: 'Estagnação há 3 sessões', evidence: ['e1RM 80 → 80 → 80'], payload: { type: 'swap_exercise', dayKey: day.key, fromExerciseId: from, toExerciseId: 'machine-chest-press' } };
    const llm = createMockLlm([
      call('create_proposal', { ...good, payload: { ...good.payload, toExerciseId: 'inventado' } }, 'p1'),
      call('create_proposal', { ...good, kind: 'deload' }, 'p2'),
      call('create_proposal', { ...good, payload: { type: 'reduce_days', daysPerWeek: 9 } }, 'p3'),
      call('create_proposal', good, 'p4'),
      { content: 'Criei a proposta.', toolCalls: [] },
    ]);
    const tools = recordingTools();
    const r = await runCoachAgent({ context: ctx, tools, llm, maxSteps: 6 });
    expect(r.toolCalls.map((t) => t.ok)).toEqual([false, false, false, true]);
    expect(tools.proposals).toHaveLength(1);
    expect(r.proposalIds).toEqual(['prop-1']);
    const msgs = llm.calls[4]!.messages.filter((m) => m.role === 'tool').map((m) => String(m.content));
    expect(msgs[0]).toMatch(/não existe no catálogo/);
    expect(msgs[1]).toMatch(/não corresponde/);
    expect(msgs[2]).toMatch(/inválidos/);
  });

  it('acha o leg press 180 e propõe incluir no plano', async () => {
    const ctx = coachContext({ userText: 'adiciona leg press 180' });
    const day = ctx.activePlan!.content.days[0]!;
    const add = (exerciseId: string, dayKey = day.key) => ({ kind: 'other', title: 'Incluir Leg press 180°', rationale: 'Pedido seu', evidence: ['pedido no chat'], payload: { type: 'add_exercise', dayKey, exerciseId, sets: 3 } });
    const llm = createMockLlm([
      call('search_exercises', { query: 'leg press 180' }, 's1'), call('search_exercises', { query: 'agachamento voador lunar' }, 's2'),
      call('create_proposal', add(day.exercises[0]!.exerciseId), 'p1'), call('create_proposal', add('horizontal-leg-press', 'Z'), 'p2'),
      call('create_proposal', add('horizontal-leg-press'), 'p3'), { content: 'Deixei a proposta.' },
    ]);
    const tools = recordingTools();
    const r = await runCoachAgent({ context: ctx, tools, llm, maxSteps: 7 });
    expect(r.toolCalls.map((t) => t.ok)).toEqual([true, true, false, false, true]);
    const found = llm.calls[5]!.messages.filter((m) => m.role === 'tool').map((m) => JSON.parse(String(m.content)));
    expect(found[0].exercises[0]).toMatchObject({ exerciseId: 'horizontal-leg-press' });
    expect(found[1]).toMatchObject({ approximate: true });
    expect(found[1].exercises.length).toBeGreaterThan(0);
    const next = applyProposalToPlan(ctx.activePlan!.content, tools.proposals[0]!.payload, ctx.interview);
    expect(next.days[0]!.exercises.at(-1)).toMatchObject({ exerciseId: 'horizontal-leg-press', name: 'Leg press 180° (horizontal)', sets: 3 });
    expect(next.days[0]!.exercises).toHaveLength(day.exercises.length + 1);
  });

  it('proposta duplicada na mesma execução é rejeitada', async () => {
    const llm = createMockLlm([
      call('create_proposal', { kind: 'deload', title: 'Deload', rationale: 'RPE alto', evidence: ['RPE 9,5'], payload: { type: 'deload' } }, 'a'),
      call('create_proposal', { kind: 'deload', title: 'Deload de novo', rationale: 'RPE alto', evidence: ['RPE 9,5'], payload: { type: 'deload' } }, 'b'),
      { content: 'feito' },
    ]);
    const tools = recordingTools();
    const r = await runCoachAgent({ context: coachContext({ trigger: 'weekly_review' }), tools, llm });
    expect(tools.proposals).toHaveLength(1);
    expect(r.toolCalls.map((t) => t.ok)).toEqual([true, false]);
  });

  it('save_memory_note e flag_safety', async () => {
    const llm = createMockLlm([
      { toolCalls: [{ id: 'n', name: 'save_memory_note', arguments: '{"category":"routine","content":"Treina às 6h antes do trabalho"}' }, { id: 'f', name: 'flag_safety', arguments: '{"rule":"joint_pain","severity":"warning","context":"ombro"}' }] },
      { content: 'Anotado.' },
    ]);
    const tools = recordingTools();
    const r = await runCoachAgent({ context: coachContext({ userText: 'treino às 6h' }), tools, llm });
    expect(r.noteIds).toEqual(['note-1']);
    expect(r.safety).toBe('warning');
    expect(tools.flags).toHaveLength(1);
  });

  it('respeita maxSteps: última chamada sem ferramentas força resposta', async () => {
    const llm = createMockLlm([call('get_metrics', {}, '1'), call('get_metrics', {}, '2'), { content: 'Resumo final.' }]);
    const r = await runCoachAgent({ context: coachContext({ userText: 'status?' }), tools: recordingTools(), llm, maxSteps: 3 });
    expect(r.mode).toBe('llm');
    expect(r.messages).toEqual(['Resumo final.']);
    expect(llm.calls).toHaveLength(3);
    expect(llm.calls[2]!.options.toolChoice).toBe('none');
  });

  it('maxSteps atingido sem texto → fallback offline com error', async () => {
    const llm = createMockLlm([call('get_metrics', {}, '1'), call('get_metrics', {}, '2')]);
    const r = await runCoachAgent({ context: coachContext({ userText: 'status?' }), tools: recordingTools(), llm, maxSteps: 2 });
    expect(r.mode).toBe('offline');
    expect(r.error).toMatch(/resposta final/);
    expect(r.messages[0]!.length).toBeGreaterThan(10);
    expect(llm.calls).toHaveLength(2);
  });

  it('erro/timeout do LLM → fallback offline preenchendo error', async () => {
    const llm = createMockLlm([{ name: MOCK_THROW, content: 'OpenRouter: tempo esgotado após 45000 ms' }]);
    const r = await runCoachAgent({ context: coachContext({ userText: 'dormi mal hoje' }), tools: recordingTools(), llm });
    expect(r.mode).toBe('offline');
    expect(r.error).toMatch(/tempo esgotado/);
    expect(r.messages[0]).toMatch(/sono/i);
  });

  it('segurança urgente/bloqueante: sem LLM, resposta fixa e flag', async () => {
    const llm = createMockLlm([{ content: 'não deveria ser chamado' }]);
    const tools = recordingTools();
    const r = await runCoachAgent({ context: coachContext({ userText: 'estou com dor no peito forte e falta de ar' }), tools, llm });
    expect(r.safety).toBe('urgent');
    expect(r.messages[0]).toMatch(/192/);
    expect(llm.calls).toHaveLength(0);
    expect(tools.flags[0]!.severity).toBe('urgent');
    expect(r.toolCalls).toEqual([{ name: 'flag_safety', ok: true }]);

    const r2 = await runCoachAgent({ context: coachContext({ userText: 'vou fazer jejum de 4 dias' }), tools, llm: null });
    expect(r2.safety).toBe('blocking');
    expect(r2.proposalIds).toEqual([]);
  });

  it('warning passa para o LLM com instrução de cautela', async () => {
    const llm = createMockLlm([{ content: 'Evite carga no ombro hoje.' }]);
    const r = await runCoachAgent({ context: coachContext({ userText: 'meu ombro está doendo' }), tools: recordingTools(), llm });
    expect(r.mode).toBe('llm');
    expect(r.safety).toBe('warning');
    expect(llm.calls[0]!.messages.some((m) => m.role === 'system' && String(m.content).includes('joint_pain'))).toBe(true);
  });

  it('histórico recente vira turnos user/assistant', async () => {
    const llm = createMockLlm([{ content: 'ok' }]);
    await runCoachAgent({ context: coachContext({ userText: 'e agora?', recentMessages: [{ role: 'user', content: 'oi', createdAt: '2026-12-22T10:00:00Z' }, { role: 'coach', content: 'olá!', createdAt: '2026-12-22T10:00:01Z' }] }), tools: recordingTools(), llm });
    const roles = llm.calls[0]!.messages.map((m) => m.role);
    expect(roles).toEqual(['system', 'system', 'user', 'assistant', 'system', 'user']);
  });
});
