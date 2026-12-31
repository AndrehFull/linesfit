/**
 * Avaliação corporal pela UI: entrevista com fotos → resultado → Evolução → apagar. Usa a IA configurada na API.
 * Mesmas variáveis do smoke.mjs; E2E_BODY_PHOTO=<jpg> usa uma foto real; a figura desenhada só serve para ver o aviso de foto recusada.
 */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const WEB = process.env.E2E_WEB_URL ?? 'http://localhost:3000';
const API = process.env.E2E_API_URL ?? 'http://localhost:3333/v1';
const SHOTS = process.env.E2E_SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
const page = await ctx.newPage();
page.setDefaultTimeout(15_000);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const api = async (method, path, data) => { const r = await ctx.request.fetch(API + path, { method, data, headers: { origin: WEB } }); assert.ok(r.ok(), `${method} ${path} → ${r.status()} ${await r.text()}`); return r.status() === 204 ? null : r.json(); };
const shot = (n, fullPage = true) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${n}.png`, fullPage }) : undefined);
const next = () => page.getByRole('button', { name: /continuar|gerar/i }).last().click();

/** manequim: 720×1280, altura de 1000 px */
async function figure(side) {
  const p = await ctx.newPage();
  await p.setViewportSize({ width: 720, height: 1280 });
  const skin = 'fill="#c98f6b"';
  const front = `<ellipse cx="360" cy="205" rx="48" ry="65" ${skin}/><rect x="328" y="255" width="64" height="60" ${skin}/>
    <path ${skin} d="M328 300 Q250 312 232 345 L205 600 L190 720 L222 726 L250 600 L268 430 Q276 520 282 590 Q272 650 268 690 L282 900 L292 1130 L280 1150 L345 1150 L345 900 L360 730 L375 900 L375 1150 L440 1150 L428 1130 L438 900 L452 690 Q448 650 438 590 Q444 520 452 430 L470 600 L498 726 L530 720 L515 600 L488 345 Q470 312 392 300 Z"/>
    <path fill="#223" d="M274 640 L446 640 L450 780 L370 790 L360 740 L350 790 L270 780 Z"/><circle cx="318" cy="430" r="5" fill="#7c4a35"/><circle cx="402" cy="430" r="5" fill="#7c4a35"/><circle cx="360" cy="590" r="4" fill="#7c4a35"/>`;
  const profile = `<ellipse cx="365" cy="205" rx="55" ry="65" ${skin}/><path ${skin} d="M335 260 L395 260 L402 310 Q440 400 432 480 Q440 560 432 620 L425 900 L415 1120 L450 1150 L340 1150 L345 900 L318 700 Q305 640 330 580 Q315 440 325 330 Z"/><path fill="#223" d="M316 640 L434 640 L430 790 L330 790 Z"/>`;
  await p.setContent(`<body style="margin:0;background:#d9d6cf"><svg width="720" height="1280"><rect y="1140" width="720" height="140" fill="#a89f90"/>${side ? profile : front}</svg>`);
  const buffer = await p.screenshot({ type: 'jpeg', quality: 90 });
  await p.close();
  return buffer;
}
const photo = async (side) => ({ name: 'foto.jpg', mimeType: 'image/jpeg', buffer: process.env.E2E_BODY_PHOTO && !side ? readFileSync(process.env.E2E_BODY_PHOTO) : await figure(side) });
async function add(view, file) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: `Adicionar foto: ${view}` }).click();
  await (await chooser).setFiles(file);
}

let registered = false;
try {
  await page.goto(WEB + '/criar-conta');
  await page.getByLabel('Nome').fill('Teste Foto');
  await page.getByLabel('E-mail').fill(`e2e-${Date.now()}@linesfit.test`);
  await page.getByLabel('Senha').fill(`e2e-${crypto.randomUUID()}`);
  await page.locator('input[type=checkbox]').first().check();
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await page.waitForURL(/onboarding/); registered = true;
  await api('PUT', '/profile', { goal: 'hypertrophy', experience: 'intermediate', daysPerWeek: 4, sessionMinutes: 60, equipment: 'full_gym', sex: 'male', birthYear: 1994, heightCm: 178, weightKg: 80, activityLevel: 'moderate', hasMedicalClearance: true, measurements: { waistCm: 86, neckCm: 38 } });
  await page.reload();
  await page.getByText(/^1\/11/).waitFor(); await page.waitForTimeout(800);
  for (let i = 0; i < 9; i++) await next();
  await page.getByText('Avaliação por fotos (opcional)').waitFor();
  await shot('1-vazio');
  await add('Frente', await photo(false));
  await page.getByText('Cubra o rosto.').waitFor(); await page.waitForTimeout(300);
  const box = await page.locator('.face-cover').boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.165);
  await shot('2-tarja');
  await page.getByRole('button', { name: 'O rosto está coberto' }).click();
  if (!process.env.E2E_BODY_PHOTO) {
    await add('Lado', await photo(true));
    await page.getByRole('button', { name: 'O rosto está coberto' }).click();
  }
  const go = page.getByRole('button', { name: 'Continuar' });
  assert.ok(await go.isDisabled(), 'sem autorização não pode seguir');
  for (const c of await page.locator('.scan-check input').all()) { assert.equal(await c.isChecked(), false); await c.check(); }
  await shot('3-pronto');
  await go.click(); await next();
  const started = Date.now();
  await page.getByRole('button', { name: 'Ver meu plano' }).waitFor({ timeout: 130_000 });
  console.log(`análise em ${Math.round((Date.now() - started) / 1000)} s`);
  await shot('4-resultado');
  const [scan] = await api('GET', '/body/scans');
  console.log(JSON.stringify(scan ?? (await page.locator('.field__error').allTextContents()), null, 1));
  console.log('propostas:', (await api('GET', '/coach/proposals')).map((p) => p.title));
  await page.getByRole('button', { name: 'Ver meu plano' }).click();
  await page.waitForURL(WEB + '/');
  if (scan) {
    await page.goto(WEB + '/evolucao');
    const img = page.locator('.scan-compare img').first();
    await img.scrollIntoViewIfNeeded(); await page.waitForTimeout(3500);
    assert.ok(await img.evaluate((i) => i.naturalWidth > 0), 'foto não abriu');
    await shot('5-evolucao');
    await page.locator('.tl-day').first().click();
    const big = page.locator('.tl-photo');
    await big.waitFor(); await page.waitForTimeout(800);
    assert.ok(await big.evaluate((i) => i.naturalWidth > 0), 'foto do dia não abriu');
    await shot('6-dia', false);
    await page.getByRole('button', { name: 'Ver o boneco deste dia' }).click();
    await page.getByRole('button', { name: 'Voltar para hoje' }).click();
    await page.locator('.tl-day').first().click();
    await page.getByRole('button', { name: 'Apagar avaliação e fotos' }).click();
    await page.getByRole('button', { name: 'Apagar de vez' }).click();
    await page.getByText('Registre seu ponto de partida').waitFor();
    assert.equal((await api('GET', '/body/scans')).length, 0);
    console.log('ok  foto abre na Evolução e é apagada');
  }
  assert.deepEqual(errors, []);
} catch (e) { await shot('erro'); throw e; } finally {
  if (registered) await api('DELETE', '/account');
  await browser.close();
}
