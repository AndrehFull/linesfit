/**
 * Smoke e2e contra web + API reais (já rodando). Cria uma conta descartável, percorre o app pela UI e a exclui no fim.
 *   E2E_WEB_URL (padrão http://localhost:3000), E2E_API_URL (padrão http://localhost:3333/v1),
 *   CHROME_PATH (padrão /usr/bin/google-chrome), E2E_SHOTS=<pasta> para salvar screenshots.
 */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const WEB = process.env.E2E_WEB_URL ?? 'http://localhost:3000';
const API = process.env.E2E_API_URL ?? 'http://localhost:3333/v1';
const SHOTS = process.env.E2E_SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
const page = await ctx.newPage();
page.setDefaultTimeout(15_000);
const problems = [];
page.on('pageerror', (e) => problems.push(`pageerror ${page.url()}: ${e.message}`));
page.on('response', (r) => {
  // 401 em /auth/me é o esperado antes do login
  if (r.status() >= 400 && r.url().startsWith(API) && !r.url().endsWith('/auth/me')) problems.push(`HTTP ${r.status()} ${r.request().method()} ${r.url()}`);
});

const api = async (method, path, data) => {
  const res = await ctx.request.fetch(API + path, { method, data, headers: { origin: WEB } });
  assert.ok(res.ok(), `${method} ${path} → ${res.status()} ${await res.text()}`);
  return res.status() === 204 ? null : res.json();
};
const shot = (name, fullPage = false) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage }) : undefined);
const step = async (name, fn) => { await fn(); console.log(`ok  ${name}`); };
const next = () => page.getByRole('button', { name: /continuar|gerar/i }).last().click();

let registered = false;
try {
  await step('sem sessão redireciona para /entrar', async () => {
    await page.goto(WEB + '/');
    await page.waitForURL(/\/entrar/);
  });
  await step('cria conta', async () => {
    await page.goto(WEB + '/criar-conta');
    await page.getByLabel('Nome').fill('Teste E2E');
    await page.getByLabel('E-mail').fill(`e2e-${Date.now()}@linesfit.test`);
    await page.getByLabel('Senha').fill(`e2e-${crypto.randomUUID()}`);
    await page.locator('input[type=checkbox]').first().check();
    await page.getByRole('button', { name: 'Criar conta' }).click();
    await page.waitForURL(/onboarding/);
    registered = true;
  });
  await step('onboarding completo gera o plano', async () => {
    await page.getByText('Ganhar massa muscular').click(); await next();
    await page.getByText(/Intermedi/).first().click(); await next();
    await page.getByText('4 dias').click(); await page.getByText('60 min').click(); await next();
    await page.getByText(/Academia/i).first().click(); await next();
    await next();
    await page.getByText(/^Sim/).first().click(); await next();
    await page.getByText('Masculino').click();
    await page.getByLabel('Ano de nascimento').fill('1994');
    await page.getByLabel('Altura').fill('178');
    await page.getByLabel('Peso').fill('80');
    await page.getByText(/Moderad/).first().click(); await next();
    await next(); await next(); await next(); await next();
    await page.waitForURL((u) => !u.pathname.startsWith('/onboarding'), { timeout: 25_000 });
    assert.equal((await api('GET', '/plans/training/active')).content.days.length, 4);
  });
  await step('inicia treino e registra uma série pela UI', async () => {
    await page.getByRole('button', { name: /Começar|Iniciar/i }).first().click();
    await page.waitForURL(/\/treino\//);
    await page.locator('.stepper__input').first().fill('60');
    await page.getByRole('button', { name: /Concluir série/ }).click();
    await page.getByText('Descanso', { exact: true }).first().waitFor();
    const id = page.url().split('/').pop();
    const workout = await api('GET', `/workouts/${id}`);
    assert.equal(workout.sets.length, 1);
    assert.equal(workout.sets[0].loadKg, 60);
    await shot('treino');
    await api('POST', `/workouts/${id}/complete`, { perceivedEffort: 8, notes: '' });
  });
  await step('cardápio: aceita a sugestão e registra por texto em medida caseira', async () => {
    await page.goto(WEB + '/dieta');
    await page.getByRole('button', { name: 'Comi isso' }).first().waitFor();
    await page.waitForTimeout(1200);
    await shot('cardapio', true);
    await page.getByRole('button', { name: 'Comi isso' }).first().click();
    await page.getByText(/registrado ·/).first().waitFor();
    await page.getByRole('button', { name: 'O que você comeu?' }).click();
    await page.getByRole('textbox', { name: 'O que você comeu?' }).fill('2 ovos, 3 colheres de arroz');
    await page.getByRole('button', { name: 'Calcular' }).click();
    await page.getByText('3 colheres de sopa', { exact: true }).waitFor();
    await page.waitForTimeout(400);
    await shot('registro');
    await page.getByRole('button', { name: /^Salvar/ }).click();
    await page.getByText('Refeição salva').waitFor();
    const menu = await api('GET', '/nutrition/menu');
    assert.equal(menu.slots[0].status, 'done');
    assert.equal(menu.frequent.length, 2);
  });
  await step('coach comenta o treino em segundo plano', async () => {
    let found = false;
    for (let i = 0; i < 150 && !found; i++) {
      found = (await api('GET', '/coach/messages')).some((m) => m.trigger === 'post_workout');
      if (!found) await page.waitForTimeout(500);
    }
    assert.ok(found, 'sem mensagem post_workout');
  });
  await step('chat do coach responde pela UI', async () => {
    await page.goto(WEB + '/coach');
    const before = (await api('GET', '/coach/messages')).length;
    await page.getByPlaceholder(/Escreva para o coach/).fill('Dormi mal essa noite');
    await page.keyboard.press('Enter');
    await page.getByText('Dormi mal essa noite').first().waitFor();
    for (let i = 0; i < 90 && (await api('GET', '/coach/messages')).length < before + 2; i++) await page.waitForTimeout(500);
    assert.ok((await api('GET', '/coach/messages')).length >= before + 2, 'coach não respondeu');
    await shot('coach');
  });
  await step('todas as telas abrem', async () => {
    for (const [name, path] of [['hoje', '/'], ['evolucao', '/evolucao'], ['dieta', '/dieta'], ['plano', '/plano'], ['perfil', '/perfil']]) {
      await page.goto(WEB + path);
      await page.locator('h1').first().waitFor();
      await page.waitForTimeout(800);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(overflow <= 1, `${path} rola na horizontal (${overflow}px)`);
      await shot(name, name === 'hoje');
    }
  });
  assert.deepEqual([...new Set(problems)], [], 'erros no navegador ou na API');
  console.log('\nE2E passou.');
} catch (e) {
  console.error(`\nE2E FALHOU em ${page.url()}\n`, e, problems);
  await shot('falha');
  process.exitCode = 1;
} finally {
  if (registered) await api('DELETE', '/account').catch((e) => console.error('falha ao limpar conta de teste', e.message));
  await browser.close();
}
