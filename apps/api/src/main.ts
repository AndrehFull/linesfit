import 'reflect-metadata';
import { config as loadEnv } from 'dotenv';
import { fileURLToPath } from 'node:url';

loadEnv({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });

if (process.env.MIGRATE_ON_START === 'true') {
  const { migrateDatabase } = await import('@linesfit/database/migrate');
  await migrateDatabase(process.env.DATABASE_URL!);
}

const { createApp } = await import('./app.factory.js');
const { AppConfig } = await import('./config/app-config.js');

const app = await createApp();
const config = app.get(AppConfig);
await app.listen(config.port, '0.0.0.0');
console.log(`[linesfit-api] ouvindo em http://localhost:${config.port}/v1 (${config.nodeEnv})`);
