/**
 * Refinamentos da API sobre schemas de @linesfit/contracts.
 */
import { updateMeRequestSchema as baseUpdateMeRequestSchema, type UpdateMeRequest } from '@linesfit/contracts';
import { isValidTimezone } from '../common/time.js';

/** Contrato + fuso IANA validado com Intl e normalizado (america/recife → America/Recife). */
export const updateMeRequestSchema = baseUpdateMeRequestSchema
  .refine((v) => v.timezone === undefined || isValidTimezone(v.timezone), {
    message: 'Fuso horário IANA inválido (ex.: America/Sao_Paulo).', path: ['timezone'],
  })
  .transform((v): UpdateMeRequest => (v.timezone === undefined
    ? v
    : { ...v, timezone: new Intl.DateTimeFormat('en-US', { timeZone: v.timezone }).resolvedOptions().timeZone }));
export type { UpdateMeRequest };
