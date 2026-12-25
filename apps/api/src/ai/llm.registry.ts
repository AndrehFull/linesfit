import { Injectable } from '@nestjs/common';
import { createKieClient, createOpenRouterClient, type LlmClient } from '@linesfit/engine';
import { AppConfig } from '../config/app-config.js';

/**
 * Fornece os clientes de LLM (coach e visão). kie.ai por padrão, OpenRouter como alternativa. Sem chave → null (modo offline).
 * Testes sobrescrevem com `app.get(LlmRegistry).override({ coach: createMockLlm([...]) })`.
 */
@Injectable()
export class LlmRegistry {
  private coachClient: LlmClient | null;
  private visionClient: LlmClient | null;

  constructor(config: AppConfig) {
    const { provider, apiKey, coachModel, visionModel, baseUrl, timeoutMs } = config.ai;
    const make = (model: string): LlmClient | null => {
      if (!apiKey) return null;
      const options = { apiKey, model, ...(baseUrl ? { baseUrl } : {}), ...(timeoutMs ? { timeoutMs } : {}) };
      return provider === 'kie' ? createKieClient(options) : createOpenRouterClient({ ...options, appName: 'LinesFit' });
    };
    this.coachClient = make(coachModel);
    this.visionClient = make(visionModel);
  }

  coach(): LlmClient | null {
    return this.coachClient;
  }

  vision(): LlmClient | null {
    return this.visionClient;
  }

  /** Troca os clientes em runtime (testes / diagnóstico). `null` força offline. */
  override(clients: { coach?: LlmClient | null; vision?: LlmClient | null }): void {
    if (clients.coach !== undefined) this.coachClient = clients.coach;
    if (clients.vision !== undefined) this.visionClient = clients.vision;
  }
}
