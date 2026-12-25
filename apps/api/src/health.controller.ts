import { Controller, Get } from '@nestjs/common';
import { healthResponseSchema, type HealthResponse } from '@linesfit/contracts';
import { Public } from './auth/decorators.js';

@Controller('health')
export class HealthController {
  @Public()
  @Get()
  getHealth(): HealthResponse {
    return healthResponseSchema.parse({ status: 'ok', service: 'linesfit-api', timestamp: new Date().toISOString() });
  }
}
