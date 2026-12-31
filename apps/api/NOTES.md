# API — notas do time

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

Os testes migram o banco de teste sozinhos (`test/global-setup.ts`), fazem `TRUNCATE tenants CASCADE` no início de cada
arquivo e se recusam a rodar se a URL não contiver "test". Scheduler desligado em testes.

## Runtime (por que não há `dist/`)

Os pacotes do workspace exportam TypeScript fonte (ESM). O Nest precisa de `emitDecoratorMetadata`, que
esbuild/tsx/type-stripping do Node não emitem. `apps/api` é ESM e roda com hooks de módulo próprios
(`scripts/register.mjs` + `scripts/swc-hooks.mjs`) que transpilam `.ts` com `@swc/core` no carregamento,
inclusive `@linesfit/contracts`/`database`/`engine`. `dev` = `node --watch`; `start` = mesmo loader; `build` = typecheck.
`@swc/core` está em `dependencies` (necessário para `start` com `npm ci --omit=dev`). Testes: vitest + `unplugin-swc`.

## Variáveis de ambiente (opcionais, além do `.env` raiz)

| Var | Padrão | Uso |
|---|---|---|
| `KIE_API_KEY` | — | sem ela (e sem OpenRouter), coach e foto rodam **offline** |
| `KIE_MODEL_COACH` | `claude-sonnet-5-6` | modelo do coach |
| `KIE_MODEL_VISION` | = modelo do coach | análise de refeição por foto |
| `KIE_MODEL_BODY` | `gpt-6-3-astra` | avaliação corporal por foto |
| `KIE_BASE_URL`, `KIE_TIMEOUT_MS` | engine | override do gateway |
| `OPENROUTER_API_KEY` | — | alternativa, usada só com `KIE_API_KEY` vazia |
| `OPENROUTER_MODEL_COACH` | `anthropic/claude-sonnet-5.6` | modelo do coach (precisa tool calling) |
| `OPENROUTER_MODEL_VISION` | = modelo do coach | análise de refeição por foto |
| `OPENROUTER_BASE_URL`, `OPENROUTER_TIMEOUT_MS` | engine | override do gateway |
| `SCHEDULER_ENABLED` | `true` (`false` em test) | liga o job horário |
| `PROPOSAL_EXPIRY_DAYS` | 14 | propostas pendentes viram `expired` |
| `SESSION_TTL_DAYS` / `LOGIN_MAX_ATTEMPTS` / `LOGIN_WINDOW_MINUTES` | 30 / 5 / 15 | auth |
| `BODY_LIMIT` | 10mb | JSON só em `POST /v1/meals/analyze` (foto base64); demais rotas: 256 KB (413) |
| `LOG_REQUESTS` | true fora de test | log de acesso com request_id |
| `TRUST_PROXY` | — | `1`/`true` atrás de proxy (IP do rate limit) |

`WEB_ORIGIN` aceita lista separada por vírgula.

## Contratos

`updateMe`, `listConsents`, `consentSchema`/`consentStateSchema`, `markRead*` já estão em `packages/contracts`; a API importa de lá
(`src/auth/schemas.ts` só acrescenta a validação/normalização do fuso IANA) e valida as respostas com eles.
`exportSchema` ganhou `consents` (histórico completo) e `profileVersions` (todas as versões da entrevista).
Querystrings ainda fora do contrato: `GET /workouts?limit&status`, `GET /progress?limit`, `GET /foods?q&limit`, `GET /coach/messages?limit&before`.

## Comportamento dos endpoints (decisões onde o contrato é omisso)

- **Recursos anuláveis** — `GET /plans/training/active`, `GET /checkins/today`, `GET /nutrition/targets`: 200 com JSON `null` quando não existe.
- **`POST /plans/training/generate`** — 201 `TrainingPlan` (nova versão ativa; a anterior é arquivada) + salva metas de nutrição
  (`generated_plans type='nutrition'`). 409 sem entrevista. Corpo ignorado.
- **`GET /nutrition/targets`** — recalcula com `computeNutritionTargets(interview, { progress, meals })` e salva nova versão quando:
  não há metas; o adaptativo ficou disponível (salvo era `formula`) ou tem ≥ 7 dias; ou a fórmula mudou (ex.: peso da entrevista).
  Metas definidas por proposta aceita (`source: 'coach'`) não são sobrescritas por 14 dias. `nutrition/day` e `today` usam as metas salvas (sem recalcular).
- **`POST /workouts`** — 201 ao criar; 200 devolvendo o treino em andamento do mesmo dia/plano; 409 com treino em andamento de outro dia ou
  sem plano ativo; 400 se `dayKey` não existe. O snapshot `plannedExercises` já vem **ajustado pelo check-in de hoje**
  (`adjustDayForCheckIn`, igual ao `GET /today`). `suggestions` = `suggestLoads` com os treinos concluídos (em `start` e `GET :id`, só em andamento).
- **`POST /workouts/:id/sets`** — 200 com o **`WorkoutSet`** gravado (upsert por exercício+série). **`DELETE .../sets/:setId`** — 204.
  Séries podem ser editadas em treino concluído. Exercício fora do plano entra após os planejados; nome vem do catálogo.
- **`POST /workouts/:id/complete`** — 200 com o `Workout`; 409 se já concluído. Dispara o coach `post_workout` + varredura de alertas
  **em segundo plano** (a mensagem aparece em `GET /coach/messages` logo depois).
- **`POST /checkins`** e **`POST /meals`** disparam `check_in` / `meal_logged` em segundo plano. Falha do coach nunca quebra a request.
- **`GET /today`** — `nextWorkout.day` = treino em andamento (snapshot) ou próximo dia em rotação após o último concluído (qualquer versão
  do plano com o mesmo `dayKey`), ajustado pelo check-in (`adjustedForCheckIn` = nota). `greeting` pela hora local
  (Bom dia 5–11h, Boa tarde 12–17h, Boa noite). `unreadCoachMessages` conta mensagens não-usuário não lidas.
  Sem entrevista: `signals: []`, `streakWeeks: 0`.
- **`GET /insights/status`** — `StatusSignal[]` ([] sem entrevista). **`GET /insights/body`** — 409 sem entrevista;
  `focus` = músculo primário dos exercícios de propostas pendentes (swap/adjust) e de alertas atuais;
  `first`/`current` = primeira/última pesagem (medidas = primeira/última entrada com medidas); sem pesagens, usa a entrevista
  (primeira versão para `first`, última para `current`). `heightCm` da entrevista atual.
- **`POST /coach/messages`** — 201 `SendCoachMessageResponse` (`messages` = [mensagem do usuário, resposta(s) do coach]).
  Sem entrevista: resposta fixa pedindo o perfil. Mensagens do usuário já nascem com `readAt`.
- **`POST /coach/weekly-review`** — 200 `SendCoachMessageResponse`; 409 sem entrevista.
- **`POST /coach/proposals/:id/accept`** — 200 `DecideProposalResponse`:
  `swap_exercise`/`adjust_volume` → `applyProposalToPlan` (nova versão);
  `deload` → `applyProposalToPlan` (mantém os exercícios atuais, −séries, notas de −10% carga — preferi a regenerar via
  `generateTrainingPlan({ deload })`, que poderia trocar exercícios já ajustados por propostas);
  `new_block` → `generateTrainingPlan(interview, { previous })`; `reduce_days` → nova versão da entrevista com `daysPerWeek` + plano regenerado;
  `nutrition_target` → novas metas (carbo recalculado mantendo gordura); `none` → só aceita. 409 se expirada/decidida ou sem plano ativo.
- **Propostas** — pendentes com mais de 14 dias viram `expired` (ao listar/decidir/rodar o coach). `createProposal` não duplica
  proposta pendente com payload idêntico (retorna a existente).
- **`POST /meals/analyze`** — 200 `MealAnalysis`; **403 sem consentimento `ai_analysis` vigente** (doc 06). Sem LLM de visão → `status: 'unavailable'`.
  A imagem não é persistida nem logada; uso registrado em `ai_usage_log` (task `meal_photo`).
- **`GET /foods?q=`** — `searchFoods(q, limit≤50)`; `q` vazio → primeiros itens. **`GET /exercises`** — catálogo completo.
- Erros: sempre `apiErrorSchema`; validação zod → 400 com `details: [{ path, code, message }]`; recurso de outro usuário → 404;
  IDs de rota não-UUID → 400.
- E-mail normalizado (minúsculas) e único globalmente. Export/delete não pedem senha (contrato sem corpo; sugestão: `DELETE /account { password }`).
- **`GET /consents`** — última decisão por finalidade (`DISTINCT ON purpose`); finalidades nunca decididas ficam de fora.

## Segurança (revisão de 25/12)

- **CSRF**: além do cookie `SameSite=Lax`, métodos não-GET com `Origin` fora de `WEB_ORIGIN` → 403. Sem parser urlencoded.
- **Corpo**: 256 KB por padrão (pré-checagem por `Content-Length`), `BODY_LIMIT` só na análise de foto; `\u0000` em qualquer string/chave
  do JSON → 400 (Postgres rejeita NUL em text/jsonb, antes dava 500).
- **Foto**: base64 válido + assinatura real (JPEG/PNG/WebP) igual ao `mimeType`, senão 400. Dimensões em pixels não são checadas (pendente).
- **Login**: além de IP+e-mail, falhas por IP (qualquer e-mail) acima de `LOGIN_MAX_ATTEMPTS × 4` → 429 (password spraying). Cadastro
  responde 409 para e-mail existente (enumeração aceita pela UX; sem rate limit de cadastro — pendente).
- **Concorrência**: ativação de plano/metas usa `pg_advisory_xact_lock` por usuário+tipo (antes: 500 por `one_active_uidx` em
  `GET /nutrition/targets`/generate simultâneos); concluir treino é condicional ao status; aceitar proposta reivindica (`pending → accepted`)
  antes de aplicar e devolve para `pending` se a aplicação falhar; `createProposal` faz dedupe+insert sob advisory lock.
- **Coach**: execuções do mesmo usuário são serializadas em memória (`KeyedMutex`, instância única); contexto leva as 40 notas mais
  recentes; máx. 200 notas por usuário; o engine limita escrita por execução (3 notas, 2 propostas, 2 flags) e 8 ferramentas por passo.
  Meta `nutrition_target` aceita nunca fica abaixo do piso de segurança (`energyFloorKcal` do engine).
- **Logs**: `safeErrorMessage` remove `params:` de `DrizzleQueryError` (traziam conteúdo do usuário) no filtro de 500, eventos do coach,
  scheduler e ai_usage. A chave de IA é redigida pelo client do engine.
- **Exclusão**: teste garante zero linhas com o `tenant_id` em todas as tabelas após `DELETE /account`.


## Coach (arquitetura)

- `CoachService.run(user, trigger, extras)` monta `CoachContext` (sinais, alertas, notas, últimas 12 mensagens, check-in e nutrição de hoje),
  ferramentas de `CoachToolsFactory` (inclui `getMetrics`), LLM de `LlmRegistry` (kie.ai, OpenRouter ou null → offline) e chama `runCoachAgent`.
  Salva mensagens, vincula `proposalIds` à última mensagem do coach, grava `ai_usage_log` (provider `offline` quando sem LLM; `succeeded=false`
  quando o LLM falhou e caiu para offline) e associa `ai_run_id` a mensagens e propostas.
- `LlmRegistry.override({ coach, vision })` troca os clientes em runtime (testes usam `createMockLlm`).
- `CoachEventsService` roda ganchos em segundo plano; `drain()` aguarda (testes e shutdown, via `beforeApplicationShutdown`).
- `AlertsService.sweep(user)` → `detectAlerts` → dedupe em `coach_alerts (user_id, dedupe_key)` → uma execução `alert` com todos os novos;
  grava `message_id`/`proposal_id` no alerta.

## Scheduler (`src/scheduler/scheduler.service.ts`)

Job `@Cron` horário → `tick(now)` (relógio injetável). Para cada usuário com onboarding, no fuso dele:
- `alert_sweep:<data>` — a partir das 06h, 1x/dia;
- `daily_briefing:<data>` — janela 07:00–10:59 (cobre reinícios do servidor), 1x/dia;
- `weekly_review:<semana ISO>` — domingo a partir das 20h, 1x/semana.
Idempotência: cada job reivindica `(user_id, job_key)` em `scheduled_runs` antes de rodar (falhas ficam com `succeeded=false` e não repetem).
Também remove sessões expiradas. Sem `ScheduleModule` (SCHEDULER_ENABLED=false) os `@Cron` ficam inertes.

## Pendências / ideias

- Rate limit de login e fila do coach (`KeyedMutex`) em memória (instância única). Com réplicas, mover para Postgres/Redis/fila.
- `zod` 4.4.3 tem GHSA-mrhx-c7xc-m3w5 (memória com coleções grandes); mitigado pelo limite de 256 KB; o engine fixa `zod` em `4.4.3` — subir para `^4.6.7` em conjunto.
- Idempotência de `POST /coach/messages` (duplo clique gera duas mensagens, agora em sequência) — sugestão: header `Idempotency-Key`.
- Coach em segundo plano roda no processo da API; se a latência/volume crescer, mover para fila (BullMQ), como previsto no doc 04.
- Fim do deload: hoje o usuário volta via proposta `new_block` (alerta `block_finished`) ou `generate`; não há reversão automática.
- Objetos de foto (R2) ainda não existem; quando houver, `DELETE /account` deve removê-los antes do cascade.

## Memória de longo prazo do coach

- Contexto: 12 mensagens de conversa + 3 avisos automáticos (cotas separadas); até 40 notas, com vaga garantida para lesão/objetivo/nutrição (até 30); propostas dos últimos 21 dias (até 6).
- `save_memory_note` com `replaces` atualiza a nota no lugar. O teto continua 200 notas.
- `get_period_summary` calcula semanas/meses na hora a partir dos registros (nada é gravado). `search_history` busca texto em mensagens do usuário e anotações de check-in e treino.
