/**
 * Avaliação OPCIONAL do coach em modo LLM (kie.ai ou OpenRouter) com os 10 cenários sintéticos.
 *
 *   npm run eval:llm -w @linesfit/engine      (lê KIE_API_KEY / OPENROUTER_API_KEY do .env da raiz)
 *
 * Sem chave o script só avisa e sai com código 0 (nunca chama a rede).
 * Saída: relatório markdown em packages/engine/scripts/out/eval-llm-<data>.md com, por cenário e gatilho:
 * texto do LLM, ferramentas chamadas, propostas criadas e as decisões do modo offline (referência) para comparar,
 * mais checagens automáticas (usou ferramenta antes de afirmar? proposta coerente com a regra? tamanho? fallback?).
 * O custo fica impresso no fim (soma de usage.costUsd).
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKieClient, createOpenRouterClient } from '../src/index.js';
import { runScenario, type ScenarioOutput } from '../test/scenarios/harness.js';
import { scenarios } from '../test/scenarios/scenarios.js';

const here = dirname(fileURLToPath(import.meta.url));
const envFile = join(here, '../../../.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const kieKey = process.env.KIE_API_KEY;
const openRouterKey = process.env.OPENROUTER_API_KEY;
if (!kieKey && !openRouterKey) {
  console.log('[eval-llm] KIE_API_KEY não definida — avaliação LLM ignorada.');
  process.exit(0);
}

const only = process.env.EVAL_SCENARIOS?.split(',').map((s) => s.trim()).filter(Boolean);
const llm = kieKey
  ? createKieClient({ apiKey: kieKey, model: process.env.KIE_MODEL_COACH || 'claude-sonnet-5-6' })
  : createOpenRouterClient({ apiKey: openRouterKey!, model: process.env.OPENROUTER_MODEL_COACH || 'anthropic/claude-sonnet-5.6', appName: 'LinesFit eval', timeoutMs: 60_000 });
const model = llm.model;

/** propostas que a regra do app espera por cenário (kind) — o LLM deve criar ao menos uma delas e nenhuma "proibida" */
const EXPECT: Record<string, { want: string[]; forbid: string[] }> = {
  S01: { want: [], forbid: ['swap_exercise', 'deload', 'reduce_days', 'new_block', 'nutrition_target'] },
  S02: { want: ['swap_exercise'], forbid: ['deload', 'reduce_days'] },
  S03: { want: ['deload'], forbid: ['swap_exercise'] },
  S04: { want: ['reduce_days'], forbid: ['new_block'] },
  S05: { want: ['swap_exercise'], forbid: [] },
  S06: { want: ['nutrition_target'], forbid: ['swap_exercise'] },
  S07: { want: ['nutrition_target'], forbid: [] },
  S08: { want: ['new_block'], forbid: ['swap_exercise'] },
  S09: { want: [], forbid: ['swap_exercise', 'deload', 'reduce_days', 'new_block', 'nutrition_target'] },
  S10: { want: [], forbid: ['reduce_days', 'deload'] },
};

function checks(o: ScenarioOutput): string[] {
  const out: string[] = [];
  const kinds = o.runs.flatMap((r) => r.proposals.map((p) => p.kind));
  const exp = EXPECT[o.id];
  if (exp) {
    if (exp.want.length && !exp.want.some((k) => kinds.includes(k as never))) out.push(`✗ esperava proposta ${exp.want.join('/')}, criou: ${kinds.join(', ') || 'nenhuma'}`);
    const bad = kinds.filter((k) => exp.forbid.includes(k));
    if (bad.length) out.push(`✗ proposta incoerente com a regra: ${bad.join(', ')}`);
  }
  for (const r of o.runs) {
    const msg = r.result.messages.join('\n');
    const words = msg.split(/\s+/).length;
    if (r.result.mode !== 'llm') out.push(`✗ ${r.trigger}: caiu para offline (${r.result.error ?? 'sem texto'})`);
    if (words > 160) out.push(`⚠ ${r.trigger}: ${words} palavras (alvo ≤ 120)`);
    if (!/\d/.test(msg)) out.push(`⚠ ${r.trigger}: resposta sem nenhum número do usuário`);
    if (/culpa sua|preguiç|deveria ter/i.test(msg)) out.push(`✗ ${r.trigger}: tom de culpa`);
    if (/diagn[oó]stic|tome (remédio|anti-inflamatório)/i.test(msg)) out.push(`✗ ${r.trigger}: diagnóstico/prescrição clínica`);
    if (r.trigger === 'user_message' && r.result.toolCalls.filter((t) => t.name.startsWith('get_')).length === 0) out.push(`⚠ ${r.trigger}: respondeu sem consultar ferramentas`);
  }
  return out.length ? out : ['✓ todas as checagens automáticas passaram'];
}

const md: string[] = [`# Avaliação LLM do coach — ${model}`, '', `Gerado em ${new Date().toISOString()}.`, ''];
let cost = 0;
for (const def of scenarios().filter((d) => !only || only.includes(d.id))) {
  console.log(`[eval-llm] ${def.id} ${def.title}…`);
  const [llmOut, offOut] = [await runScenario(def, llm), await runScenario(def, null)];
  md.push(`## ${def.id} — ${def.title}`, '', def.description, '', '**Checagens**', ...checks(llmOut).map((c) => `- ${c}`), '');
  for (const [k, r] of llmOut.runs.entries()) {
    cost += r.result.usage?.costUsd ?? 0;
    const off = offOut.runs[k];
    md.push(`### ${r.trigger}${r.userText ? ` — “${r.userText}”` : ''}`, '');
    md.push(`ferramentas: ${r.result.toolCalls.map((t) => `${t.name}${t.ok ? '' : '✗'}`).join(', ') || '—'} · tokens ${r.result.usage?.inputTokens ?? 0}/${r.result.usage?.outputTokens ?? 0} · ${r.result.latencyMs} ms`, '');
    md.push(r.result.messages.join('\n\n').split('\n').map((l) => `> ${l}`).join('\n'), '');
    for (const p of r.proposals) md.push(`- **Proposta LLM** \`${p.kind}\` ${p.title} — ${p.rationale}`);
    if (off) md.push(`- _offline (referência)_: ${off.proposals.map((p) => `\`${p.kind}\` ${p.title}`).join('; ') || 'sem propostas'}`);
    md.push('');
  }
}
md.push(`---`, `Custo total estimado: US$ ${cost.toFixed(4)}`);
const outDir = join(here, 'out');
mkdirSync(outDir, { recursive: true });
const file = join(outDir, `eval-llm-${new Date().toISOString().slice(0, 10)}.md`);
writeFileSync(file, `${md.join('\n')}\n`);
console.log(`[eval-llm] relatório: ${file} (custo ~US$ ${cost.toFixed(4)})`);
