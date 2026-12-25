import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { ApiError } from '@linesfit/contracts';
import type { Request, Response } from 'express';
import { safeErrorMessage, safeStack } from './safe-error.js';

const DEFAULT_MESSAGES: Partial<Record<number, string>> = {
  400: 'Requisição inválida.',
  401: 'Não autenticado.',
  403: 'Acesso negado.',
  404: 'Recurso não encontrado.',
  409: 'Conflito com o estado atual.',
  413: 'Conteúdo grande demais.',
  429: 'Muitas requisições. Tente novamente em instantes.',
  500: 'Erro interno. Tente novamente.',
  501: 'Ainda não disponível.',
};

function errorName(status: number): string {
  const key = HttpStatus[status];
  if (!key) return 'Error';
  return key.toLowerCase().split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

/** Padroniza toda resposta de erro no formato `apiErrorSchema`. Nunca expõe stack ou SQL. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('HTTP');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | undefined;
    let details: unknown;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else if (body && typeof body === 'object') {
        const b = body as { message?: unknown; details?: unknown };
        if (typeof b.message === 'string') message = b.message;
        else if (Array.isArray(b.message)) message = b.message.join('; ');
        details = b.details;
      }
      // Mensagens padrão em inglês do Nest/Express → pt-BR
      if (status === 404 && message?.startsWith('Cannot ')) message = 'Rota não encontrada.';
    } else if (isHttpLikeError(exception)) {
      // erros de middlewares do express (ex.: body-parser) que carregam status 4xx
      status = exception.status;
    }

    if (status >= 500) {
      // Apenas mensagem/stack técnica; nunca o corpo da requisição nem parâmetros de SQL (conteúdo do usuário).
      this.logger.error(`[${req.requestId ?? '-'}] ${req.method} ${req.path} → ${status}: ${safeErrorMessage(exception)}`, safeStack(exception));
      if (!(exception instanceof HttpException)) message = undefined;
    }

    const payload: ApiError = {
      statusCode: status,
      error: errorName(status),
      message: message ?? DEFAULT_MESSAGES[status] ?? 'Erro.',
      ...(details !== undefined ? { details } : {}),
    };
    if (!res.headersSent) res.status(status).json(payload);
  }
}

function isHttpLikeError(e: unknown): e is { status: number } {
  const status = (e as { status?: unknown } | null)?.status;
  return typeof status === 'number' && status >= 400 && status < 500;
}
