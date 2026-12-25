import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

const logger = new Logger('HTTP');
const SAFE_ID = /^[\w-]{8,64}$/;

/**
 * Atribui `request_id` (aceita X-Request-Id do proxy se bem formado), devolve no header
 * e registra método, caminho (sem query), status e duração. Nunca registra corpo/cookies.
 */
export function requestContext(options: { log: boolean }) {
  return (req: Request, res: Response, next: NextFunction) => {
    const incoming = req.header('x-request-id');
    req.requestId = incoming && SAFE_ID.test(incoming) ? incoming : randomUUID();
    res.setHeader('X-Request-Id', req.requestId);
    if (options.log) {
      const start = process.hrtime.bigint();
      res.on('finish', () => {
        const ms = Number(process.hrtime.bigint() - start) / 1e6;
        logger.log(`[${req.requestId}] ${req.method} ${req.path} ${res.statusCode} ${ms.toFixed(1)}ms`);
      });
    }
    next();
  };
}
