import { Injectable } from '@nestjs/common';
import { createKieClient, createKieGptClient, createOpenRouterClient, type LlmClient } from '@linesfit/engine';
import { AppConfig } from '../config/app-config.js';

/**
 * Fornece os clientes de LLM (coach e visão). kie.ai por padrão, OpenRouter como alternativa. Sem chave → null (modo offline).
 * Testes sobrescrevem com `app.get(LlmRegistry).override({ coach: createMockLlm([...]) })`.
 */
@Injectable()
export class LlmRegistry {
  private coachClient: LlmClient | null;
  private visionClient: LlmClient | null;
  private bodyClient: LlmClient | null;

  constructor(config: AppConfig) {
    const { provider, apiKey, coachModel, visionModel, bodyModel, baseUrl, timeoutMs } = config.ai;
    const make = (model: string): LlmClient | null => {
      if (!apiKey) return null;
      const options = { apiKey, model, ...(baseUrl ? { baseUrl } : {}), ...(timeoutMs ? { timeoutMs } : {}) };
      return provider === 'kie' ? createKieClient(options) : createOpenRouterClient({ ...options, appName: 'LinesFit' });
    };
    this.coachClient = make(coachModel);
    this.visionClient = make(visionModel);
    // os GPT do kie.ai usam outro formato e outro endereço
    this.bodyClient = apiKey && provider === 'kie' && bodyModel.startsWith('gpt')
      ? createKieGptClient({ apiKey, model: bodyModel, ...(timeoutMs ? { timeoutMs } : {}) }) : make(bodyModel);
  }

  coach(): LlmClient | null {
    return this.coachClient;
  }

  vision(): LlmClient | null {
    return this.visionClient;
  }

  /** Avaliação corporal por foto. */
  body(): LlmClient | null {
    return this.bodyClient;
  }

  /** Troca os clientes em runtime (testes / diagnóstico). `null` força offline. */
  override(clients: { coach?: LlmClient | null; vision?: LlmClient | null; body?: LlmClient | null }): void {
    if (clients.coach !== undefined) this.coachClient = clients.coach;
    if (clients.body !== undefined) this.bodyClient = clients.body;
    if (clients.vision !== undefined) this.visionClient = clients.vision;
  }
}
