import { describe, expect, it } from 'vitest';
import { LlmRegistry } from '../src/ai/llm.registry.js';
import { AppConfig } from '../src/config/app-config.js';

const make = (env: Record<string, string>) => new LlmRegistry(new AppConfig({ DATABASE_URL: 'postgresql://x', ...env }));

describe('escolha do provedor de IA', () => {
  it('sem chave fica offline', () => {
    expect(make({ KIE_API_KEY: '', OPENROUTER_API_KEY: '' }).coach()).toBeNull();
  });
  it('kie.ai tem prioridade e não herda o nome de modelo do OpenRouter', () => {
    const llm = make({ KIE_API_KEY: 'k', OPENROUTER_API_KEY: 'o', OPENROUTER_MODEL_COACH: 'anthropic/claude-sonnet-5.6' });
    expect(llm.coach()).toMatchObject({ provider: 'kie', model: 'claude-sonnet-5-6' });
    expect(llm.vision()).toMatchObject({ provider: 'kie', model: 'claude-sonnet-5-6' });
    expect(llm.body()).toMatchObject({ provider: 'kie', model: 'gpt-6-3-astra' });
  });
  it('OpenRouter entra quando é a única chave', () => {
    expect(make({ OPENROUTER_API_KEY: 'o' }).coach()).toMatchObject({ provider: 'openrouter', model: 'anthropic/claude-sonnet-5.6' });
  });
});
