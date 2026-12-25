import type { LlmChatOptions, LlmClient, LlmMessage, LlmResponse } from '../types.js';

export interface MockLlmClient extends LlmClient {
  /** messages received on each chat() call (deep copies) */
  readonly calls: Array<{ messages: LlmMessage[]; options: LlmChatOptions }>;
}

/** name used in a script entry to make that call throw (content = error message) */
export const MOCK_THROW = '__throw__';

/**
 * Deterministic LLM for tests: returns script entries in order as assistant messages.
 * An entry with `name: '__throw__'` makes that call reject with `content` as the message.
 * When the script is exhausted, chat() rejects.
 */
export function createMockLlm(script: Array<Partial<LlmMessage>>): MockLlmClient {
  const queue = [...script];
  const calls: MockLlmClient['calls'] = [];
  return {
    provider: 'mock',
    model: 'mock-model',
    calls,
    async chat(messages: LlmMessage[], options: LlmChatOptions = {}): Promise<LlmResponse> {
      const { signal: _signal, ...rest } = options;
      calls.push({ messages: structuredClone(messages), options: rest });
      const next = queue.shift();
      if (!next) throw new Error('mock LLM: script exhausted');
      if (next.name === MOCK_THROW) throw new Error(typeof next.content === 'string' ? next.content : 'mock LLM error');
      const message: LlmMessage = { role: next.role ?? 'assistant', content: next.content ?? null };
      if (next.toolCalls) message.toolCalls = next.toolCalls;
      if (next.toolCallId !== undefined) message.toolCallId = next.toolCallId;
      if (next.name !== undefined) message.name = next.name;
      return { message, usage: { inputTokens: 100, outputTokens: 20, costUsd: 0.0001 }, model: 'mock-model', provider: 'mock', latencyMs: 1 };
    },
  };
}
