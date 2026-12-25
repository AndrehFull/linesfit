import { Global, Module } from '@nestjs/common';
import { EngineGateway } from './engine.gateway.js';

@Global()
@Module({ providers: [EngineGateway], exports: [EngineGateway] })
export class EngineModule {}
