import { createParamDecorator, type ExecutionContext, SetMetadata, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import type { AuthUser } from '../common/types.js';

export const IS_PUBLIC = 'linesfit:isPublic';
/** Marca rota como aberta (sem sessão). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Injeta `{ userId, tenantId, timezone, sessionId }` da sessão. */
export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthUser => {
  const req = ctx.switchToHttp().getRequest<Request>();
  if (!req.user) throw new UnauthorizedException('Não autenticado.');
  return req.user;
});
