/**
 * Schemas locais da API ainda não promovidos para @linesfit/contracts (ver NOTES.md).
 */
import { z } from 'zod';
import { isValidTimezone } from '../common/time.js';

export const updateMeRequestSchema = z.object({
  displayName: z.string().trim().min(1).max(80).optional(),
  timezone: z.string().trim().min(1).max(64)
    .refine(isValidTimezone, { message: 'Fuso horário IANA inválido (ex.: America/Sao_Paulo).' })
    .transform((tz) => new Intl.DateTimeFormat('en-US', { timeZone: tz }).resolvedOptions().timeZone)
    .optional(),
}).refine((v) => v.displayName !== undefined || v.timezone !== undefined, { message: 'Informe displayName e/ou timezone.' });
export type UpdateMeRequest = z.infer<typeof updateMeRequestSchema>;
