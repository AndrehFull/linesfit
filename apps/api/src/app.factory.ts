import 'reflect-metadata';
import { BadRequestException, PayloadTooLargeException, type LogLevel } from '@nestjs/common';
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
  app.use(cookieParser());
  app.useBodyParser('json', { limit: config.bodyLimit });
  app.useBodyParser('urlencoded', { limit: '100kb', extended: false });
  app.use(bodyParserErrors);
  app.enableCors({ origin: config.webOrigins, credentials: true });
  app.setGlobalPrefix('v1');
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableShutdownHooks();
  await app.init();
  return app;
}

/** Converte erros do body-parser em exceções HTTP com mensagem em pt-BR. */
function bodyParserErrors(err: unknown, _req: Request, _res: Response, next: NextFunction): void {
  const type = (err as { type?: string } | null)?.type;
  if (type === 'entity.parse.failed') return next(new BadRequestException('JSON inválido no corpo da requisição.'));
  if (type === 'entity.too.large') return next(new PayloadTooLargeException('Conteúdo grande demais (limite ~10 MB).'));
  next(err);
}
