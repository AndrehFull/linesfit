import { describe, expect, it } from 'vitest';
import { buildScanResult, calorieProposal, combineBodyFat, createKieGptClient, laggingProposals, measurementsFromReading, mergeReadings, tapeBodyFat } from '../src/index.js';

const photo = (view: 'front' | 'side') => ({ view, base64: '', width: 720, height: 1280 });
// corpo de 178 cm ocupando 80% de 1280 px → 0,1738 cm/px; 1 milésimo da largura = 0,1252 cm
const reading = {
  front: { headTop: 100, feet: 900, waist: [370, 630] as [number, number], neck: [452, 548] as [number, number], thigh: [360, 500] as [number, number], arm: [100, 900] as [number, number] },
  side: { headTop: 100, feet: 900, waist: [400, 590] as [number, number] },
};
const input = { photos: [photo('front'), photo('side')], tape: {}, sex: 'male' as const, heightCm: 178, weightKg: 80 };
const full = { usable: true, issue: null, ...reading, bodyFat: { low: 18, high: 24 }, fatAreas: ['abdomen' as const], strong: ['back' as const], lagging: ['shoulders' as const, 'back' as const], posture: [], confidence: 'high' as const };

describe('avaliação corporal', () => {
  it('converte pontos da foto em cm usando a altura como régua e descarta o impossível', () => {
    const m = measurementsFromReading(reading, input);
    expect(m.waistCm).toBeGreaterThan(80); expect(m.waistCm).toBeLessThan(98);
    expect(m.thighCm).toBeGreaterThan(50); expect(m.thighCm).toBeLessThan(62);
    expect(m.armCm).toBeUndefined(); // 100 cm de largura de braço
  });
  it('cintura mais larga na foto dá medida maior', () => {
    const wider = { ...reading, front: { ...reading.front, waist: [345, 655] as [number, number] } };
    expect(measurementsFromReading(wider, input).waistCm!).toBeGreaterThan(measurementsFromReading(reading, input).waistCm! + 3);
  });
  it('pontos trocados ou corpo minúsculo não geram medidas', () => {
    expect(measurementsFromReading({ front: { ...reading.front, headTop: 900, feet: 100 }, side: null }, input)).toEqual({});
  });
  it('fórmula da Marinha confere com valores conhecidos', () => {
    expect(tapeBodyFat({ waistCm: 85, neckCm: 38 }, 178, 'male')!).toBeCloseTo(16.4, 1);
    expect(tapeBodyFat({ waistCm: 75, neckCm: 33 }, 165, 'female')).toBeNull(); // falta quadril
    expect(tapeBodyFat({ waistCm: 75, neckCm: 33, hipCm: 98 }, 165, 'female')!).toBeGreaterThan(24);
  });
  it('faixa: estreita com fita e foto de acordo, avisa quando discordam, larga só com foto', () => {
    expect(combineBodyFat(20, { low: 19, high: 23 })).toMatchObject({ low: 18, high: 22, disagree: false });
    expect(combineBodyFat(14, { low: 26, high: 30 })).toMatchObject({ disagree: true });
    const only = combineBodyFat(null, { low: 20, high: 21 })!;
    expect(only.high - only.low).toBeGreaterThanOrEqual(6);
    expect(combineBodyFat(null, null)).toBeNull();
  });
  it('fita vale mais que foto; confiança nunca é alta; não repete músculo forte como fraco', () => {
    const r = buildScanResult(full, { ...input, tape: { waistCm: 88 } });
    expect(r.estimated.waistCm).toBeUndefined();
    expect(r.tape.waistCm).toBe(88);
    expect(r.confidence).not.toBe('high');
    expect(r.lagging).toEqual(['shoulders']);
    expect(r.notes.join(' ')).toMatch(/escolher de onde/);
  });
  it('abaixo do peso: não aponta onde "acumula gordura"', () => {
    expect(buildScanResult(full, { ...input, weightKg: 55 }).fatAreas).toEqual([]);
  });
  it('propõe séries e calorias só quando faz sentido', () => {
    const r = buildScanResult({ ...full, bodyFat: { low: 26, high: 32 } }, input);
    const plan = { name: 'x', split: 'A', weeks: 4, deload: false, days: [{ key: 'A', name: 'A', focus: ['shoulders' as const], exercises: [{ exerciseId: 'dumbbell-shoulder-press', name: 'Desenvolvimento', sets: 3, repMin: 8, repMax: 12, restSeconds: 90 }] }] };
    const [p] = laggingProposals(r, plan);
    expect(p?.payload).toMatchObject({ type: 'adjust_volume', sets: 4 });
    expect(laggingProposals(r, { ...plan, days: plan.days.map((d) => ({ ...d, exercises: d.exercises.map((e) => ({ ...e, sets: 5 })) })) })).toEqual([]);
    const targets = { energyKcal: 2900, proteinGrams: 160, tdeeKcal: 2600 };
    expect(calorieProposal(r, 'male', 'hypertrophy', targets)?.payload).toMatchObject({ energyKcal: 2600 });
    expect(calorieProposal(r, 'male', 'fat_loss', { ...targets, energyKcal: 2200 })).toBeNull();
  });
  it('três leituras: valor do meio, maioria nas listas e descarta medida que não se repete', () => {
    const r = (waist: [number, number], thigh: [number, number], low: number, lagging: Array<'shoulders' | 'chest'>) => ({ ...full, front: { headTop: 100, feet: 900, waist, thigh }, side: null, bodyFat: { low, high: low + 6 }, lagging });
    const { reading: m, estimated } = mergeReadings([r([370, 630], [360, 460], 18, ['shoulders']), r([372, 630], [360, 500], 30, ['shoulders', 'chest']), r([330, 670], [360, 550], 20, ['shoulders'])], input);
    expect(estimated.waistCm).toBeDefined();
    expect(estimated.thighCm).toBeUndefined();
    expect(m.bodyFat).toEqual({ low: 20, high: 26 });
    expect(m.lagging).toEqual(['shoulders']);
    expect(mergeReadings([r([370, 630], [360, 500], 18, [])], input)).toMatchObject({ estimated: {}, reading: { confidence: 'low' } });
  });
  it('cliente GPT do kie.ai: envia imagem, lê o texto e transforma recusa em erro 400', async () => {
    let sent: { input: Array<{ content: unknown[] }> } | null = null;
    const make = (json: object) => createKieGptClient({ apiKey: 'segredo', model: 'gpt-x', fetchImpl: (async (_u: string, o: { body: string }) => { sent = JSON.parse(o.body); return new Response(JSON.stringify(json)); }) as never });
    const messages = [{ role: 'user' as const, content: [{ type: 'image_url' as const, image_url: { url: 'data:x' } }] }];
    const ok = await make({ output: [{ content: [{ type: 'output_text', text: '{}' }] }], credits_consumed: 2 }).chat(messages);
    expect(ok).toMatchObject({ message: { content: '{}' }, usage: { costUsd: 0.01 } });
    expect(sent!.input[0]!.content).toEqual([{ type: 'input_image', image_url: 'data:x' }]);
    await expect(make({ output: [{ content: [{ type: 'refusal', refusal: 'não' }] }] }).chat(messages)).rejects.toThrow('HTTP 400');
    await expect(make({ code: 429, msg: 'calma segredo' }).chat(messages)).rejects.toThrow('HTTP 429: calma [redacted]');
  });
});
