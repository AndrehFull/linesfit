# Coach agêntico, holograma e V1 executável

> Este documento substitui decisões anteriores onde houver conflito: o V1 passa a ter **coach agêntico contínuo**, **visual high tech escuro com holograma do corpo** e **kie.ai** como gateway de modelos.

## 1. Visão

O LinesFit é um personal trainer + nutricionista em um app, para uso pessoal diário. Um **coach de IA** acompanha treinos, check-ins, peso, medidas e refeições; detecta quando algo sai do caminho; propõe ajustes com evidência; e conversa sobre relatos ("dormi mal", "o ombro doeu", "vou viajar").

Perguntas que o app responde todo dia:

1. Estou no caminho? (semáforo por área)
2. O que faço hoje? (treino do dia com cargas sugeridas)
3. Preciso mudar algo? (propostas do coach para aprovar)
4. Como está minha comida hoje? (meta vs consumo)

## 2. Princípio de arquitetura: código calcula, IA interpreta

| Camada | Responsável | Exemplos |
|---|---|---|
| Métricas | `packages/engine` (determinístico, testado) | volume semanal por músculo, e1RM, tendência de peso (EMA), TDEE adaptativo, aderência, alertas |
| Decisão base | `packages/engine` | gerador de plano por template, progressão dupla, regras de troca/deload, metas de macros |
| Interpretação | Coach (LLM via kie.ai) | prioriza, explica, conversa, escreve propostas e notas de memória |
| Persistência | `apps/api` + PostgreSQL | toda memória do coach mora no banco |

O app **funciona sem chave de IA**: se não houver chave (`KIE_API_KEY`), o coach usa o modo `offline` (regras + templates em pt-BR). Isso garante testes determinísticos.

O coach **nunca altera o plano sozinho**: mudanças viram `coach_proposals` que o usuário aceita ou rejeita.

## 3. Gatilhos do coach

| Gatilho (`CoachTrigger`) | Quando | Saída típica |
|---|---|---|
| `user_message` | usuário escreve no chat | resposta, nota de memória, proposta |
| `check_in` | check-in diário enviado | ajuste do treino do dia (ex.: dor → evitar movimento) |
| `post_workout` | treino concluído | análise da sessão, próxima carga |
| `meal_logged` | refeição salva | o que falta de proteína/kcal no dia |
| `daily_briefing` | cron 07:00 (fuso do usuário, padrão America/Sao_Paulo) | mensagem do dia |
| `weekly_review` | cron domingo 20:00 ou manual | relatório semanal + propostas |
| `alert` | engine detecta alerta (estagnação, faltas, dor recorrente, peso fora da meta, RPE alto) | proposta de troca/deload |

## 4. Loop agêntico

1. API monta `CoachContext` (perfil, plano ativo, sinais de status, alertas, notas de memória, últimas mensagens, resumo do dia).
2. `runCoachAgent({ trigger, context, tools, llm, maxSteps: 7 })`.
3. O LLM pode chamar ferramentas (tool calling, convertido pelo client de cada provedor):
   - leitura: `get_recent_workouts`, `get_exercise_history`, `get_progress`, `get_nutrition_day`, `get_meal_history`, `get_menu`, `get_check_ins`, `search_exercises`, `get_active_plan`, `get_metrics`;
   - registro direto do que o usuário contou: `log_meal`, `log_progress` (peso e medidas, um por dia), `log_check_in` (só hoje);
   - propostas, que só valem com o aceite: `create_proposal`, `change_menu` (cardápio), `delete_meal`, `cancel_workout` (treino em andamento), `log_workout` (treino já feito);
   - outras escritas: `save_memory_note`, `flag_safety`.
   - argumentos nunca são obrigatórios e nulos ao mesmo tempo: o provedor descarta nulos (`change_menu` usa "always"/"all").
4. Antes do LLM, `screenUserText` (engine) detecta sinais de risco (dor aguda, sintomas cardíacos, transtorno alimentar, autolesão). Severidade `urgent`/`blocking` → resposta de segurança fixa, flag salva, sem prescrição.
5. Saída validada com zod; mensagens salvas em `coach_messages`; uso salvo em `ai_usage_log`.

## 5. Regras de troca de treino (engine)

- **Estagnação:** exercício sem aumento de e1RM em 3 sessões/3 semanas → propor variação.
- **RPE alto persistente:** média de RPE ≥ 9 por 2 semanas ou queda de e1RM > 5% → propor deload (−40% séries, −10% carga, 1 semana).
- **Dor recorrente:** dor relatada ≥ 2 vezes em 14 dias no mesmo local → propor troca do exercício que estressa a região + orientar profissional.
- **Fim de bloco:** 6 semanas no mesmo plano → propor novo bloco.
- **Aderência baixa:** < 60% dos treinos planejados em 2 semanas → propor plano com menos dias.
- **Progressão dupla:** atingiu o topo da faixa de reps em todas as séries com RPE ≤ 8 → +2,5 kg (compostos) / +1 kg (isolados); senão manter.

## 5b. Cardápio combinado com o coach

O cardápio continua calculado na hora; só as trocas aceitas ficam em `menu_changes` (refeição + data, ou data nula = todos os dias; a do dia vale mais). A IA escolhe os alimentos; `draftMenuChange` acha cada um na tabela, recusa o que o usuário evita e calcula as quantidades livres para a meta. Quantidades ditas pelo usuário ficam fixas. Uma restrição nova desliga a troca que a contraria. "Desfazer" na tela ou pedir ao coach volta ao automático.

## 6. Sinais "estou no caminho?"

`StatusSignal { area: training | nutrition | recovery | body, level: on_track | attention | off_track | insufficient_data, headline, detail }`

- **training:** aderência 14 dias + tendência de e1RM dos principais.
- **nutrition:** média 7 dias de kcal e proteína vs meta (±10% on_track, ±20% attention).
- **recovery:** média de sono/energia/dor dos check-ins 7 dias.
- **body:** taxa semanal de peso (EMA) vs alvo do objetivo (hipertrofia +0,1–0,35%/sem; perda −0,5–1%/sem; recomposição ±0,25%).

## 7. Holograma do corpo

- Avatar 3D **procedural** (sem assets externos) em react-three-fiber: corpo estilizado translúcido (shader fresnel ciano), proporções derivadas de altura, peso e medidas de fita **medidas** — nunca de estimativa de foto.
- 11 regiões musculares (`MuscleGroup`) colorem por estado: `trained` (volume 7d), `recovering`, `focus` (foco do coach), `idle`.
- Linhas helicoidais orbitando o corpo: uma por métrica (força, peso, nutrição, recuperação); esferas = registros reais; brilho = tendência.
- Comparação temporal: slider entre a primeira medição e a atual.

## 8. Direção visual

Escuro e preciso, com linguagem iOS. **Duas camadas:** conteúdo em superfícies calmas, sem borda nem brilho; vidro (desfoque + luz na borda) só no que flutua: menu, painéis, avisos, caixa de mensagem. O high tech fica no holograma e nos dados. Uma família tipográfica (San Francisco na Apple, Inter nos demais). Ciano `#5AD1F5` só para ação e dado; status em verde, âmbar e vermelho. Evitar: rótulos em caixa alta, fonte monoespaçada, neon em bordas, grade no fundo, frases motivacionais. A linha continua sendo dado real, nunca ornamento sem dado. Tokens em `apps/web/src/styles/tokens.css`.

## 9. Modelos (kie.ai)

- Gateway: `LlmRegistry` → kie.ai (`https://api.kie.ai/anthropic/v1/messages`, formato Anthropic Messages). OpenRouter continua disponível como alternativa. Trocar de fornecedor = trocar só o client.
- Variáveis: `KIE_API_KEY`, `KIE_MODEL_COACH`, `KIE_MODEL_VISION` (ou as `OPENROUTER_*`, se `KIE_API_KEY` estiver vazia).
- Requisitos por tarefa: coach precisa de tool calling; refeição/scan precisam de visão.
- Privacidade: o kie.ai declara logs por 2 meses e não esclarece o uso das conversas (risco aceito em 2026-12-25); fotos nunca são persistidas sem opt-in.

## 10. Escopo do V1 executável

- Conta (e-mail + senha, sessão em cookie httpOnly), consentimentos.
- Onboarding: entrevista + medidas → plano gerado.
- Hoje: semáforo, check-in, treino do dia, nutrição do dia, última mensagem do coach.
- Execução de treino: séries com carga/reps/RPE, cargas sugeridas, cronômetro de descanso.
- Evolução: holograma, peso/medidas, linhas de métricas.
- Dieta: metas, refeições manuais (tabela de alimentos brasileiros) e por foto (visão, com revisão).
- Coach: chat, propostas (aceitar/rejeitar), memória visível e apagável.
- Plano: plano ativo, versões.
- Perfil: dados, exportar JSON, excluir conta.
- Cron: briefing diário, revisão semanal, varredura de alertas.

Fora do V1: push nativo (fica inbox no app), scan 3D por foto, pagamento.

## 11. Organização do código

```text
packages/contracts   schemas zod da API (fonte única de tipos web ↔ api)
packages/database    schema drizzle + migrations
packages/engine      métricas, regras, catálogo, alimentos, segurança, agente, clients kie.ai e OpenRouter
apps/api             NestJS: auth, domínio, coach, scheduler
apps/web             Next.js PWA: telas, holograma, client tipado
```

Testes: `vitest` em cada pacote; API testada contra Postgres real (`linesfit_test`); web com testes de componentes críticos e smoke e2e.

## Cardápio e registro de refeições

- **Cardápio do dia** (`packages/engine/src/menu.ts`, `GET /v1/nutrition/menu`): calculado, sem IA e sem salvar nada. Combina pratos brasileiros comuns, ajusta as porções em medida caseira para bater as metas, varia por dia e encolhe ou aumenta as próximas refeições conforme o que já foi comido. Evita o que a entrevista e as notas do coach mandam evitar (na dúvida, tira o alimento).
- **Medidas caseiras** (`portionUnit`, `formatPortion` em `packages/contracts`): colher, concha, filé, fatia, unidade. Gramas continuam disponíveis para quem pesa.
- **Registro**: "Comi isso" (um toque), repetir, frase livre (`POST /v1/meals/describe`) ou foto. Frases que a tabela entende por completo não usam IA; o resto pede consentimento `ai_analysis`.
- **Menos avisos**: o coach comenta no máximo uma refeição por dia, o jantar. A ferramenta `get_nutrition_day` devolve o cardápio de hoje para ele sugerir o mesmo que o app mostra.
