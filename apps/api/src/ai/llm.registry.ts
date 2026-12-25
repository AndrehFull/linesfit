import { Injectable } from '@nestjs/common';
import { createOpenRouterClient, type LlmClient } from '@linesfit/engine';
import { AppConfig } from '../config/app-config.js';

/**
 * Fornece os clientes de LLM (coach e visão). Sem OPENROUTER_API_KEY → null (modo offline).
 * Testes sobrescrevem com `app.get(LlmRegistry).override({ coach: createMockLlm([...]) })`.
 */
@Injectable()
export class LlmRegistry {
  private coachClient: LlmClient | null;
  private visionClient: LlmClient | null;

  constructor(config: AppConfig) {
    const { apiKey, coachModel, visionModel, baseUrl, timeoutMs } = config.openRouter;
    const make = (model: string): LlmClient | null =>
      apiKey
        ? createOpenRouterClient({
          apiKey, model, appName: 'LinesFit',
          ...(baseUrl ? { baseUrl } : {}),
          ...(timeoutMs ? { timeoutMs } : {}),
        })
        : null;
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
