import { migrateDatabase } from '@linesfit/database/migrate';

/** Aplica as migrações no banco de teste antes de qualquer suíte. */
export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? 'postgresql://linesfit:linesfit_local@localhost:5434/linesfit_test';
  if (!/test/.test(url)) throw new Error(`Recusando rodar testes fora de um banco de teste: ${url}`);
  await migrateDatabase(url);
}
