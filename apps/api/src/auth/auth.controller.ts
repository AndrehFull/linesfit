import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { loginRequestSchema, registerRequestSchema, type LoginRequest, type Me, type RegisterRequest } from '@linesfit/contracts';
import type { Request, Response } from 'express';
import type { AuthUser } from '../common/types.js';
import { zodPipe } from '../common/zod-validation.pipe.js';
import { AuthService } from './auth.service.js';
import { CurrentUser, Public } from './decorators.js';
import { SESSION_COOKIE, SessionService } from './session.service.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly sessions: SessionService) {}

  @Public()
  @Post('register')
  async register(
    @Body(zodPipe(registerRequestSchema)) body: RegisterRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Me> {
    const user = await this.auth.register(body);
    const session = await this.sessions.create(user, req.header('user-agent'));
    this.sessions.setCookie(res, session.token, session.expiresAt);
    return user.me;
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body(zodPipe(loginRequestSchema)) body: LoginRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Me> {
    const user = await this.auth.login(body, req.ip ?? 'unknown');
    const session = await this.sessions.create(user, req.header('user-agent'));
    this.sessions.setCookie(res, session.token, session.expiresAt);
    return user.me;
  }

  /** Público para sempre conseguir limpar o cookie, mesmo com sessão expirada. */
  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    const token = (req.cookies as Record<string, string> | undefined)?.[SESSION_COOKIE];
    if (token) await this.sessions.revoke(token);
    this.sessions.clearCookie(res);
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser): Promise<Me> {
    return this.auth.me(user);
  }
}
