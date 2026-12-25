import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://linesfit:linesfit_local@localhost:5434/linesfit_test';

export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    include: ['test/**/*.test.ts'],
    globalSetup: ['test/global-setup.ts'],
    // Banco compartilhado: arquivos em série para limpar entre suítes sem interferência.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: TEST_DATABASE_URL,
      WEB_ORIGIN: 'http://localhost:3000',
      LOGIN_MAX_ATTEMPTS: '5',
    },
  },
});
