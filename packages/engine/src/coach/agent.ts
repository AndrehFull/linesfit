import type { CoachRunResult, LlmMessage, LlmUsage, RunCoachOptions } from '../types.js';
import { screenUserText } from '../safety.js';
import { COACH_PROMPT_VERSION, COACH_SYSTEM_PROMPT, serializeContext, triggerInstruction } from './prompts.js';
import { executeTool, maxSeverity, toolDefinitions, type ToolRunState } from './tools.js';
import { runOffline } from './offline.js';

const DEFAULT_MAX_STEPS = 6;
const MAX_HISTORY = 10;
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

function newState(): ToolRunState {
  return { proposalIds: [], noteIds: [], proposalKeys: new Set(), safety: null, toolCalls: [] };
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

  const offlineResult = async (error?: string, usage: LlmUsage | null = null, model: string | null = null, provider: string | null = null): Promise<CoachRunResult> => {
    const message = await runOffline(context, tools, state, cautionRules);
    const result: CoachRunResult = {
      mode: 'offline', messages: [message], proposalIds: state.proposalIds, noteIds: state.noteIds, safety: state.safety,
      toolCalls: state.toolCalls, usage, model, provider, promptVersion: COACH_PROMPT_VERSION, latencyMs: Date.now() - started,
    };
    if (error !== undefined) result.error = error;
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
  for (const m of context.recentMessages.slice(-MAX_HISTORY)) {
    messages.push({ role: m.role === 'user' ? 'user' : 'assistant', content: m.content });
  }
  const instruction = triggerInstruction(context.trigger);
  if (context.trigger === 'user_message' && context.userText) {
    messages.push({ role: 'system', content: instruction });
    messages.push({ role: 'user', content: context.userText });
  } else {
    messages.push({ role: 'user', content: `[${context.trigger}] ${instruction}` });
  }

  const defs = toolDefinitions();
  let usage: LlmUsage | null = null;
  let model: string | null = llm.model;
  let provider: string | null = llm.provider;
  let finalText: string | null = null;

  try {
    for (let step = 0; step < maxSteps; step++) {
      const lastStep = step === maxSteps - 1;
      if (lastStep && step > 0) {
        messages.push({ role: 'system', content: 'Limite de passos atingido: responda agora ao usuário com o que já sabe, sem chamar ferramentas.' });
      }
      const res = await llm.chat(messages, lastStep && step > 0 ? { temperature: 0.4, maxTokens: 900 } : { tools: defs, temperature: 0.4, maxTokens: 900 });
      usage = addUsage(usage, res.usage);
      model = res.model;
      provider = res.provider;
      const calls = res.message.toolCalls ?? [];
      if (calls.length > 0 && !lastStep) {
        messages.push({ role: 'assistant', content: res.message.content ?? null, toolCalls: calls });
        for (const [idx, call] of calls.entries()) {
          const content = idx < MAX_TOOL_CALLS_PER_STEP
            ? await executeTool(call.name, call.arguments, tools, context, state)
            : JSON.stringify({ ok: false, error: `máximo de ${MAX_TOOL_CALLS_PER_STEP} ferramentas por passo; chamada ignorada` });
          messages.push({ role: 'tool', toolCallId: call.id, name: call.name, content });
        }
        continue;
      }
      const text = typeof res.message.content === 'string' ? res.message.content.trim() : '';
      if (text) finalText = text;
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
  };
}
