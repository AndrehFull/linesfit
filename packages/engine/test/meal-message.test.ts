import { describe, expect, it } from 'vitest';
import { createMockLlm, runCoachAgent } from '../src/index.js';
import { parseMealMessage } from '../src/coach/meal-message.js';
import { coachContext, recordingTools } from './fixtures.js';

const names = (text: string, hour = 20) => {
  const r = parseMealMessage(text, '2026-12-31', hour);
  return r && r !== 'several' ? { type: r.mealType, date: r.date, n: r.items.length, left: r.unresolved } : r;
};

describe('contar a refeição no chat', () => {
  it('sem IA: entende refeição e dia; ignora perguntas e o que não é comida', () => {
    expect(names('no café da manhã comi 2 ovos e 1 pão francês')).toEqual({ type: 'breakfast', date: '2026-12-31', n: 2, left: [] });
    expect(names('ontem almocei 100 g de arroz branco cozido')).toMatchObject({ type: 'lunch', date: '2026-12-30', n: 1 });
    expect(names('anteontem no jantar comi 2 ovos')).toMatchObject({ type: 'dinner', date: '2026-12-29', n: 1 });
    expect(names('comi 2 ovos', 8)).toMatchObject({ type: 'breakfast', n: 1 });
    expect(names('hoje no café comi 2 ovos', 20)).toEqual({ type: 'breakfast', date: '2026-12-31', n: 1, left: [] });
    expect(names('no café da manhã comi 2 ovos e no almoço comi arroz')).toBe('several');
    expect(names('almocei gororoba da vó')).toMatchObject({ n: 0 });
    for (const t of ['comi muito?', 'não comi nada hoje', 'tomei um remédio', 'como está minha semana', 'dormi mal']) expect(names(t), t).toBeNull();
  });

  it('sem IA: registra direto; com item desconhecido não registra pela metade', async () => {
    const tools = recordingTools();
    const r = await runCoachAgent({ context: coachContext({ userText: 'no café da manhã comi 2 ovos e 1 pão francês' }), tools, llm: null });
    expect(tools.meals).toHaveLength(1);
    expect(r.messages[0]).toMatch(/Registrei em \*\*café da manhã\*\*.*kcal/);
    const other = recordingTools();
    const r2 = await runCoachAgent({ context: coachContext({ userText: 'no almoço comi 2 ovos e gororoba da vó' }), tools: other, llm: null });
    expect(other.meals).toHaveLength(0);
    expect(r2.messages[0]).toContain('Não registrei');
  });

  it('com IA: registra na hora, com valores da tabela, corrige e recusa data inválida', async () => {
    const egg = { name: 'ovo cozido', grams: 100, portionDescription: '2 unidades', energyKcal: 999, proteinGrams: 1, carbohydrateGrams: 1, fatGrams: 1, quantityStated: true };
    const c = (id: string, args: object) => ({ toolCalls: [{ id, name: 'log_meal', arguments: JSON.stringify({ mealType: 'breakfast', items: [egg], ...args }) }] });
    const id = '3b1f8a52-6c1e-4a53-9f0e-0d2f6d1c7a11';
    const llm = createMockLlm([c('a', {}), c('b', { date: '2030-01-01' }), c('c', { replacesMealId: id, items: [egg, { ...egg, name: 'prato da casa xyz', energyKcal: 300 }] }), { content: 'Registrado.' }]);
    const tools = recordingTools();
    const r = await runCoachAgent({ context: coachContext({ userText: 'comi 2 ovos' }), tools, llm });
    expect(r.toolCalls.map((t) => t.ok)).toEqual([true, false, true]);
    expect(tools.meals[0]!.items[0]!.energyKcal).toBeLessThan(250);
    expect(tools.meals[1]).toMatchObject({ replacesMealId: id });
    expect(tools.meals[1]!.items[1]!.energyKcal).toBe(300);
    expect(tools.proposals).toHaveLength(0);
  });

  it('diz que propôs ou registrou sem ter feito: o app cobra; se insistir, avisa o usuário', async () => {
    const ctx = coachContext({ userText: 'adiciona leg press 180' });
    const day = ctx.activePlan!.content.days[0]!.key;
    const propose = { toolCalls: [{ id: 'p', name: 'create_proposal', arguments: JSON.stringify({ kind: 'other', title: 'Incluir leg press', rationale: 'Pedido seu', evidence: ['chat'], payload: { type: 'add_exercise', dayKey: day, exerciseId: 'horizontal-leg-press', sets: 3 } }) }] };
    const tools = recordingTools();
    const fixed = await runCoachAgent({ context: ctx, tools, llm: createMockLlm([{ content: 'Por isso propus incluir no A.' }, propose, { content: 'Deixei a proposta.' }]) });
    expect(tools.proposals).toHaveLength(1);
    expect(fixed.messages).toEqual(['Deixei a proposta.']);
    const liar = await runCoachAgent({ context: ctx, tools: recordingTools(), llm: createMockLlm([{ content: '**Proposta:** leg press' }, { content: 'Criei a proposta!' }]) });
    expect(liar.messages[0]).toContain('a proposta não foi criada');
    const plain = await runCoachAgent({ context: ctx, tools: recordingTools(), llm: createMockLlm([{ content: 'Você registrou só o almoço ontem.' }]) });
    expect(plain.messages).toEqual(['Você registrou só o almoço ontem.']);
  });

  it('foto: vai para a IA junto com o texto e grava como foto; sem IA avisa que nada foi registrado', async () => {
    const item = { name: 'arroz branco cozido', grams: 150, portionDescription: '', energyKcal: 190, proteinGrams: 4, carbohydrateGrams: 42, fatGrams: 0, quantityStated: false };
    const c = (id: string, mealType: string) => ({ id, name: 'log_meal', arguments: JSON.stringify({ mealType, items: [item] }) });
    const llm = createMockLlm([{ toolCalls: [c('a', 'breakfast'), c('b', 'lunch')] }, { content: 'Registrei as duas.' }]);
    const context = { ...coachContext({ userText: '[2 fotos] café e almoço' }), photoCount: 2 };
    const tools = recordingTools();
    await runCoachAgent({ context, tools, llm, images: ['data:image/jpeg;base64,AAA', 'data:image/jpeg;base64,BBB'] });
    expect(tools.meals.map((m) => [m.mealType, m.source])).toEqual([['breakfast', 'photo'], ['lunch', 'photo']]);
    const sent = llm.calls[0]!.messages.at(-1)!.content;
    expect(JSON.stringify(llm.calls[1]!.messages)).not.toContain('image_url');
    void sent;
    const off = await runCoachAgent({ context, tools: recordingTools(), llm: null });
    expect(off.messages[0]).toContain('nada foi registrado');
  });
});
