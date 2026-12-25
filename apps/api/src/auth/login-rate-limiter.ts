import { Injectable } from '@nestjs/common';
import { AppConfig } from '../config/app-config.js';

interface Bucket { failures: number; resetAt: number }

/** Falhas por IP (qualquer e-mail) toleradas = LOGIN_MAX_ATTEMPTS × este fator. */
export const IP_FAILURE_FACTOR = 4;

/**
 * Rate limit simples em memória para login. Conta só falhas, em duas chaves:
 * - IP + e-mail (LOGIN_MAX_ATTEMPTS): protege uma conta; sucesso zera;
 * - só IP (LOGIN_MAX_ATTEMPTS × IP_FAILURE_FACTOR): barra "password spraying" (muitos e-mails do mesmo IP);
 *   sucesso NÃO zera (senão o atacante intercalaria logins na própria conta).
 * Suficiente para instância única (V1). Com múltiplas réplicas, mover para Postgres/Redis.
 */
@Injectable()
export class LoginRateLimiter {
  private readonly buckets = new Map<string, Bucket>();

  constructor(private readonly config: AppConfig) {}

  private keys(ip: string, email: string): Array<{ key: string; max: number }> {
    return [
      { key: `${ip}|${email}`, max: this.config.loginMaxAttempts },
      { key: `ip|${ip}`, max: this.config.loginMaxAttempts * IP_FAILURE_FACTOR },
    ];
  }

  /** Retorna segundos até liberar, ou 0 se pode tentar. */
  retryAfterSeconds(ip: string, email: string, now = Date.now()): number {
    let wait = 0;
    for (const { key, max } of this.keys(ip, email)) {
      const bucket = this.buckets.get(key);
      if (!bucket) continue;
      if (bucket.resetAt <= now) {
        this.buckets.delete(key);
        continue;
      }
      if (bucket.failures >= max) wait = Math.max(wait, Math.ceil((bucket.resetAt - now) / 1000));
    }
    return wait;
  }

  registerFailure(ip: string, email: string, now = Date.now()): void {
    for (const { key } of this.keys(ip, email)) {
      const bucket = this.buckets.get(key);
      if (!bucket || bucket.resetAt <= now) {
        this.buckets.set(key, { failures: 1, resetAt: now + this.config.loginWindowMs });
      } else {
        bucket.failures += 1;
      }
    }
    if (this.buckets.size > 10_000) this.sweep(now);
  }

  reset(ip: string, email: string): void {
    this.buckets.delete(`${ip}|${email}`);
  }

  private sweep(now: number) {
    for (const [k, b] of this.buckets) if (b.resetAt <= now) this.buckets.delete(k);
  }
}
