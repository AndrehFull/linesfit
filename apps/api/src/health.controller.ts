import { Controller, Get } from '@nestjs/common';
import { healthResponseSchema, type HealthResponse } from '@linesfit/contracts';

@Controller('health')
export class HealthController {
  @Get()
  getHealth(): HealthResponse {
    return healthResponseSchema.parse({ status: 'ok', service: 'linesfit-api', timestamp: new Date().toISOString() });
  }
}
