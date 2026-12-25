import { z } from 'zod';
import type { Confidence, MealAnalysis, MealItemInput } from '@linesfit/contracts';
import type { LlmClient, LlmMessage, LlmUsage } from './types.js';
import { bestFoodMatch } from './foods.js';
import { clamp, round } from './util.js';

export const MEAL_PROMPT_VERSION = 'meal-photo-v1';

const confidenceLoose = z.preprocess((v) => (typeof v === 'string' ? v.toLowerCase().trim() : v), z.enum(['low', 'moderate', 'high'])).catch('low');
const num = z.preprocess((v) => (typeof v === 'string' ? Number(v.replace(',', '.')) : v), z.number().finite().nonnegative());

const llmItemSchema = z.object({
  name: z.string().min(1).max(120),
  grams: num.optional().nullable(),
  portionDescription: z.string().max(120).optional().nullable(),
  energyKcal: num.optional().nullable(),
  proteinGrams: num.optional().nullable(),
  carbohydrateGrams: num.optional().nullable(),
  fatGrams: num.optional().nullable(),
  confidence: confidenceLoose.optional(),
});

const llmMealSchema = z.object({
  status: z.enum(['complete', 'low_quality']).catch('complete'),
  confidence: confidenceLoose.optional(),
  items: z.array(llmItemSchema).max(40),
  limitations: z.array(z.string().max(200)).max(10).optional().default([]),
  message: z.string().max(500).optional().default(''),
});

const SYSTEM_PROMPT = `Você analisa fotos de refeições para um app brasileiro de nutrição.
Responda APENAS com JSON válido, sem texto fora do JSON, no formato:
{"status":"complete"|"low_quality","confidence":"low"|"moderate"|"high","items":[{"name":"nome do alimento em pt-BR","grams":número,"portionDescription":"ex.: 4 colheres de sopa","energyKcal":número,"proteinGrams":número,"carbohydrateGrams":número,"fatGrams":número,"confidence":"low"|"moderate"|"high"}],"limitations":["..."],"message":"resumo curto em pt-BR"}
Regras: use nomes comuns no Brasil (ex.: "arroz branco cozido", "feijão carioca cozido", "peito de frango grelhado"); estime gramas pela porção visível; não invente itens que não aparecem; se a foto estiver escura, borrada ou não for comida, use status "low_quality" e items vazio; liste limitações (molhos, óleo, itens ocultos, tamanho do prato). Seja conservador na confiança.`;

const unavailable = (message: string, limitations: string[] = []): MealAnalysis => ({ status: 'unavailable', confidence: 'low', items: [], limitations, message });

function extractJson(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try { return JSON.parse(trimmed); } catch { /* fallthrough */ }
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start >= 0 && end > start) return JSON.parse(trimmed.slice(start, end + 1));
  throw new Error('no JSON');
}

const CONF_RANK: Record<Confidence, number> = { low: 0, moderate: 1, high: 2 };
const minConf = (a: Confidence, b: Confidence): Confidence => (CONF_RANK[a] <= CONF_RANK[b] ? a : b);

function mapItem(item: z.infer<typeof llmItemSchema>): MealItemInput {
  const match = bestFoodMatch(item.name);
  const grams = item.grams ?? null;
  let confidence: Confidence = item.confidence ?? 'low';
  // photo estimates never claim high precision
  confidence = minConf(confidence, 'moderate');
  const out: MealItemInput = {
    name: item.name.slice(0, 120),
    portionDescription: (item.portionDescription ?? '').slice(0, 120),
    energyKcal: 0, proteinGrams: 0, carbohydrateGrams: 0, fatGrams: 0,
    confidence,
  };
  if (grams !== null) out.grams = clamp(round(grams, 0), 0, 3000);
  if (match && match.score >= 70 && grams !== null) {
    const factor = grams / 100;
    out.foodId = match.food.id;
    out.energyKcal = clamp(round(match.food.per100g.energyKcal * factor, 0), 0, 5000);
    out.proteinGrams = clamp(round(match.food.per100g.proteinGrams * factor, 1), 0, 500);
    out.carbohydrateGrams = clamp(round(match.food.per100g.carbohydrateGrams * factor, 1), 0, 800);
    out.fatGrams = clamp(round(match.food.per100g.fatGrams * factor, 1), 0, 400);
  } else {
    out.energyKcal = clamp(round(item.energyKcal ?? 0, 0), 0, 5000);
    out.proteinGrams = clamp(round(item.proteinGrams ?? 0, 1), 0, 500);
    out.carbohydrateGrams = clamp(round(item.carbohydrateGrams ?? 0, 1), 0, 800);
    out.fatGrams = clamp(round(item.fatGrams ?? 0, 1), 0, 400);
    if (grams === null) out.confidence = 'low';
  }
  return out;
}

function addUsage(a: LlmUsage | null, b: LlmUsage): LlmUsage {
  if (!a) return { ...b };
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    costUsd: a.costUsd === null && b.costUsd === null ? null : (a.costUsd ?? 0) + (b.costUsd ?? 0),
  };
}

export async function analyzeMealPhoto(args: { llm: LlmClient | null; imageBase64: string; mimeType: string; hint: string }): Promise<{ analysis: MealAnalysis; usage: LlmUsage | null; latencyMs: number }> {
  const started = Date.now();
  if (!args.llm) {
    return { analysis: unavailable('Análise por foto indisponível no momento. Registre a refeição manualmente pela busca de alimentos.'), usage: null, latencyMs: 0 };
  }
  const base64 = args.imageBase64.replace(/^data:[^,]*,/, '');
  const dataUrl = `data:${args.mimeType};base64,${base64}`;
  const userText = `Analise esta refeição.${args.hint.trim() ? ` Dica do usuário: "${args.hint.trim().slice(0, 300)}".` : ''}`;
  const messages: LlmMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: [{ type: 'text', text: userText }, { type: 'image_url', image_url: { url: dataUrl } }] },
  ];
  let usage: LlmUsage | null = null;
  let parsed: z.infer<typeof llmMealSchema> | null = null;
  try {
    for (let attempt = 0; attempt < 2 && !parsed; attempt++) {
      const res = await args.llm.chat(messages, { responseFormat: 'json_object', temperature: 0.1, maxTokens: 1200 });
      usage = addUsage(usage, res.usage);
      const text = typeof res.message.content === 'string' ? res.message.content : '';
      try {
        parsed = llmMealSchema.parse(extractJson(text));
      } catch (err) {
        if (attempt === 0) {
          messages.push({ role: 'assistant', content: text.slice(0, 4000) });
          messages.push({ role: 'user', content: `Sua resposta não é um JSON válido no formato pedido (${err instanceof Error ? err.message.slice(0, 200) : 'erro'}). Responda novamente apenas com o JSON corrigido.` });
        }
      }
    }
  } catch {
    return { analysis: unavailable('Não consegui analisar a foto agora. Tente novamente ou registre manualmente.'), usage, latencyMs: Date.now() - started };
  }
  if (!parsed) {
    return { analysis: unavailable('Não consegui interpretar a análise da foto. Registre a refeição manualmente.', ['Resposta do modelo em formato inválido']), usage, latencyMs: Date.now() - started };
  }

  const items = parsed.items.map(mapItem);
  const limitations = [...parsed.limitations];
  limitations.push('Estimativa visual: porções, óleo e molhos podem variar. Revise antes de salvar.');
  if (items.some((i) => !i.foodId)) limitations.push('Alguns itens não foram encontrados na tabela de alimentos; macros estimados pelo modelo.');

  if (parsed.status === 'low_quality' || items.length === 0) {
    return {
      analysis: { status: 'low_quality', confidence: 'low', items, limitations, message: parsed.message || 'A foto não permitiu identificar a refeição com segurança. Tente outra foto com boa luz, de cima, ou registre manualmente.' },
      usage, latencyMs: Date.now() - started,
    };
  }
  let overall: Confidence = minConf(parsed.confidence ?? 'low', 'moderate');
  for (const i of items) overall = minConf(overall, i.confidence);
  const total = Math.round(items.reduce((s, i) => s + i.energyKcal, 0));
  return {
    analysis: { status: 'complete', confidence: overall, items, limitations, message: parsed.message || `Identifiquei ${items.length} item(ns), ~${total} kcal no total. Confira as porções.` },
    usage, latencyMs: Date.now() - started,
  };
}
