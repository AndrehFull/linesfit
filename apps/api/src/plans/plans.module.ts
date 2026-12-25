import { Global, Module } from '@nestjs/common';
import { PlansController } from './plans.controller.js';
import { MenuService } from './menu.service.js';
import { PlansService } from './plans.service.js';

@Global()
@Module({ controllers: [PlansController], providers: [PlansService, MenuService], exports: [PlansService, MenuService] })
export class PlansModule {}
