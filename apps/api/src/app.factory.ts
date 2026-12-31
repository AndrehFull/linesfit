import 'reflect-metadata';
import { BadRequestException, ForbiddenException, PayloadTooLargeException, type LogLevel } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module.js';
import { AllExceptionsFilter } from './common/http-exception.filter.js';
import { requestContext } from './common/request-context.middleware.js';
import { AppConfig } from './config/app-config.js';

export interface CreateAppOptions {
  logger?: LogLevel[] | false;
}

/** Cria e configura a aplicação (usado por main.ts e pelos testes). */
export async function createApp(options: CreateAppOptions = {}): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
    logger: options.logger ?? (process.env.NODE_ENV === 'test' ? ['error', 'warn'] : ['log', 'error', 'warn']),
  });
  const config = app.get(AppConfig);

  app.disable('x-powered-by');
  if (process.env.TRUST_PROXY) app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? true : process.env.TRUST_PROXY);
  app.use(requestContext({ log: config.logRequests }));
  app.use(rejectForeignOrigins(config.webOrigins));
  app.use(cookieParser());
  // Só a análise de foto (base64) precisa de corpo grande; o resto fica em SMALL_BODY_BYTES.
  app.use(limitBodySize(SMALL_BODY_BYTES, LARGE_BODY_PATHS));
  app.useBodyParser('json', { limit: config.bodyLimit, reviver: rejectNulChars });
  // Sem parser urlencoded: a API só fala JSON (formulários cross-site não viram corpo válido).
  app.use(bodyParserErrors);
  app.enableCors({ origin: config.webOrigins, credentials: true });
  app.setGlobalPrefix('v1');
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableShutdownHooks();
  await app.init();
  return app;
}

/** Limite de corpo para rotas comuns (a foto de refeição usa BODY_LIMIT). */
export const SMALL_BODY_BYTES = 256 * 1024;
const LARGE_BODY_PATHS = new Set(['/v1/meals/analyze', '/v1/body/scans', '/v1/coach/messages']);
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Defesa em profundidade contra CSRF (além do cookie SameSite=Lax): requisições que mudam estado vindas
 * de navegador com `Origin` fora de WEB_ORIGIN são recusadas. Clientes sem Origin (curl, testes) passam.
 */
function rejectForeignOrigins(allowed: string[]) {
  const set = new Set(allowed);
  return (req: Request, _res: Response, next: NextFunction): void => {
    const origin = req.header('origin');
    if (!SAFE_METHODS.has(req.method) && origin && !set.has(origin)) {
      return next(new ForbiddenException('Origem não permitida.'));
    }
    next();
  };
}

/** Recusa cedo (pelo Content-Length) corpos grandes fora das rotas que precisam deles. */
function limitBodySize(maxBytes: number, largePaths: Set<string>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const length = Number(req.header('content-length') ?? 0);
    if (length > maxBytes && !largePaths.has(req.path)) {
      return next(new PayloadTooLargeException(`Conteúdo grande demais (limite ${Math.round(maxBytes / 1024)} KB).`));
    }
    next();
  };
}

/** Postgres não aceita U+0000 em text/jsonb (erro 22P05/22021 → 500); recusamos no parse (→ 400). */
function rejectNulChars(key: string, value: unknown): unknown {
  if (key.includes('\u0000') || (typeof value === 'string' && value.includes('\u0000'))) throw new SyntaxError('caractere NUL não permitido');
  return value;
}

/** Converte erros do body-parser em exceções HTTP com mensagem em pt-BR. */
function bodyParserErrors(err: unknown, _req: Request, _res: Response, next: NextFunction): void {
  const type = (err as { type?: string } | null)?.type;
  if (type === 'entity.parse.failed') return next(new BadRequestException('JSON inválido no corpo da requisição.'));
  if (type === 'entity.too.large') return next(new PayloadTooLargeException('Conteúdo grande demais (limite ~10 MB).'));
  next(err);
}
