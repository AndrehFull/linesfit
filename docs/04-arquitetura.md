# Arquitetura técnica

## Stack

- **Frontend:** Next.js, TypeScript e PWA.
- **API:** NestJS.
- **Banco:** PostgreSQL com Drizzle ORM.
- **IA:** OpenRouter atrás de um gateway interno (`LlmClient` em `packages/engine`), com modo offline determinístico quando não há chave. Ver [08-coach-agentico](08-coach-agentico.md).
- **Objetos:** Cloudflare R2 com criptografia e URLs assinadas curtas.
- **Infra:** VPS própria com Docker Swarm.
- **V1:** processamento síncrono, sem BullMQ; tarefas periódicas do coach via `@nestjs/schedule`.

## Organização sugerida

```text
linesfit/
├── apps/
│   ├── web/
│   └── api/
├── packages/
│   ├── contracts/
│   ├── database/
│   ├── design-tokens/
│   └── config/
├── infra/
└── docs/
```

`contracts` contém schemas compartilhados de entrada e saída. O frontend não depende diretamente de tipos internos da API ou do ORM.

## Fronteiras de domínio

- **identity:** conta, sessão, perfil e consentimento;
- **assessment:** entrevista, scan corporal e qualidade de captura;
- **training:** planos, versões, exercícios, sessões e séries;
- **nutrition:** metas, refeições, itens e correções;
- **progress:** peso, fotos autorizadas, medidas e tendências;
- **ai:** execução, prompt, modelo, custo, latência e resultado;
- **safety:** regras, flags, resolução e auditoria;
- **billing-ready:** plano e estado da assinatura, sem cobrança no V1.

## Modelo de dados inicial

Tabelas principais:

- `users` — identidade, tenant, plano e estado da assinatura;
- `consents` — finalidade, versão, resposta e data;
- `interview_responses` — respostas versionadas;
- `body_scans` — resultado estruturado, confiança e referência opcional a objetos;
- `progress_entries` — peso, medidas e observações;
- `generated_plans` — tipo, versão, entradas, justificativa e estado;
- `workouts` — sessões previstas e executadas;
- `workout_sets` — carga, repetições, esforço e conclusão;
- `meals` — horário, totais estimados e revisão;
- `meal_items` — alimento, porção, preparo, macros e confiança;
- `ai_usage_log` — provedor, modelo, versão de prompt, tokens, custo e latência;
- `safety_flags` — regra acionada, severidade, contexto e resolução;
- `stored_objects` — chave, finalidade, retenção e data de exclusão.

Todas as tabelas de domínio possuem `tenant_id`, identificador opaco, `created_at` e `updated_at`. Entidades geradas ou alteradas por IA registram a execução de origem.

## Multi-tenancy

Mesmo com um único usuário no início:

- toda consulta de domínio é limitada pelo `tenant_id` da sessão;
- o cliente nunca fornece um tenant confiável sem validação;
- chaves e índices compostos incluem tenant quando necessário;
- testes devem tentar acesso cruzado entre dois tenants;
- logs técnicos evitam conteúdo corporal ou alimentar bruto.

## Fluxo síncrono de IA

1. API autentica e valida consentimento.
2. Upload é enviado a uma área temporária com chave opaca.
3. API valida tipo, tamanho e metadados permitidos.
4. O gateway (OpenRouter) chama o modelo com timeout e contrato estruturado.
5. Resposta passa por validação de schema e regras de segurança.
6. API salva resultado e log de uso.
7. Foto temporária é removida, salvo opt-in explícito de histórico.
8. API retorna resultado revisável ao frontend.

Limitar tamanho, duração e concorrência. Uma falha após upload deve disparar limpeza idempotente. Se a latência real prejudicar a experiência, a introdução de fila passa a ser decisão baseada em métrica.

## API e rastreabilidade

- endpoints versionados;
- comandos idempotentes para uploads e salvamentos críticos;
- schemas de resposta explícitos;
- `request_id` e `ai_run_id` nas jornadas de IA;
- plano gerado armazena snapshot das entradas relevantes;
- nunca sobrescrever uma versão de plano usada pelo usuário;
- correções humanas são preservadas separadamente da saída original.

## PWA e conexão instável

- shell, tokens e fontes essenciais em cache;
- dados sensíveis não persistem indiscriminadamente no cache do navegador;
- rascunhos locais são mínimos, criptografados quando viável e expiram;
- ações offline exibem estado pendente e sincronizam com idempotência;
- análise por IA exige conexão e informa isso antes da captura.

## Observabilidade

- saúde de API, banco, storage e gateway de IA;
- latência p50/p95 por fluxo;
- taxa de erro e resposta inválida por modelo/prompt;
- custo por análise, usuário e tipo de tarefa;
- taxa de descarte bem-sucedido de arquivos temporários;
- flags de segurança por regra, sem expor dados desnecessários;
- erros de aplicação com redaction de conteúdo sensível.

## Evolução prevista

Adicionar BullMQ apenas quando houver necessidade comprovada de retentativa, controle de concorrência, tarefas longas ou absorção de picos. Cobrança e entitlement entram atrás da fronteira `billing-ready`, sem contaminar regras de treino e alimentação.
