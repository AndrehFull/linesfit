import { Injectable } from '@nestjs/common';
import { AppConfig } from '../config/app-config.js';

interface Bucket { failures: number; resetAt: number }

/**
 * Rate limit simples em memória para login, por IP + e-mail. Conta só falhas; sucesso zera.
 * Suficiente para instância única (V1). Com múltiplas réplicas, mover para Postgres/Redis.
 */
@Injectable()
export class LoginRateLimiter {
  private readonly buckets = new Map<string, Bucket>();

  constructor(private readonly config: AppConfig) {}

  private key(ip: string, email: string) {
    return `${ip}|${email}`;
  }

  /** Retorna segundos até liberar, ou 0 se pode tentar. */
  retryAfterSeconds(ip: string, email: string, now = Date.now()): number {
    const bucket = this.buckets.get(this.key(ip, email));
    if (!bucket) return 0;
    if (bucket.resetAt <= now) {
      this.buckets.delete(this.key(ip, email));
      return 0;
    }
    return bucket.failures >= this.config.loginMaxAttempts ? Math.ceil((bucket.resetAt - now) / 1000) : 0;
  }

  registerFailure(ip: string, email: string, now = Date.now()): void {
    const k = this.key(ip, email);
    const bucket = this.buckets.get(k);
    if (!bucket || bucket.resetAt <= now) {
      this.buckets.set(k, { failures: 1, resetAt: now + this.config.loginWindowMs });
    } else {
      bucket.failures += 1;
    }
    if (this.buckets.size > 10_000) this.sweep(now);
  }

  reset(ip: string, email: string): void {
    this.buckets.delete(this.key(ip, email));
  }

  private sweep(now: number) {
    for (const [k, b] of this.buckets) if (b.resetAt <= now) this.buckets.delete(k);
  }
}
