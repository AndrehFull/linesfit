import type { CoachRunResult, LlmMessage, LlmResponse, LlmUsage, RunCoachOptions } from '../types.js';
import { screenUserText } from '../safety.js';
import { COACH_PROMPT_VERSION, COACH_SYSTEM_PROMPT, serializeContext, triggerInstruction } from './prompts.js';
import { executeTool, maxSeverity, toolDefinitions, type ToolRunState } from './tools.js';
import { looksGarbled } from './text-quality.js';
import { localDate, normalizeText } from '../util.js';
import { runOffline } from './offline.js';

const DEFAULT_MAX_STEPS = 7;
const MAX_HISTORY = 16;
/** chamadas de ferramenta atendidas por passo; o excedente recebe erro (controle de custo/abuso) */
export const MAX_TOOL_CALLS_PER_STEP = 8;

function addUsage(a: LlmUsage | null, b: LlmUsage): LlmUsage {
  if (!a) return { ...b };
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    costUsd: a.costUsd === null && b.costUsd === null ? null : (a.costUsd ?? 0) + (b.costUsd ?? 0),
  };
}

const CLAIMS_PROPOSAL = /\b(?:deixei|criei|montei|fiz|coloquei|mandei|preparei)\b[^.!?\n]{0,80}\bpropost|\bpropus\b|\bproposta (?:criada|enviada|pronta)\b|\*\*proposta:?\*\*|\bcancelei\b[^.!?\n]{0,40}\btreino/;
const RECORD_TOOLS = ['log_meal', 'log_progress', 'log_check_in'];
const CLAIMS_RECORD = /\bregistrei\b|\bcorrigi\b|\bcorrigido:/;

/** O que o texto diz que fez, mas nenhuma ferramenta confirmou nesta execução. */
export function unmetClaim(text: string, state: Pick<ToolRunState, 'proposalIds' | 'toolCalls'>): 'proposal' | 'record' | null {
  const t = normalizeText(text);
  if (state.proposalIds.length) return null;
  if (CLAIMS_PROPOSAL.test(t)) return 'proposal';
  return CLAIMS_RECORD.test(t) && !state.toolCalls.some((c) => RECORD_TOOLS.includes(c.name) && c.ok) ? 'record' : null;
}

function newState(): ToolRunState {
  return { proposalIds: [], noteIds: [], proposalKeys: new Set(), safety: null, toolCalls: [] };
}

/** depois de registradas, as fotos não precisam voltar ao modelo a cada passo */
function dropImages(messages: LlmMessage[]): void {
  for (const m of messages) {
    if (Array.isArray(m.content) && m.content.some((p) => p.type === 'image_url')) {
      m.content = `${m.content.flatMap((p) => (p.type === 'text' ? [p.text] : [])).join(' ')} (fotos já analisadas e registradas)`;
    }
  }
}

export async function runCoachAgent(options: RunCoachOptions): Promise<CoachRunResult> {
  const { context, tools, llm } = options;
  const maxSteps = Math.max(1, options.maxSteps ?? DEFAULT_MAX_STEPS);
  const started = Date.now();
  const state = newState();

  // 1) safety screening before any LLM call
  let cautionRules: string[] = [];
  if (context.userText) {
    const screen = screenUserText(context.userText);
    if ((screen.severity === 'urgent' || screen.severity === 'blocking') && screen.response) {
      let ok = true;
      try {
        await tools.flagSafety({ rule: screen.rules.join(','), severity: screen.severity, context: context.userText.slice(0, 200) });
      } catch {
        ok = false;
      }
      return {
        mode: 'offline', messages: [screen.response], proposalIds: [], noteIds: [], safety: screen.severity,
        toolCalls: [{ name: 'flag_safety', ok }], usage: null, model: null, provider: null,
        promptVersion: COACH_PROMPT_VERSION, latencyMs: Date.now() - started,
      };
    }
    if (screen.severity) {
      state.safety = maxSeverity(state.safety, screen.severity);
      cautionRules = screen.rules;
    }
  }

  let garbledReplies = 0;
  const offlineResult = async (error?: string, usage: LlmUsage | null = null, model: string | null = null, provider: string | null = null): Promise<CoachRunResult> => {
    const message = await runOffline(context, tools, state, cautionRules);
    const result: CoachRunResult = {
      mode: 'offline', messages: [message], proposalIds: state.proposalIds, noteIds: state.noteIds, safety: state.safety,
      toolCalls: state.toolCalls, usage, model, provider, promptVersion: COACH_PROMPT_VERSION, latencyMs: Date.now() - started,
    };
    if (error !== undefined) result.error = error;
    if (garbledReplies > 0) result.garbledReplies = garbledReplies;
    return result;
  };

  // 2) offline mode
  if (!llm) return offlineResult();

  // 3) agentic loop
  const messages: LlmMessage[] = [
    { role: 'system', content: COACH_SYSTEM_PROMPT },
    { role: 'system', content: serializeContext(context) },
  ];
  if (cautionRules.length) {
    messages.push({ role: 'system', content: `Sinal de atenção detectado na mensagem (${cautionRules.join(', ')}). Não prescreva para a região/sintoma; oriente cautela e procurar profissional se persistir. Considere flag_safety com severity "warning".` });
  }
  const today = localDate(context.now, context.timezone);
  // sem a data, um "hoje dormi mal" de dias atrás pareceria atual
  const datePrefix = (iso: string): string => {
    const day = localDate(iso, context.timezone);
    return day === today ? '' : `[${day}] `;
  };
  for (const m of context.recentMessages.slice(-MAX_HISTORY)) {
    messages.push({ role: m.role === 'user' ? 'user' : 'assistant', content: m.role === 'user' ? datePrefix(m.createdAt) + m.content : m.content });
  }
  const instruction = triggerInstruction(context.trigger);
  if (context.trigger === 'user_message' && context.userText) {
    messages.push({ role: 'system', content: instruction });
    messages.push({ role: 'user', content: options.images?.length
      ? [{ type: 'text', text: context.userText }, ...options.images.map((url) => ({ type: 'image_url' as const, image_url: { url } }))]
      : context.userText });
  } else {
    messages.push({ role: 'user', content: `[${context.trigger}] ${instruction}` });
  }

  const defs = toolDefinitions();
  let usage: LlmUsage | null = null;
  let model: string | null = llm.model;
  let provider: string | null = llm.provider;
  let finalText: string | null = null;
  let checked = false;
  const garbled = (text: string): boolean => looksGarbled(text, JSON.stringify(messages, (key, value: unknown) => (key === 'image_url' ? undefined : value)));

  try {
    for (let step = 0; step < maxSteps; step++) {
      const lastStep = step === maxSteps - 1;
      if (lastStep && step > 0) {
        messages.push({ role: 'system', content: 'Limite de passos atingido: responda agora ao usuário com o que já sabe, sem chamar ferramentas.' });
      }
      const ask = (): Promise<LlmResponse> => llm.chat(messages, { tools: defs, toolChoice: lastStep && step > 0 ? 'none' : 'auto', temperature: 0.4, maxTokens: 2000 });
      let res = await ask();
      usage = addUsage(usage, res.usage);
      if (typeof res.message.content === 'string' && garbled(res.message.content)) {
        garbledReplies++;
        res = await ask();
        usage = addUsage(usage, res.usage);
        if (typeof res.message.content === 'string' && garbled(res.message.content)) {
          garbledReplies++;
          throw new Error('texto corrompido em duas respostas seguidas');
        }
      }
      model = res.model;
      provider = res.provider;
      const calls = res.message.toolCalls ?? [];
      if (calls.length > 0 && !lastStep) {
        messages.push({ role: 'assistant', content: res.message.content ?? null, toolCalls: calls, ...(res.message.providerBlocks ? { providerBlocks: res.message.providerBlocks } : {}) });
        for (const [idx, call] of calls.entries()) {
          const content = idx < MAX_TOOL_CALLS_PER_STEP
            ? await executeTool(call.name, call.arguments, tools, context, state)
            : JSON.stringify({ ok: false, error: `máximo de ${MAX_TOOL_CALLS_PER_STEP} ferramentas por passo; chamada ignorada` });
          messages.push({ role: 'tool', toolCallId: call.id, name: call.name, content });
        }
        if (state.toolCalls.some((c) => c.name === 'log_meal' && c.ok)) dropImages(messages);
        continue;
      }
      const text = typeof res.message.content === 'string' ? res.message.content.trim() : '';
      if (text) finalText = text;
      const claim = text && context.trigger === 'user_message' ? unmetClaim(text, state) : null;
      if (claim && !checked && step < maxSteps - 2) {
        // dizer que fez sem ter feito é o pior erro possível aqui: confere uma vez
        checked = true;
        messages.push({ role: 'assistant', content: text });
        messages.push({ role: 'user', content: `[verificação do app, não é o usuário] Sua resposta diz que ${claim === 'proposal' ? 'há uma proposta, mas nenhuma ferramenta de proposta (create_proposal, change_menu, delete_meal, cancel_workout, log_workout)' : 'algo foi registrado, mas nenhuma ferramenta de registro (log_meal, log_progress, log_check_in, log_workout)'} foi concluída nesta conversa. Se é o que ele pediu, chame a ferramenta agora. Depois escreva a resposta final completa para o usuário, sem citar esta verificação. Se você falava de algo antigo, repita a resposta.` });
        continue;
      }
      if (claim && !(claim === 'proposal' && context.recentProposals?.some((p) => p.status === 'pending')) && !(claim === 'record' && context.mealsToday?.length)) {
        finalText = `${text}\n\n**Atenção:** ${claim === 'proposal' ? 'a proposta não foi criada' : 'nada foi registrado'} desta vez. Peça de novo, por favor.`;
      }
      break;
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return offlineResult(`LLM falhou: ${msg}`.slice(0, 500), usage, model, provider);
  }

  if (!finalText) return offlineResult('LLM não produziu resposta final', usage, model, provider);

  return {
    mode: 'llm', messages: [finalText], proposalIds: state.proposalIds, noteIds: state.noteIds, safety: state.safety,
    toolCalls: state.toolCalls, usage, model, provider, promptVersion: COACH_PROMPT_VERSION, latencyMs: Date.now() - started,
    ...(garbledReplies > 0 ? { garbledReplies } : {}),
  };
}
