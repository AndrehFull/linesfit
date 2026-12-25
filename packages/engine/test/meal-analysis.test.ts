import { describe, expect, it } from 'vitest';
import { mealAnalysisSchema } from '@linesfit/contracts';
import { analyzeMealPhoto, createMockLlm, MOCK_THROW } from '../src/index.js';

const IMG = 'A'.repeat(200);

describe('analyzeMealPhoto', () => {
  it('sem llm → unavailable com orientação manual', async () => {
    const r = await analyzeMealPhoto({ llm: null, imageBase64: IMG, mimeType: 'image/jpeg', hint: '' });
    expect(r.analysis.status).toBe('unavailable');
    expect(r.analysis.message).toMatch(/manual/);
    expect(r.usage).toBeNull();
    expect(mealAnalysisSchema.safeParse(r.analysis).success).toBe(true);
  });

  it('com llm: envia imagem como data URL, valida JSON e recalcula macros pela tabela', async () => {
    const llm = createMockLlm([{
      content: JSON.stringify({
        status: 'complete', confidence: 'high',
        items: [
          { name: 'Arroz branco cozido', grams: 150, portionDescription: '6 colheres', energyKcal: 999, proteinGrams: 1, carbohydrateGrams: 1, fatGrams: 1, confidence: 'high' },
          { name: 'feijão', grams: 140, energyKcal: 100, proteinGrams: 7, carbohydrateGrams: 19, fatGrams: 1, confidence: 'moderate' },
          { name: 'Molho misterioso', energyKcal: 80, proteinGrams: 1, carbohydrateGrams: 5, fatGrams: 6, confidence: 'moderate' },
        ],
        limitations: ['Óleo do preparo não visível'], message: 'PF identificado',
      }),
    }]);
    const r = await analyzeMealPhoto({ llm, imageBase64: IMG, mimeType: 'image/png', hint: 'almoço' });
    expect(mealAnalysisSchema.safeParse(r.analysis).success).toBe(true);
    expect(r.analysis.status).toBe('complete');
    const [rice, beans, sauce] = r.analysis.items;
    expect(rice!.foodId).toBe('arroz-branco-cozido');
    expect(rice!.energyKcal).toBe(192); // 128 kcal/100 g × 1,5
    expect(rice!.confidence).toBe('moderate'); // nunca "high" por foto
    expect(beans!.foodId).toBe('feijao-carioca-cozido');
    expect(sauce!.foodId).toBeUndefined();
    expect(sauce!.confidence).toBe('low');
    expect(r.analysis.confidence).toBe('low');
    expect(r.analysis.limitations.length).toBeGreaterThanOrEqual(2);
    expect(r.usage?.inputTokens).toBe(100);
    const sent = llm.calls[0]!.messages[1]!.content as Array<{ type: string; image_url?: { url: string } }>;
    expect(sent[1]!.image_url!.url).toBe(`data:image/png;base64,${IMG}`);
    expect(llm.calls[0]!.options.responseFormat).toBe('json_object');
  });

  it('JSON inválido → 1 tentativa de reparo e sucesso', async () => {
    const llm = createMockLlm([{ content: 'Claro! Aqui está: {items: oops' }, { content: '```json\n{"status":"complete","confidence":"moderate","items":[{"name":"Banana","grams":70,"confidence":"moderate"}],"limitations":[],"message":"ok"}\n```' }]);
    const r = await analyzeMealPhoto({ llm, imageBase64: IMG, mimeType: 'image/jpeg', hint: '' });
    expect(r.analysis.status).toBe('complete');
    expect(r.analysis.items[0]!.foodId).toBe('banana-prata');
    expect(llm.calls).toHaveLength(2);
    expect(r.usage?.inputTokens).toBe(200);
  });

  it('JSON inválido duas vezes → unavailable', async () => {
    const llm = createMockLlm([{ content: 'nada' }, { content: 'ainda nada' }]);
    const r = await analyzeMealPhoto({ llm, imageBase64: IMG, mimeType: 'image/jpeg', hint: '' });
    expect(r.analysis.status).toBe('unavailable');
    expect(llm.calls).toHaveLength(2);
  });

  it('erro do LLM → unavailable', async () => {
    const r = await analyzeMealPhoto({ llm: createMockLlm([{ name: MOCK_THROW, content: 'HTTP 500' }]), imageBase64: IMG, mimeType: 'image/jpeg', hint: '' });
    expect(r.analysis.status).toBe('unavailable');
  });

  it('foto ruim → low_quality', async () => {
    const llm = createMockLlm([{ content: '{"status":"low_quality","confidence":"low","items":[],"limitations":["Foto escura"],"message":"Não consegui ver"}' }]);
    const r = await analyzeMealPhoto({ llm, imageBase64: IMG, mimeType: 'image/jpeg', hint: '' });
    expect(r.analysis.status).toBe('low_quality');
    expect(r.analysis.confidence).toBe('low');
  });
});
