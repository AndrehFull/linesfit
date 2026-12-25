import type { Response } from 'express';

/**
 * O Nest responde corpo vazio quando o handler devolve null. Para recursos "anuláveis"
 * do contrato (ex.: plano ativo, check-in de hoje) respondemos 200 com JSON `null` explícito.
 */
export function sendNullable<T>(res: Response, value: T | null): void {
  res.status(200).json(value);
}
