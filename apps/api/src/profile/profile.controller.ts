import { Body, Controller, Get, Post, Put } from '@nestjs/common';
import { consentRequestSchema, interviewSchema, type ConsentRequest, type Interview, type Profile } from '@linesfit/contracts';
import { CurrentUser } from '../auth/decorators.js';
import type { AuthUser } from '../common/types.js';
import { zodPipe } from '../common/zod-validation.pipe.js';
import { ProfileService, type ConsentRecord } from './profile.service.js';

@Controller()
export class ProfileController {
  constructor(private readonly profile: ProfileService) {}

  @Get('profile')
  get(@CurrentUser() user: AuthUser): Promise<Profile> {
    return this.profile.get(user);
  }

  @Put('profile')
  put(@CurrentUser() user: AuthUser, @Body(zodPipe(interviewSchema)) body: Interview): Promise<Profile> {
    return this.profile.put(user, body);
  }

  @Post('consents')
  consent(@CurrentUser() user: AuthUser, @Body(zodPipe(consentRequestSchema)) body: ConsentRequest): Promise<ConsentRecord> {
    return this.profile.recordConsent(user, body);
  }
}
