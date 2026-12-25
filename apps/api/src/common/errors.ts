import { HttpException, HttpStatus, NotFoundException } from '@nestjs/common';

/** Endpoint previsto no contrato, implementado na onda 2 (integração com o engine). */
export class NotImplementedYet extends HttpException {
  constructor(feature: string) {
    super({ message: `${feature} ainda não está disponível nesta versão.` }, HttpStatus.NOT_IMPLEMENTED);
  }
}

export const notFound = (what = 'Recurso') => new NotFoundException(`${what} não encontrado.`);

/** Código de violação de unicidade do Postgres. */
export function isUniqueViolation(error: unknown): boolean {
  const e = error as { code?: string; cause?: { code?: string } } | null;
  return e?.code === '23505' || e?.cause?.code === '23505';
}
