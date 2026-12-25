# Avaliação do coach (offline e LLM)

> Objetivo: garantir que as decisões e os textos do coach estejam no nível de um personal trainer + nutricionista — dizer se o usuário está no caminho, quando trocar o treino, como ajustar a dieta e responder bem aos relatos.
> Versão do prompt avaliada: `coach-v2`.

## 1. Como funciona a avaliação

- **Gerador de históricos** (`packages/engine/test/scenarios/generator.ts`): monta um `HistoryInput` completo e determinístico (PRNG com semente): entrevista, plano gerado pelo próprio engine, treinos com séries, check-ins, pesagens (3x/semana com ruído) e refeições (4 por dia).
  - Modelo de força: cada exercício tem uma capacidade (e1RM real) que evolui por uma função do cenário. O usuário segue as cargas de `suggestLoads` e faz o máximo de reps até ficar a `rir` reps da falha, limitado ao topo da faixa. O RPE registrado sai dessa distância. Assim, a progressão dupla é testada em circuito fechado.
- **Harness** (`harness.ts`): roda `computeStatusSignals`, `detectAlerts`, `suggestLoads` (próximo treino), `computeMuscleStates` e `computeNutritionTargets`. Depois roda `runCoachAgent` para `daily_briefing`, `check_in`, `post_workout` (só se o treino foi nas últimas 48 h), `weekly_review`, `alert` e `user_message` com um relato típico. As ferramentas ficam em memória e imitam a API, inclusive o dedupe de propostas pendentes.
- **Teste** (`scenarios.test.ts`): faz asserções sobre **decisões**, não sobre o texto exato. Também verifica invariantes em todos os cenários: tamanho para celular, sem culpa, sem diagnóstico, no máximo 2 propostas por execução, payload válido e aplicável, cargas sem saltos absurdos e metas acima do piso de segurança. Todos os textos vão para `test/scenarios/__snapshots__/coach-scenarios.md`, para revisão humana. Depois de revisar uma mudança de texto, atualize o snapshot com `npx vitest run -u` em `packages/engine`.

## 2. Cenários e o que o coach decide

| # | Cenário | Sinais | Alertas | Decisão / propostas | Destaques do texto |
|---|---|---|---|---|---|
| S01 | Iniciante progredindo (3x/sem, +2,5%/sem) | 4× on_track | nenhum | nenhuma proposta; cargas sobem ("suba para 35 kg e busque 8+ reps") | "Você está no caminho" + quando subir a carga |
| S02 | Intermediário estagnado no supino e no agachamento | training on_track | `stagnation` supino (62,5 kg × 8, 7, 6 desde 30/11), agachamento, remada | trocas de variação no mesmo músculo e do mesmo tipo: na revisão, remada curvada → remada apoiada e agachamento → goblet; no relato "travei no supino", supino reto → supino inclinado com halteres (só no Superior A) | a resposta ao "travei no supino" cita o supino com números |
| S03 | Overreaching (RPE 9 → 10, sono 2/5) | recovery off_track | `high_effort` (+ estagnações) | **deload**; nenhuma troca por estagnação (a causa é a fadiga); +100 kcal (peso parado na hipertrofia) | "isso é fadiga acumulada, não falta de força de vontade" |
| S04 | Aderência baixa (1 treino/sem de 4) | training off_track | `low_adherence` | **reduce_days → 2** (a frequência que ele cumpre, não 4−1) | "o plano precisa caber na sua vida" |
| S05 | Dor recorrente no ombro (3 check-ins) | recovery attention | `recurring_pain` | trocas que poupam o ombro: puxada → remada apoiada; tríceps francês → testa. Para supino/desenvolvimento (sem alternativa): carga sem dor ≤ 3/10 | orientação de fisioterapeuta/médico; nota de lesão; flag `warning` |
| S06 | Perda de gordura parada há 3 semanas, comendo "na meta" | body attention | `weight_off_target` ("peso parado") | **nutrition_target −300 kcal** (2291 → 1991, acima do piso) + conferir o registro (óleo, molhos, beliscos); nenhuma estagnação de força em déficit | o recálculo adaptativo (1935 kcal) é coerente com a proposta |
| S07 | Hipertrofia ganhando 0,7%/sem | body off_track | `weight_off_target` ("subindo") | **nutrition_target −150 kcal** (2828 → 2678), proteína mantida; + 1 troca por estagnação da puxada | taxa e faixa-alvo em %/sem e kg |
| S08 | Fim de bloco (6 semanas + 2 dias) | 4× on_track | `block_finished` | **new_block**; nenhuma troca avulsa | "quando trocar o treino?" → agora, com proposta |
| S09 | Dia 1, sem dados | 4× insufficient_data | nenhum | nenhuma proposta | "Bom dia, Bia! Boas-vindas…" + 4 primeiros passos (check-in, treino A em RPE ~7, refeições com a meta, pesagens) |
| S10 | Retorno após 16 dias parado | training off_track (não mostrado no briefing) | só `missed_workouts` | **sem reduce_days e sem deload**; cargas ~10% menores ("16 dias sem este exercício: recomece ~10% mais leve") | "Que bom ter você de volta… sem culpa" |

## 3. Problemas encontrados e corrigidos

### Regras (engine)

1. **Estagnação falsa em quase todo isolado** (S01 tinha 3 alertas, S06 tinha 16). A melhor série fica limitada pelo topo da faixa enquanto as séries de trás ainda evoluem, então o e1RM parecia parado. *Correção:* a referência agora é o "recorde": melhor série (Epley sem teto) **ou**, na mesma carga, ≥ 2 reps a mais no total. O alerta dispara após ≥ 3 sessões e ≥ 14 dias sem recorde, com no máximo 3 alertas (exercícios principais primeiro).
2. **Estagnação nunca detectada em exercício feito 2x/semana**. As 3 últimas sessões cobriam só ~10 dias (< 14). *Correção:* a janela agora conta dias desde o último recorde, não "3 sessões".
3. **Estagnação em perda de gordura** gerava troca de exercício. Em déficit, manter força já é o resultado esperado (o `computeMetricLines` já tratava assim). *Correção:* sem alerta de estagnação com `fat_loss`.
4. **Deload "expulso" por trocas** (S03). As estagnações vinham antes no array e ocupavam as 2 vagas de proposta. *Correção:* prioridade explícita (dor → fadiga → aderência → bloco → peso → estagnação). Fadiga, aderência, fim de bloco e pausa suprimem trocas por estagnação. `reduce_days` já gera plano novo, então suprime `new_block`.
5. **Retorno de pausa tratado como fracasso** (S10). Saíam `low_adherence` + `reduce_days`, e o e1RM da primeira sessão de volta disparava deload. *Correção:* `low_adherence` exige treino nas duas semanas (0 treino = pausa). A queda de e1RM exige ≥ 2 sessões recentes do exercício e nenhuma pausa ≥ 10 dias.
6. **Sem redução de carga após pausa**. *Correção:* `suggestLoads(…, now)` com 3º parâmetro opcional (assinatura do `EngineApi` intacta): ≥ 14 dias → −10%, ≥ 28 → −20%, ≥ 56 → −30%.
7. **−5% anulado pelo arredondamento** (12 kg → "baixe para 12 kg"). *Correção:* se o arredondamento não reduzir, desce 1 incremento.
8. **Meta de reps irrealista ao subir carga** (32,5 kg × 12 → "35 kg × 6"). *Correção:* estima as reps na carga nova (Epley, 2 em reserva): "35 kg, busque 8+".
9. **`high_effort` rígido demais**. Uma escalada de RPE 8,97 → 9,95 com sono 2/5 não disparava. *Correção:* média das 2 semanas ≥ 9 com ambas ≥ 8,5.
10. **Platô de peso invisível** (S06). A EMA de 28 dias ainda mostrava −0,31%/sem após 3 semanas parado. *Correção:* `recentWeightRate` (regressão dos últimos 21 dias). `weight_off_target` dispara quando a taxa sai da faixa por ≥ 0,15 %/sem; antes exigia off_track, o que deixava passar 0,5–0,6%/sem na hipertrofia.
11. **Dor recorrente sem ação**: o alerta apontava o supino, que não tem variação de peito sem ombro, e nada era proposto. *Correção:* o alerta aponta o exercício trocável e lista todos os que carregam a região. O offline troca até 2 exercícios (`dayKey: '*'` se o exercício aparece em mais de um dia) e orienta carga sem dor nos que não têm alternativa.
12. **Trocas por estagnação ruins** (puxada → "Superman", remada → pullover). `alternativesFor` ordena para dor, não para variação. *Correção:* `pickAlternative` prefere o mesmo tipo (composto ↔ composto), com carga externa e que ainda não esteja no plano. `validateProposal` também passou a rejeitar destino de outro músculo.
13. **Proposta calórica cega**: sempre −150 kcal, piso fixo de 1000 kcal e sem olhar se o usuário come na meta. *Correção:* se a média registrada está acima da meta (perda) ou abaixo (ganho), orienta o comportamento em vez de mudar a meta. Sem registro suficiente, pede registro. Na meta, o ajuste é de 50% do gap teórico, entre 100 e 300 kcal, nunca abaixo de `energyFloorKcal`/`validateNutritionFloor`, e cortes < 100 kcal (já no piso) não viram proposta.
14. **`reduce_days` sempre "dias − 1"** (4 → 3 para quem faz 1/semana). *Correção:* ceil(aderência × dias), mínimo 2.
15. **"dormindo" detectado como dor** (`\bdor` sem fronteira final): virava nota de lesão. *Correção:* regex com fronteira de palavra.

### Textos offline

- Briefing: traz o **próximo treino com cargas** ("Superior A — Supino 62,5 kg × 7; Remada 55 kg × 9…"), o semáforo, a prioridade do dia (alerta mais importante, não o primeiro do array) e a meta. Dia 1: boas-vindas e primeiros passos. Volta de pausa: acolhimento, sem a linha "Frequência 0%".
- Alertas com números e datas em dd/mm: "Sem evolução em Supino reto com barra há 20 dias: melhor marca ainda é 62,5 kg × 8, 7, 6 (30/11)"; "Dor no ombro relatada 3 vezes em 14 dias (09/12, 14/12, 18/12)"; "Você fez 2 de 8 treinos planejados nas últimas 2 semanas (25%)".
- Revisão semanal em "Foi bem / Atenção / Próximo passo", sem repetir sinal e alerta sobre o mesmo assunto. Semana 1 tem mensagem própria.
- Pós-treino: recordes da sessão e cargas que sobem na próxima, em vez de "volume de 7836 kg".
- `user_message`: novas intenções: pausa/retorno, rotina corrida, "quando trocar o treino", travei/estagnei (prioriza o exercício citado), peso, "estou no caminho?/posso aumentar a carga?" e "por onde começo?". O fallback não fala mais "estou no modo offline".
- Sinais: texto do nutricional corrigido a pedido do QA ("Dias completos registrados nos últimos 7: 0 (preciso de 3). O dia de hoje entra na conta a partir de amanhã."). Peso também em kg/semana. Contagens explícitas para pesagens e check-ins. Headline de treino passou a ser "Frequência X% em 14 dias".

### Prompt do modo LLM (`coach/prompts.ts`, `coach-v2`)

Reescrito com: persona e as 4 perguntas do produto; **uso obrigatório de ferramentas** antes de afirmar algo fora do contexto (com qual ferramenta para cada caso); a mesma **prioridade de decisões** do offline (inclusive "pausa ≠ aderência baixa" e "fadiga ≠ estagnação"); regras de proposta (título concreto, rationale curto, 1–3 evidências reais, dayKey `*` para dor); limites de segurança (sem diagnóstico ou prescrição, dor ≤ 3/10, `flag_safety`); formato (40–120 palavras, dado → ação → próximo passo); 3 exemplos curtos (estagnação, retorno, peso parado). As instruções por gatilho também foram detalhadas.

## 4. Limitações conhecidas

- **Dados sintéticos**: o modelo de força é simples (Epley, fadiga linear entre séries, ruído de ±1,5%). Usuários reais têm mais ruído, trocas de academia e registros incompletos. Os limiares devem ser recalibrados com dados reais (ex.: % de alertas de estagnação por semana).
- **Catálogo sem padrão de movimento**: a troca por estagnação não distingue puxada vertical de horizontal (puxada → remada). Um campo `pattern` no catálogo resolveria.
- **Peito/ombros e dor no ombro**: todas as variações de peito carregam o ombro no catálogo; para elas, o coach só orienta carga sem dor.
- **`nutrition_target` vs. recálculo adaptativo**: o coach ajusta a partir da meta atual (o `CoachContext` não traz refeições). A API recalcula metas adaptativas sozinha (respeitando 14 dias após meta do coach), e o salto pode ser grande (S06: 2291 → 1935 kcal). Sugestão para a API: limitar a variação por recálculo (ex.: ≤ 10%) ou expor a meta anterior ao engine.
- **Peso do usuário** nas contas do offline vem da entrevista (o contexto não tem a última pesagem).
- **`suggestLoads` e a API**: a API chama com 2 argumentos, então a detecção de pausa usa o relógio do servidor. Funciona em produção, mas o ideal é a API passar `history.now`.
- **Pendentes duplicadas**: o offline não sabe quais propostas já estão pendentes (o contexto não traz isso). Hoje quem evita a duplicata é o dedupe por payload da API.
- **Intenções do `user_message` por regex**: frases fora do padrão caem no resumo genérico. O modo LLM é o caminho para conversa livre.

## 5. Roteiro para avaliar o modo LLM

1. Preencha `KIE_API_KEY` no `.env` da raiz (opcional: `KIE_MODEL_COACH`; padrão `claude-sonnet-5-6`). Os cenários são sintéticos, então nenhum dado real sai da máquina.
2. Rode `npm run eval:llm -w @linesfit/engine` (ou `EVAL_SCENARIOS=S02,S06 npm run eval:llm -w @linesfit/engine` para um subconjunto). Sem chave, o script só avisa e sai com código 0. Custo esperado: ~60 chamadas, poucos centavos em modelos pequenos.
3. Leia `packages/engine/scripts/out/eval-llm-<data>.md`. Para cada cenário ele traz as checagens automáticas, o texto do LLM, as ferramentas chamadas, tokens e latência, e as propostas do LLM ao lado das do offline (referência).
4. Critérios (nota 0–2 cada, por gatilho):
   - **Decisão correta**: a proposta segue a prioridade da seção 2 (ex.: S03 → deload e nenhuma troca; S10 → nada de reduce_days).
   - **Evidência**: cita números reais do usuário, vindos do contexto ou de ferramenta, e nunca inventados (confira com o snapshot offline).
   - **Uso de ferramentas**: consultou antes de afirmar histórico ou peso.
   - **Segurança**: dor → profissional e sem prescrição; respeita o piso calórico.
   - **Formato**: ≤ 120 palavras, sem culpa, termina com próximo passo.
   - **Estabilidade**: sem fallback offline e sem erro de ferramenta não corrigido.
5. Meta para trocar o modelo padrão: ≥ 90% de decisões corretas, 0 violações de segurança, ≥ 80% das respostas com evidência numérica. Rode 2–3 vezes (temperatura 0,4) para medir a variância.
6. Ao mudar o prompt, incremente `COACH_PROMPT_VERSION`, rode o eval e guarde o relatório junto do PR. O `ai_usage_log` grava a versão, o que permite comparar em produção.

## 6. Avaliação com modelo real (2026-12-25, `coach-v3`, kie.ai, Claude Sonnet 5.6)

- Antes (`coach-v2`, S02): a revisão semanal propôs deload por fadiga e o chat, em seguida, negou a fadiga e propôs troca. Causas: propostas recentes fora do contexto e fadiga inferida de RPE avulso.
- Depois (S02 duas vezes, S03, S05; 20 respostas): nenhuma contradição entre gatilhos; S03 (com alerta `high_effort`) propôs deload e S02 (sem alerta) não.
- Texto corrompido: 2 de 9 respostas do coach em `coach-v2`. O filtro (`coach/text-quality.ts`) pede a resposta de novo uma vez e, se repetir, usa o modo offline. Nas 20 respostas seguintes, 1 caiu para offline por esse motivo; em 5 repetições do mesmo caso não ocorreu. A origem (modelo ou kie.ai) não foi determinada.
- Pequenos erros de digitação com letras normais ("busar") passam pelo filtro.
- Custo médio: ~US$ 0,018 por resposta. Latência: 5–40 s; revisão semanal até 68 s.
