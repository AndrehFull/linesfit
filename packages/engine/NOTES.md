# @linesfit/engine — notas do time Coach

## Lacunas/ambiguidades nos contratos (contornadas, contratos não editados)

1. **`swap_exercise` sem "todos os dias"**: o payload tem um único `dayKey`. `applyProposalToPlan` aceita `dayKey: '*'` (ou `'all'`) para trocar em todos os dias; `validateProposal` aceita `'*'` quando o exercício está em algum dia do plano (usado nas trocas por dor) e exige que o destino trabalhe o mesmo músculo (primário ou secundário).
2. **`Alert.dedupeKey`**: formato adotado `${kind}:${assunto}:${semanaISO}` (ex.: `stagnation:barbell-bench-press:2026-W52`, `recurring_pain:shoulder-barbell-bench-press:2026-W52`, `block_finished:<planId>:2026-W52`). Alertas sem exercício usam `all`. A API deve deduplicar por essa chave.
3. **`StatusSignal.value` da área `body`** = taxa semanal de peso em % (unit `%/sem`). O modo offline usa esse valor para decidir a direção da proposta `nutrition_target` (o `CoachContext` não traz o histórico de peso).
4. **`CheckIn.soreness`**: assumido 1 = sem dor muscular, 5 = muito dolorido (score de recuperação usa `6 − soreness`).
5. **Exercícios isométricos** (prancha, prancha lateral, suspensão, caminhada do fazendeiro): `PlanExercise` não tem campo de duração; reps = segundos (20–45) e `notes` explica.
6. **`adjustDayForCheckIn` não recebe a entrevista**: a troca por dor só usa alternativas disponíveis em *todos* os ambientes do exercício original (`alt.equipment ⊇ original.equipment`), garantindo compatibilidade de equipamento.
7. **`LlmResponse.provider`**: `kie`, `openrouter` ou `openrouter:<upstream>` quando o OpenRouter informa o provedor real.
8. **`createMockLlm`**: uma entrada do script com `name: '__throw__'` (`MOCK_THROW`) faz a chamada rejeitar com `content` como mensagem (simula erro/timeout). O client retornado expõe `calls` para inspeção.
9. **Segurança – flag**: em `urgent/blocking` o agente chama `flagSafety` uma vez, com `rule` = ids das regras unidos por vírgula e `context` = primeiros 200 caracteres do texto.
10. **"Dor no peito" com contexto muscular** (supino, crucifixo, "dor muscular", "treinei peito") é rebaixada a `warning` (`chest_muscle_pain`), exceto se houver sinal cardíaco (braço esquerdo, irradiação, suor frio, falta de ar), que mantém `urgent`.
11. **`quase desmaiei`** é `warning` (tontura), não `urgent`.

## Decisões

- Plano: ~3 min por série (`MINUTES_PER_SET`), bloco de 6 semanas, deload = 60% das séries + nota de −10% carga, 1 semana. Volume semanal-alvo por músculo = base (10/14/18) × fator do músculo (braços 0,7, core/panturrilha 0,6, antebraço 0,4...).
- Progressão: o −5% é arredondado ao incremento do exercício (máx. 2,5 kg), ex.: 80 kg → 75 kg; se o arredondamento anular o corte, desce 1 incremento (12 kg → 10 kg). RPE ausente conta como "ok" (≤ 8). Ao subir carga, `repTarget` = reps estimadas na carga nova (Epley, 2 em reserva) em vez do mínimo da faixa.
- `suggestLoads(planExercises, workouts, now = new Date())`: 3º parâmetro opcional (assinatura do `EngineApi` intacta). Pausa ≥ 14 dias sem o exercício → −10% (≥ 28: −20%; ≥ 56: −30%). A API chama com 2 args e usa o relógio real; testes passam `now`.
- Estagnação (`coach-v2`): "recorde" = melhor série (carga × reps, Epley sem teto) maior que todas as anteriores OU, na mesma carga do recorde, ≥ 2 reps a mais no total. Alerta quando há ≥ 3 sessões e ≥ 14 dias desde o último recorde, e a última sessão tem ≤ 14 dias. Máx. 3 alertas (exercícios principais primeiro). Não alerta em deload nem com objetivo `fat_loss`.
- Aderência: planejado = dias do plano × min(14, idade do plano)/7; só é avaliada com ≥ 2 treinos planejados. `low_adherence` só com plano ≥ 14 dias **e treinos nas duas semanas** (0 treino numa semana = pausa, não "plano grande demais"); `missed_workouts` = ≥ 5 dias sem treinar com plano ≥ 7 dias.
- `high_effort`: média de RPE das 2 semanas ≥ 9 com ambas ≥ 8,5, ou queda de e1RM > 5% contando só exercícios com ≥ 2 sessões recentes e sem pausa ≥ 10 dias nas últimas 6 semanas.
- `weight_off_target`: taxa fora da faixa por ≥ 0,15 %/sem, usando regressão das pesagens dos últimos 21 dias (`recentWeightRate`, ≥ 5 pesagens em ≥ 14 dias) quando disponível — a EMA de 28 dias atrasa platôs.
- Offline: prioridade das propostas = dor → fadiga (deload) → aderência (reduce_days para ceil(aderência × dias), mín. 2) → fim de bloco → peso → estagnação. Fadiga/aderência/fim de bloco/pausa suprimem trocas por estagnação; reduce_days suprime new_block. `nutrition_target`: só se a média registrada está na meta (senão orienta comportamento), ajuste = 50% do gap teórico, 100–300 kcal, nunca abaixo de `energyFloorKcal`, e não propõe cortes < 100 kcal.
- Nutrição adaptativa: últimos 28 dias, ≥ 4 pesagens cobrindo ≥ 14 dias, ≥ 80% dos dias com ≥ 800 kcal registradas; Δpeso via regressão linear; resultado limitado a ±25% da fórmula. Piso de segurança de energia: max(TMB, 1500 H / 1200 M).
- Análise de foto: confiança por item limitada a `moderate`; geral = menor confiança dos itens; macros recalculados pela tabela quando o nome casa com um alimento (score ≥ 70) e há gramas.
- Agente: última iteração (quando `maxSteps` > 1) é feita sem ferramentas para forçar resposta; se ainda assim não houver texto → fallback offline com `error`. Propostas duplicadas (mesmo payload) na mesma execução são rejeitadas; o offline usa o mesmo conjunto de chaves, então um fallback após erro do LLM não duplica propostas já criadas. Offline cria no máx. 2 propostas por execução.

## Pendências / ideias

- Cenários de avaliação: `test/scenarios/` (gerador + 10 cenários + snapshot `__snapshots__/coach-scenarios.md`); relatório em `docs/09-avaliacao-coach.md`; avaliação LLM opcional `npm run eval:llm -w @linesfit/engine`.
- Quadríceps com lesão no joelho: todos os exercícios de quadríceps do catálogo estressam o joelho, então o grupo fica sem exercício direto (explicado no rationale). Peito × ombro idem: na dor recorrente no ombro o coach troca o que tem alternativa (puxada → remada, tríceps francês → testa) e, para supino/desenvolvimento, orienta carga sem dor (≤ 3/10).
- Valores da tabela de alimentos são aproximações da TACO; revisar com nutricionista antes de produção.
- Regras de segurança são regex pt-BR: ampliar com casos reais (gírias, erros de digitação).
