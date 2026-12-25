# LinesFit

PWA pessoal de treino, evolução física e alimentação assistida por IA.

**Domínio:** `linesfit.app`  
**Fase:** validação de uso pessoal  
**Tese:** transformar registros cotidianos em uma leitura clara e direcional da evolução do corpo, sem apresentar estimativas de IA como avaliação profissional.

## Documentação

- [Visão do produto](docs/01-produto.md)
- [Escopo e requisitos do V1](docs/02-escopo-v1.md)
- [Experiência e design](docs/03-design-system.md)
- [Arquitetura técnica](docs/04-arquitetura.md)
- [IA, contratos e validação](docs/05-ia-e-validacao.md)
- [Privacidade e segurança](docs/06-privacidade-e-seguranca.md)
- [Roadmap e validação do negócio](docs/07-roadmap.md)
- [Coach agêntico, holograma e V1 executável](docs/08-coach-agentico.md)
- [Avaliação do coach](docs/09-avaliacao-coach.md)

## Princípios

1. A linha representa evolução real; não é ornamento.
2. Estimativas são apresentadas como faixas e tendências, nunca como diagnóstico.
3. Fotos são descartadas após a análise por padrão.
4. Uma ação primária clara por tela.
5. O V1 deve provar recorrência de uso antes de provar monetização.

## Como rodar

Requisitos: Node 22+ e Docker.

```bash
npm install
cp .env.example .env      # só na primeira vez
npm run db:up             # Postgres na porta 5434
npm run db:migrate
npm run dev               # API em :3333, web em :3000
```

Abra http://localhost:3000, crie a conta e faça o onboarding.

Se a porta 3000 estiver ocupada, rode `npm run dev:api` e `npm run dev -w @linesfit/web -- -p 3001` em terminais separados e ponha `WEB_ORIGIN=http://localhost:3001` no `.env`.

### Ligar a IA

Sem chave, o coach roda em modo **offline** (regras e textos prontos) e a análise de refeição por foto fica indisponível. Para ligar os modelos, preencha no `.env`:

```bash
KIE_API_KEY=sua-chave
```

Os modelos são configuráveis em `KIE_MODEL_COACH` (precisa de tool calling) e `KIE_MODEL_VISION` (precisa de visão). O coach envia ao kie.ai perfil, medidas, lesões, check-ins, dieta e o texto do chat; a documentação deles cita logs guardados por 2 meses. Para usar o OpenRouter, deixe `KIE_API_KEY` vazia e preencha `OPENROUTER_API_KEY`.

O briefing diário (7h), a revisão semanal (domingo, 20h) e a varredura de alertas só rodam com a API ligada.

## Testes

| Comando | O que cobre |
|---|---|
| `npm test` | engine (inclui 10 cenários simulados do coach), API contra Postgres real e web |
| `npm run typecheck` | todos os pacotes |
| `npm run e2e -w @linesfit/web` | fluxo completo no Chrome, com web e API já rodando |
| `npm run eval:llm -w @linesfit/engine` | cenários do coach contra o modelo real (gasta créditos) |

Os testes da API usam o banco `linesfit_test`; crie-o uma vez com `docker compose exec postgres createdb -U linesfit linesfit_test`.

## Produção

Instalação na VPS, botão de atualização e cópias do banco: [docs/deploy.md](docs/deploy.md).

## Organização

```text
packages/contracts   schemas zod da API (tipos compartilhados)
packages/database    schema Drizzle e migrações
packages/engine      métricas, regras, alimentos, segurança e agente do coach
apps/api             NestJS: auth, domínio, coach e agendador
apps/web             Next.js: telas, holograma e PWA
```

## Licença

[MIT](LICENSE).
