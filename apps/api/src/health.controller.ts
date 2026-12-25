import { Controller, Get } from '@nestjs/common';
import { healthResponseSchema, type HealthResponse } from '@linesfit/contracts';
import { AuthService } from './auth/auth.service.js';
import { Public } from './auth/decorators.js';

@Controller('health')
export class HealthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Get()
  async getHealth(): Promise<HealthResponse> {
    return healthResponseSchema.parse({ status: 'ok', service: 'linesfit-api', timestamp: new Date().toISOString(), registrationOpen: await this.auth.registrationOpen() });
  }
}
