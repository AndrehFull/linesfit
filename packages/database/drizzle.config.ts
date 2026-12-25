import { config } from 'dotenv';
import { defineConfig } from 'drizzle-kit';

// Variáveis já definidas no ambiente têm prioridade (ex.: DATABASE_URL do banco de teste).
config({ path: new URL('../../.env', import.meta.url).pathname, quiet: true });

export default defineConfig({
  dialect: 'postgresql', schema: './src/schema.ts', out: './drizzle',
  dbCredentials: { url: process.env.DATABASE_URL ?? 'postgresql://linesfit:linesfit_local@localhost:5434/linesfit' },
  strict: true, verbose: true,
});
