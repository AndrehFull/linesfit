import { fileURLToPath } from 'node:url';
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
  KIE_API_KEY: z.string().optional(),
  KIE_MODEL_COACH: z.string().optional(),
  KIE_MODEL_VISION: z.string().optional(),
  KIE_MODEL_BODY: z.string().optional(),
  KIE_BASE_URL: z.string().optional(),
  KIE_TIMEOUT_MS: z.coerce.number().int().min(1000).max(300_000).optional(),
  OPENROUTER_API_KEY: z.string().optional(),
  OPENROUTER_MODEL_COACH: z.string().optional(),
  OPENROUTER_MODEL_VISION: z.string().optional(),
  OPENROUTER_BASE_URL: z.string().optional(),
  OPENROUTER_TIMEOUT_MS: z.coerce.number().int().min(1000).max(300_000).optional(),
  SCHEDULER_ENABLED: z.enum(['true', 'false']).optional(),
  /** open: qualquer um; first: só a primeira conta; closed: ninguém. Padrão: first em produção. */
  REGISTRATION: z.enum(['open', 'first', 'closed']).optional(),
  APP_VERSION: z.string().default('dev'),
  BACKUP_DIR: z.string().optional(),
  UPDATE_DIR: z.string().optional(),
  PHOTO_DIR: z.string().optional(),
  /** R2 ou outro S3; precisa dos quatro. Vazio = fotos em PHOTO_DIR */
  S3_ENDPOINT: z.url().optional().or(z.literal('')),
  S3_BUCKET: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_REGION: z.string().default('auto'),
  UPDATE_REPOSITORY: z.string().regex(/^[\w.-]+\/[\w.-]+$/).default('AndrehFull/linesfit'),
  PROPOSAL_EXPIRY_DAYS: z.coerce.number().int().min(1).max(365).default(14),
});

export const DEFAULT_COACH_MODEL = { kie: 'claude-sonnet-5-6', openrouter: 'anthropic/claude-sonnet-5.6' } as const;

export interface AiConfig {
  provider: 'kie' | 'openrouter';
  apiKey: string | null;
  coachModel: string;
  visionModel: string; bodyModel: string;
  baseUrl: string | null;
  timeoutMs: number | null;
}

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
  readonly ai: AiConfig;
  readonly schedulerEnabled: boolean;
  readonly proposalExpiryDays: number;
  readonly registration: 'open' | 'first' | 'closed';
  readonly version: string;
  readonly backupDir: string | null;
  readonly updateDir: string | null;
  readonly updateRepository: string;
  readonly photoDir: string;
  readonly s3: { endpoint: string; bucket: string; accessKeyId: string; secretAccessKey: string; region: string } | null;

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
    // kie.ai é o padrão; o OpenRouter só entra quando é a única chave preenchida
    const provider = !e.KIE_API_KEY && e.OPENROUTER_API_KEY ? 'openrouter' : 'kie';
    const v = provider === 'kie'
      ? { key: e.KIE_API_KEY, coach: e.KIE_MODEL_COACH, vision: e.KIE_MODEL_VISION, url: e.KIE_BASE_URL, timeout: e.KIE_TIMEOUT_MS }
      : { key: e.OPENROUTER_API_KEY, coach: e.OPENROUTER_MODEL_COACH, vision: e.OPENROUTER_MODEL_VISION, url: e.OPENROUTER_BASE_URL, timeout: e.OPENROUTER_TIMEOUT_MS };
    const coachModel = v.coach || DEFAULT_COACH_MODEL[provider];
    this.ai = {
      provider,
      apiKey: v.key || null,
      coachModel,
      visionModel: v.vision || coachModel,
      // avaliação corporal: Sonnet, Opus e Fable recusam esse pedido
      bodyModel: provider === 'kie' ? e.KIE_MODEL_BODY || 'gpt-6-3-astra' : v.vision || coachModel,
      baseUrl: v.url || null,
      timeoutMs: v.timeout ?? null,
    };
    this.schedulerEnabled = e.SCHEDULER_ENABLED ? e.SCHEDULER_ENABLED === 'true' : e.NODE_ENV !== 'test';
    this.proposalExpiryDays = e.PROPOSAL_EXPIRY_DAYS;
    this.registration = e.REGISTRATION ?? (e.NODE_ENV === 'production' ? 'first' : 'open');
    this.version = e.APP_VERSION;
    this.backupDir = e.BACKUP_DIR || null;
    this.updateDir = e.UPDATE_DIR || null;
    this.updateRepository = e.UPDATE_REPOSITORY;
    this.photoDir = e.PHOTO_DIR || fileURLToPath(new URL('../../../../.data/photos', import.meta.url));
    const s3 = [e.S3_ENDPOINT, e.S3_BUCKET, e.S3_ACCESS_KEY_ID, e.S3_SECRET_ACCESS_KEY];
    if (s3.some(Boolean) && !s3.every(Boolean)) throw new Error('Configuração inválida: preencha S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID e S3_SECRET_ACCESS_KEY, ou nenhum.');
    this.s3 = e.S3_ENDPOINT ? { endpoint: e.S3_ENDPOINT.replace(/\/+$/, ''), bucket: e.S3_BUCKET!, accessKeyId: e.S3_ACCESS_KEY_ID!, secretAccessKey: e.S3_SECRET_ACCESS_KEY!, region: e.S3_REGION } : null;
  }
}
