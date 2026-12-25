# apps/web — notas do time frontend (onda 1)

## Como rodar

```bash
NEXT_PUBLIC_USE_MOCKS=1 npm run dev -w @linesfit/web   # dados em memória (persistidos no localStorage)
NEXT_PUBLIC_API_URL=http://localhost:3333 npm run dev -w @linesfit/web   # API real (onda 2)
npm test -w @linesfit/web
npm run typecheck -w @linesfit/web
npm run build -w @linesfit/web
npm run icons -w @linesfit/web   # regera public/icons/*
```

No modo mock, qualquer e-mail e senha entram na conta demo (Alex: hipertrofia, intermediário, ABC, 6 semanas).
"Criar conta" começa uma conta vazia que passa pelo onboarding. Para zerar: sair e entrar com outro e-mail, ou limpar a chave `linesfit-mock-v1` do localStorage.

## Estrutura

- `src/lib/api/` — `types.ts` (interface `LinesFitApi`, uma função por rota de `API_ROUTES`, com checagem de cobertura em tempo de compilação), `client.ts` (fetch + zod + `ApiError`), `mock.ts` + `mock-catalog.ts` (mesma interface, em memória), `hooks.ts` (`useApi`/`useMutation`/`invalidate`, um SWR caseiro), `index.ts` (`getApi()` escolhe pela env).
- `src/components/ui` — design system (Button, Card, StatusPill, Sparkline, Ring/MacroRings, WeightChart, Sheet, NumberStepper, ScaleInput, Toast, Skeleton, EmptyState…).
- `src/components/hologram` — holograma procedural em r3f (`HologramCanvas`, carregado com `next/dynamic` e `ssr:false`), geometria (`geometry.ts`), shader fresnel com scanlines (`material.ts`) e fallback 2D em SVG.
- `src/screens/*` — telas (client); `src/app/**/page.tsx` são server components finos que exportam o `metadata`.
- `src/styles/*` — tokens, base, componentes e telas (CSS puro, sem Tailwind).

## Alinhamento com a API real (validado em 25/12 contra `apps/api`, ver apps/api/NOTES.md)

- `activePlan`, `todayCheckIn`, `nutritionTargets` → 200 com `null` (o client também aceita 404 → `null`).
- `logSet` → `WorkoutSet` (upsert por exercício+série); `deleteSet` → 204; `startWorkout` do mesmo dia em andamento devolve o existente, outro dia → 409 (mock igual).
- `completeWorkout` → `Workout`; check-in, treino e refeição geram mensagens do coach **em segundo plano** → o front chama `revalidateSoon()` (revalida `coach`/`today` após ~1,5 s e ~4,5 s). A tela de treino concluído mostra a mensagem `post_workout` quando chega.
- `analyzeMeal` exige consentimento `ai_analysis` (403). A UI de foto mostra um pedido de permissão e reanalisa depois de conceder. O cadastro já oferece esse consentimento (marcado por padrão).
- `PATCH /v1/auth/me {displayName?, timezone?}` → `updateMe` (extra na interface `LinesFitApi`, fora de `API_ROUTES`); usado no Perfil (nome + fuso).
- `markRead` envia `{ ids }` ou `{}` (todas). `coachMessages` vem em ordem cronológica; o front ordena por garantia.
- Fluxo completo validado: `LINESFIT_REAL_API=http://localhost:3333 npx vitest run test/real-api.test.ts` (no `npm test` padrão ele é pulado).
- CORS: a API precisa listar a origem do web em `WEB_ORIGIN` (aceita lista separada por vírgula). Cookie `lf_session` httpOnly, SameSite=Lax.

## Lacunas nos contratos (contornadas sem editar `packages/contracts`)

1. `API_ROUTES` não define os corpos de resposta; os formatos acima vieram da API. Sugestão ao arquiteto: declarar `updateMe` em `API_ROUTES` e os schemas de resposta de `consent`/`markRead`.
2. Não existe `GET /v1/consents`, então o Perfil mostra "Permitir / Revogar" sem o estado atual.
3. `loadStepKg === 0` no catálogo é tratado como peso corporal (sem campo de carga).
4. O redirecionamento de auth é feito no cliente (`AuthGate`), porque o cookie da API (:3333) não chega ao servidor Next.
5. No mock, uma dica de foto com "offline" simula `status: 'unavailable'`, e uma imagem com menos de 400 caracteres em base64 simula `low_quality`.

## Pendências

- Smoke e2e no navegador (Playwright) ainda não existe. O fluxo real foi validado com o mesmo client tipado no Node, mais o redirecionamento 401 → /entrar no Chrome headless.
- O service worker só é registrado em produção (`next build && next start`).
- A porta 3000 estava ocupada por outro projeto local durante esta onda. Os testes manuais rodaram na porta 3001, com `WEB_ORIGIN` incluindo essa porta.
