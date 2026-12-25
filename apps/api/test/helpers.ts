import 'reflect-metadata';
import type { InterviewInput, Me, TrainingPlanContent } from '@linesfit/contracts';
import { createDatabase, generatedPlans, sql, users, eq } from '@linesfit/database';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createApp } from '../src/app.factory.js';

export type Agent = ReturnType<typeof request.agent>;

if (!/test/.test(process.env.DATABASE_URL ?? '')) {
  throw new Error('DATABASE_URL de teste não configurada (veja vitest.config.ts).');
}

export const testDb = createDatabase(process.env.DATABASE_URL, { max: 2 });

/** Limpa todos os dados de domínio (tudo pendura em tenants com ON DELETE CASCADE). */
export async function resetDatabase(): Promise<void> {
  await testDb.db.execute(sql`TRUNCATE TABLE tenants CASCADE`);
}

export async function startApp(): Promise<NestExpressApplication> {
  return createApp({ logger: false });
}

let counter = 0;
export function uniqueEmail(prefix = 'user'): string {
  counter += 1;
  return `${prefix}.${Date.now()}.${counter}@example.com`;
}

export const PASSWORD = 'senha-forte-123';

export async function registerUser(app: NestExpressApplication, name = 'Ana'): Promise<{ agent: Agent; me: Me; email: string }> {
  const agent = request.agent(app.getHttpServer());
  const email = uniqueEmail(name.toLowerCase());
  const res = await agent.post('/v1/auth/register').send({ email, password: PASSWORD, displayName: name, acceptedTerms: true });
  if (res.status !== 201) throw new Error(`register falhou: ${res.status} ${JSON.stringify(res.body)}`);
  return { agent, me: res.body as Me, email };
}

export const sampleInterview: InterviewInput = {
  goal: 'hypertrophy',
  experience: 'intermediate',
  daysPerWeek: 3,
  sessionMinutes: 60,
  equipment: 'full_gym',
  sex: 'female',
  birthYear: 1992,
  heightCm: 168,
  weightKg: 64,
  activityLevel: 'moderate',
};

export const samplePlanContent: TrainingPlanContent = {
  name: 'Hipertrofia ABC',
  split: 'ABC',
  weeks: 6,
  deload: false,
  days: [
    {
      key: 'A', name: 'Peito e tríceps', focus: ['chest', 'triceps'],
      exercises: [
        { exerciseId: 'bench_press', name: 'Supino reto', sets: 3, repMin: 8, repMax: 12, restSeconds: 120 },
        { exerciseId: 'triceps_pushdown', name: 'Tríceps na polia', sets: 3, repMin: 10, repMax: 15, restSeconds: 60 },
      ],
    },
    {
      key: 'B', name: 'Costas e bíceps', focus: ['back', 'biceps'],
      exercises: [{ exerciseId: 'lat_pulldown', name: 'Puxada frontal', sets: 3, repMin: 8, repMax: 12, restSeconds: 90 }],
    },
  ],
};

export async function userRow(userId: string) {
  const [row] = await testDb.db.select().from(users).where(eq(users.id, userId));
  if (!row) throw new Error('usuário não encontrado');
  return row;
}

/** Insere plano de treino ativo direto no banco (geração fica para a onda 2). */
export async function insertActivePlan(userId: string, content: TrainingPlanContent = samplePlanContent) {
  const user = await userRow(userId);
  const [plan] = await testDb.db.insert(generatedPlans).values({
    tenantId: user.tenantId, userId: user.id, type: 'training', status: 'active', version: 1,
    inputSnapshot: {}, content, rationale: 'Plano de teste',
  }).returning();
  return plan!;
}

/** Registra beforeAll/afterAll padrão: banco limpo + app novo por arquivo. */
export function useTestApp(hooks: { beforeAll: (fn: () => Promise<void>) => void; afterAll: (fn: () => Promise<void>) => void }) {
  const ctx = {} as { app: NestExpressApplication };
  hooks.beforeAll(async () => {
    await resetDatabase();
    ctx.app = await startApp();
  });
  hooks.afterAll(async () => {
    await ctx.app?.close();
    await testDb.client.end({ timeout: 5 });
  });
  return ctx;
}
