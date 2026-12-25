import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL é obrigatório'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3333),
  WEB_ORIGIN: z.string().default('http://localhost:3000'),
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  LOGIN_MAX_ATTEMPTS: z.coerce.number().int().min(1).default(5),
  LOGIN_WINDOW_MINUTES: z.coerce.number().int().min(1).default(15),
  BODY_LIMIT: z.string().default('10mb'),
  LOG_REQUESTS: z.enum(['true', 'false']).optional(),
  OPENROUTER_API_KEY: z.string().optional(),
  OPENROUTER_MODEL_COACH: z.string().optional(),
  OPENROUTER_MODEL_VISION: z.string().optional(),
});

/** Configuração tipada lida do ambiente (uma vez, no boot). */
export class AppConfig {
  readonly nodeEnv: 'development' | 'production' | 'test';
  readonly isProduction: boolean;
  readonly databaseUrl: string;
  readonly port: number;
  readonly webOrigins: string[];
  readonly sessionTtlMs: number;
  readonly loginMaxAttempts: number;
  readonly loginWindowMs: number;
  readonly bodyLimit: string;
  readonly logRequests: boolean;
  readonly openRouter: { apiKey: string | null; coachModel: string | null; visionModel: string | null };

  constructor(env: Record<string, string | undefined> = process.env) {
    const parsed = envSchema.safeParse(env);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      throw new Error(`Configuração inválida: ${issues}`);
    }
    const e = parsed.data;
    this.nodeEnv = e.NODE_ENV;
    this.isProduction = e.NODE_ENV === 'production';
    this.databaseUrl = e.DATABASE_URL;
    this.port = e.API_PORT;
    this.webOrigins = e.WEB_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean);
    this.sessionTtlMs = e.SESSION_TTL_DAYS * 24 * 60 * 60 * 1000;
    this.loginMaxAttempts = e.LOGIN_MAX_ATTEMPTS;
    this.loginWindowMs = e.LOGIN_WINDOW_MINUTES * 60 * 1000;
    this.bodyLimit = e.BODY_LIMIT;
    this.logRequests = e.LOG_REQUESTS ? e.LOG_REQUESTS === 'true' : e.NODE_ENV !== 'test';
    this.openRouter = {
      apiKey: e.OPENROUTER_API_KEY || null,
      coachModel: e.OPENROUTER_MODEL_COACH || null,
      visionModel: e.OPENROUTER_MODEL_VISION || null,
    };
  }
}
