# API — notas do time (onda 1)

## Como rodar

| Ação | Comando (na raiz) |
|---|---|
| Dev (watch) | `npm run dev:api` |
| Produção/local sem watch | `npm run start -w @linesfit/api` |
| Testes | `npm test -w @linesfit/api` (ou `npm run test:api`) |
| Typecheck | `npm run typecheck -w @linesfit/api` / `-w @linesfit/database` |
| Gerar migração | `npm run db:generate` |
| Migrar banco dev | `npm run db:migrate` |
| Migrar banco de teste | `npm run db:migrate:test` (usa `TEST_DATABASE_URL` ou `linesfit_test`) |

Os testes também migram o banco de teste sozinhos (`test/global-setup.ts`) e fazem `TRUNCATE tenants CASCADE` no início de cada arquivo.
Eles se recusam a rodar se a URL não contiver "test".

## Runtime (por que não há `dist/`)

Os pacotes do workspace exportam TypeScript fonte (ESM). O Nest precisa de `emitDecoratorMetadata`, que
esbuild/tsx/type-stripping do Node não emitem. Solução: `apps/api` é ESM (`"type": "module"`) e roda com
hooks de módulo próprios (`scripts/register.mjs` + `scripts/swc-hooks.mjs`) que transpilam `.ts` com `@swc/core`
(decorators legados + metadata) no carregamento, inclusive `@linesfit/contracts`/`database`/`engine`.

- `dev`: `node --watch` com `--watch-path` em `src/` e `packages/*/src`.
- `start`: mesmo loader, sem watch. `build` = typecheck (não há artefato).
- Testes: vitest + `unplugin-swc` (mesmas opções de decorator).
- `@swc/core` está em devDependencies; para uma imagem de produção com `npm ci --omit=dev`, mova-o para
  dependencies (não movi para não dessincronizar o lockfile sem `npm install`).

## Variáveis de ambiente (opcionais, além do `.env` raiz)

`SESSION_TTL_DAYS` (30), `LOGIN_MAX_ATTEMPTS` (5), `LOGIN_WINDOW_MINUTES` (15), `BODY_LIMIT` (10mb),
`LOG_REQUESTS` (true fora de test), `TRUST_PROXY` (ex.: `1` ou `true` atrás de proxy reverso, para `req.ip` do rate limit),
`OPENROUTER_API_KEY`, `OPENROUTER_MODEL_COACH`, `OPENROUTER_MODEL_VISION` (onda 2). `WEB_ORIGIN` aceita lista separada por vírgula.

## Lacunas nos contratos (decisões tomadas sem editar `packages/contracts`)

1. **Recursos anuláveis** — `GET /plans/training/active`, `GET /checkins/today` e `GET /nutrition/targets` não têm schema de resposta
   explícito. Respondem **200 com JSON `null`** quando não existe (não 404). Com dado: `trainingPlanSchema` / `checkInSchema` / `nutritionTargetsSchema`.
2. **`POST /consents`** — sem schema de resposta. Devolve 201 `{ purpose, decision, documentVersion, decidedAt }`.
3. **`POST /workouts`** — devolve `workoutSchema`. 201 ao criar; **200 devolvendo o treino em andamento** se já houver um do mesmo dia/plano;
   409 se houver treino em andamento de outro dia ou se não houver plano ativo; 400 se `dayKey` não existe no plano.
   Banco garante no máximo 1 treino `in_progress` por usuário.
4. **`POST /workouts/:id/sets`** e **`DELETE /workouts/:id/sets/:setId`** — sem schema de resposta; ambos devolvem **200 com o `Workout` completo** atualizado.
   Séries podem ser editadas também em treino já concluído (correção). Exercício fora do plano entra com `position` após os planejados e
   `exerciseName` = nome do catálogo (onda 2) ou o próprio `exerciseId` (onda 1).
5. **`POST /workouts/:id/complete`** — 200 com `Workout`; 409 se já concluído.
6. **`GET /workouts`** — querystring não especificada: `?limit=1..200 (50)&status=in_progress|completed`. Mais recentes primeiro.
7. **`GET /progress`** — `?limit=1..1000 (365)`, mais recentes primeiro. `POST` vazio (sem peso, medidas nem notas) → 400.
8. **`GET /coach/messages`** — `before` aceita ISO datetime **ou** id de mensagem. Retorna a página das mais recentes antes do cursor,
   **em ordem cronológica** (antigas → recentes). `limit` 1..100 (50).
9. **`POST /coach/messages/read`** — sem schema: corpo opcional `{ ids?: uuid[] }` (sem ids = todas as não lidas); resposta `{ updated: number }`.
10. **`POST /coach/proposals/:id/reject`** — 200 `decideProposalResponseSchema` com `plan: null, targets: null`; 409 se já decidida.
11. **`DELETE /meals/:id`, `DELETE /coach/notes/:id`, `DELETE /account`, `POST /auth/logout`** — 204 sem corpo.
12. **`POST /meals`** — totais sempre recalculados no servidor a partir dos itens (arredondados a 1 casa). `eatenAt` no futuro (> 5 min) → 400.
13. **`meSchema.timezone`** — não há endpoint para alterar o fuso (fica `America/Sao_Paulo`). Sugestão p/ arquiteto: `PATCH /v1/auth/me { timezone, displayName }`.
14. **Reautenticação para ações sensíveis** (doc 06) — export/delete não pedem senha; o contrato não prevê corpo. Sugestão: `DELETE /account { password }`.
15. **E-mail** — normalizado para minúsculas e único globalmente (login não conhece o tenant).
16. Erros: sempre `apiErrorSchema`. Validação zod → 400 com `details: [{ path, code, message }]` (nunca ecoa valores enviados).
    IDs de rota que não são UUID → 400 "Identificador inválido.". Recurso de outro usuário → 404.

## Onda 2 — onde plugar

- `src/engine/engine.gateway.ts` — **ponto único** para o `@linesfit/engine`: hoje devolve catálogo vazio e sem sugestões
  (`available = false`). Basta delegar para o engine e ligar `available`.
- `src/engine/engine-types.ts` — reexporta tipos de `packages/engine/src/types.ts` por caminho relativo (o pacote ainda não
  tem `index.ts`). Trocar por `import type ... from '@linesfit/engine'`.
- `src/history/history.service.ts` — `HistoryService.load(user, window?)` → `HistoryInput | null` (null = sem entrevista).
- `src/domain/mappers.ts` — DB → contrato (validam com zod). `src/domain/queries.ts` — leituras escopadas por tenant+user.
- `src/coach/coach-tools.factory.ts` — `CoachToolsFactory.create(user)` implementa `CoachToolHandlers` (falta só `getMetrics`, que depende do engine;
  `getExerciseHistory` usa Epley local — trocar por `engine.estimateOneRepMax`).
- `src/coach/coach-events.service.ts` — `onWorkoutCompleted / onCheckIn / onMealLogged` já são chamados pelos services; hoje no-op.
- `src/plans/plans.service.ts` — `activateTrainingPlan(user, draft, inputSnapshot, aiRunId)` já versiona/arquiva (usar em generate e accept).
- Endpoints que respondem **501** hoje: `POST /plans/training/generate`, `GET /today`, `GET /insights/status`, `GET /insights/body`,
  `GET /foods`, `POST /meals/analyze`, `POST /coach/messages`, `POST /coach/proposals/:id/accept`, `POST /coach/weekly-review`.
- `GET /exercises` → `[]`; `GET /nutrition/targets` → metas salvas em `generated_plans (type='nutrition', status='active')`, hoje `null`.
- Cron (`@nestjs/schedule`, já instalado): `ScheduleModule.forRoot()` no AppModule; briefing 07:00 no fuso do usuário, revisão semanal
  domingo 20:00, varredura de alertas com dedupe em `coach_alerts (user_id, dedupe_key)`, e `SessionService.purgeExpired()`.
- Rate limit de login é em memória (instância única). Com réplicas, mover para Postgres/Redis.
