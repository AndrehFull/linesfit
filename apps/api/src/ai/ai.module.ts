import { Global, Module } from '@nestjs/common';
import { AiUsageService } from './ai-usage.service.js';
import { LlmRegistry } from './llm.registry.js';

@Global()
@Module({ providers: [LlmRegistry, AiUsageService], exports: [LlmRegistry, AiUsageService] })
export class AiModule {}
