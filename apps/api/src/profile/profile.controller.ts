import { Body, Controller, Get, Post, Put } from '@nestjs/common';
import {
  consentRequestSchema, consentSchema, consentStateSchema, interviewSchema, profileSchema,
  type Consent, type ConsentRequest, type ConsentState, type Interview, type Profile,
} from '@linesfit/contracts';
import { CurrentUser } from '../auth/decorators.js';
import type { AuthUser } from '../common/types.js';
import { zodPipe } from '../common/zod-validation.pipe.js';
import { PhotosService } from '../storage/photos.service.js';
import { ProfileService } from './profile.service.js';

@Controller()
export class ProfileController {
  constructor(private readonly profile: ProfileService, private readonly photos: PhotosService) {}

  @Get('profile')
  async get(@CurrentUser() user: AuthUser): Promise<Profile> {
    return profileSchema.parse(await this.profile.get(user));
  }

  @Put('profile')
  async put(@CurrentUser() user: AuthUser, @Body(zodPipe(interviewSchema)) body: Interview): Promise<Profile> {
    return profileSchema.parse(await this.profile.put(user, body));
  }

  @Post('consents')
  async consent(@CurrentUser() user: AuthUser, @Body(zodPipe(consentRequestSchema)) body: ConsentRequest): Promise<Consent> {
    const consent = await this.profile.recordConsent(user, body);
    // retirar a permissão de guardar apaga o que já foi guardado
    if (body.purpose === 'photo_storage' && body.decision !== 'granted') await this.photos.deleteAll(user);
    return consentSchema.parse(consent);
  }

  /** Estado atual: última decisão por finalidade (finalidades nunca decididas ficam de fora). */
  @Get('consents')
  async listConsents(@CurrentUser() user: AuthUser): Promise<ConsentState> {
    return consentStateSchema.parse(await this.profile.consentState(user));
  }
}
