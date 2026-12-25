import { createHttpApi, DEFAULT_API_URL } from './client';
import { createMockApi } from './mock';
import type { LinesFitApi } from './types';

export type { LinesFitApi } from './types';
export { ApiError, isApiError, friendlyError } from './errors';

export const USE_MOCKS = process.env.NEXT_PUBLIC_USE_MOCKS === '1';
export const API_URL = process.env.NEXT_PUBLIC_API_URL || DEFAULT_API_URL;

let instance: LinesFitApi | null = null;

/** API única do app: mock em memória (NEXT_PUBLIC_USE_MOCKS=1) ou HTTP real. */
export function getApi(): LinesFitApi {
  if (!instance) instance = USE_MOCKS ? createMockApi() : createHttpApi({ baseUrl: API_URL });
  return instance;
}

/** Apenas para testes. */
export function setApi(api: LinesFitApi | null): void {
  instance = api;
}
