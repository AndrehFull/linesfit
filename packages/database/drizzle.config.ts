import 'dotenv/config';
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql', schema: './src/schema.ts', out: './drizzle',
  dbCredentials: { url: process.env.DATABASE_URL ?? 'postgresql://linesfit:linesfit_local@localhost:5434/linesfit' },
  strict: true, verbose: true,
});
