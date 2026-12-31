import { Injectable, Logger } from '@nestjs/common';
import type { AiStatus } from '@linesfit/contracts';
import { KIE_USD_PER_CREDIT } from '@linesfit/engine';
import { safeErrorMessage } from '../common/safe-error.js';
import { AppConfig } from '../config/app-config.js';

const CREDIT_URL = 'https://api.kie.ai/api/v1/chat/credit';
const CACHE_MS = 60_000;
/** abaixo disso avisa que está acabando: ~40 mensagens ao coach */
export const LOW_CREDITS = 100;

/** Saldo da chave de IA. Só o kie.ai informa; consultar não gasta crédito. */
@Injectable()
export class AiStatusService {
  private readonly logger = new Logger('AiStatus');
  private cache: { at: number; credits: number | null } | null = null;
  constructor(private readonly config: AppConfig) {}

  async status(showBalance: boolean, refresh = false): Promise<AiStatus> {
    const { provider, apiKey } = this.config.ai;
    if (!apiKey) return { provider: null, state: 'off', credits: null, usd: null };
    if (provider !== 'kie') return { provider, state: 'unknown', credits: null, usd: null };
    const credits = await this.credits(apiKey, refresh);
    const state = credits === null ? 'unknown' : credits <= 0 ? 'empty' : credits < LOW_CREDITS ? 'low' : 'ok';
    const shown = showBalance ? credits : null;
    return { provider, state, credits: shown, usd: shown === null ? null : Math.round(shown * KIE_USD_PER_CREDIT * 100) / 100 };
  }

  private async credits(apiKey: string, refresh: boolean): Promise<number | null> {
    const age = this.cache ? Date.now() - this.cache.at : Infinity;
    if (this.cache && age < (refresh ? 3000 : CACHE_MS)) return this.cache.credits;
    let credits: number | null = null;
    try {
      const res = await fetch(CREDIT_URL, { headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(8000) });
      const body = await res.json() as { code?: number; data?: unknown };
      if (res.ok && body.code === 200 && typeof body.data === 'number') credits = body.data;
      else this.logger.warn(`saldo indisponível (HTTP ${res.status})`);
    } catch (error) {
      this.logger.warn(`saldo indisponível: ${safeErrorMessage(error)}`);
    }
    this.cache = { at: Date.now(), credits };
    return credits;
  }
}
