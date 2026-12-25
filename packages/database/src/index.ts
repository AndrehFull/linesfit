import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema.js';

export interface CreateDatabaseOptions {
  /** tamanho máximo do pool (padrão 10) */
  max?: number;
}

export function createDatabase(databaseUrl = process.env.DATABASE_URL, options: CreateDatabaseOptions = {}) {
  if (!databaseUrl) throw new Error('DATABASE_URL is required');
  const client = postgres(databaseUrl, { prepare: false, max: options.max ?? 10, onnotice: () => undefined });
  return { db: drizzle(client, { schema }), client };
}

export type Database = ReturnType<typeof createDatabase>['db'];
export type DatabaseClient = ReturnType<typeof createDatabase>['client'];
/** Transação ou conexão: ambos expõem a mesma API de consulta. */
export type DbExecutor = Database | Parameters<Parameters<Database['transaction']>[0]>[0];

/** Operadores do drizzle reexportados para que consumidores usem a mesma instância/versão. */
export { and, asc, count, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, lte, ne, or, sql, sum } from 'drizzle-orm';
export type { InferInsertModel, InferSelectModel, SQL } from 'drizzle-orm';
export type { AnyPgColumn } from 'drizzle-orm/pg-core';

export * from './schema.js';
