import { BadRequestException, Injectable, type PipeTransform } from '@nestjs/common';
import type { z } from 'zod';

/** Converte issues do zod em detalhes seguros (sem ecoar o valor enviado). */
export function zodIssues(error: z.ZodError) {
  return error.issues.map((issue) => ({ path: issue.path.map(String).join('.'), code: issue.code, message: issue.message }));
}

/**
 * Valida body/query/param com um schema zod. Erro → 400 no formato `apiErrorSchema`.
 * Uso: `@Body(new ZodValidationPipe(registerRequestSchema)) body: RegisterRequest`.
 */
@Injectable()
export class ZodValidationPipe<S extends z.ZodType> implements PipeTransform<unknown, z.output<S>> {
  constructor(private readonly schema: S) {}

  transform(value: unknown): z.output<S> {
    const result = this.schema.safeParse(value ?? {});
    if (!result.success) {
      throw new BadRequestException({ message: 'Dados inválidos. Verifique os campos enviados.', details: zodIssues(result.error) });
    }
    return result.data;
  }
}

export const zodPipe = <S extends z.ZodType>(schema: S) => new ZodValidationPipe(schema);
