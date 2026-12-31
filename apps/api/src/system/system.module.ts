import { Controller, Get, HttpCode, Module, Post, Query } from '@nestjs/common';
import { aiStatusSchema, updateStatusSchema, type AiStatus, type UpdateStatus } from '@linesfit/contracts';
import { CurrentUser } from '../auth/decorators.js';
import type { AuthUser } from '../common/types.js';
import { AiStatusService } from './ai-status.service.js';
import { BackupService } from './backup.service.js';
import { UpdateService } from './update.service.js';

@Controller('system/update')
export class SystemController {
  constructor(private readonly updates: UpdateService) {}

  @Get()
  async status(@CurrentUser() user: AuthUser, @Query('refresh') refresh?: string): Promise<UpdateStatus> {
    return updateStatusSchema.parse(await this.updates.status(user, refresh === '1'));
  }

  @Post()
  @HttpCode(202)
  async apply(@CurrentUser() user: AuthUser): Promise<UpdateStatus> {
    return updateStatusSchema.parse(await this.updates.apply(user));
  }
}

@Controller('system/ai')
export class AiStatusController {
  constructor(private readonly ai: AiStatusService, private readonly updates: UpdateService) {}

  @Get()
  async status(@CurrentUser() user: AuthUser, @Query('refresh') refresh?: string): Promise<AiStatus> {
    return aiStatusSchema.parse(await this.ai.status(await this.updates.isOwner(user), refresh === '1'));
  }
}

@Module({ controllers: [SystemController, AiStatusController], providers: [AiStatusService, BackupService, UpdateService], exports: [BackupService] })
export class SystemModule {}
