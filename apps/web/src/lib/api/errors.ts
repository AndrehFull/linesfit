import type { ApiError as ApiErrorBody } from '@linesfit/contracts';

export type ApiErrorCode = 'network_error' | 'invalid_response' | 'http_error';

/** Erro tipado de qualquer chamada à API (real ou mock). */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly error: string;
  readonly details: unknown;

  constructor(init: { status: number; code: ApiErrorCode; error?: string; message: string; details?: unknown }) {
    super(init.message);
    this.name = 'ApiError';
    this.status = init.status;
    this.code = init.code;
    this.error = init.error ?? init.code;
    this.details = init.details;
  }

  static fromBody(status: number, body: ApiErrorBody): ApiError {
    return new ApiError({ status, code: 'http_error', error: body.error, message: body.message, details: body.details });
  }

  get isUnauthorized(): boolean {
    return this.status === 401;
  }
  get isNotFound(): boolean {
    return this.status === 404;
  }
}

export function isApiError(value: unknown): value is ApiError {
  return value instanceof ApiError;
}

/** Mensagem amigável em pt-BR para exibir ao usuário. */
export function friendlyError(error: unknown): string {
  if (isApiError(error)) {
    if (error.code === 'network_error') return 'Sem conexão com o servidor. Verifique a internet e tente de novo.';
    if (error.code === 'invalid_response') return 'O servidor respondeu em um formato inesperado.';
    if (error.status === 401) return 'Sua sessão expirou. Entre novamente.';
    if (error.status === 403) return 'Você não tem permissão para isso.';
    if (error.status === 404) return 'Não encontramos o que você procurava.';
    if (error.status === 409) return error.message || 'Conflito com dados existentes.';
    if (error.status === 429) return 'Muitas tentativas. Aguarde um pouco.';
    if (error.status >= 500) return 'O servidor teve um problema. Tente novamente em instantes.';
    return error.message || 'Algo deu errado.';
  }
  if (error instanceof Error) return error.message;
  return 'Algo deu errado.';
}
