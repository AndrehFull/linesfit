# @linesfit/engine — notas do time Coach

## Lacunas/ambiguidades nos contratos (contornadas, contratos não editados)

1. **`swap_exercise` sem "todos os dias"**: o payload tem um único `dayKey`. `applyProposalToPlan` aceita `dayKey: '*'` (ou `'all'`) para trocar em todos os dias; `validateProposal` (LLM) exige um dayKey real do plano ativo.
2. **`Alert.dedupeKey`**: formato adotado `${kind}:${assunto}:${semanaISO}` (ex.: `stagnation:barbell-bench-press:2026-W52`, `recurring_pain:shoulder-barbell-bench-press:2026-W52`, `block_finished:<planId>:2026-W52`). Alertas sem exercício usam `all`. A API deve deduplicar por essa chave.
3. **`StatusSignal.value` da área `body`** = taxa semanal de peso em % (unit `%/sem`). O modo offline usa esse valor para decidir a direção da proposta `nutrition_target` (o `CoachContext` não traz o histórico de peso).
4. **`CheckIn.soreness`**: assumido 1 = sem dor muscular, 5 = muito dolorido (score de recuperação usa `6 − soreness`).
5. **Exercícios isométricos** (prancha, prancha lateral, suspensão, caminhada do fazendeiro): `PlanExercise` não tem campo de duração; reps = segundos (20–45) e `notes` explica.
6. **`adjustDayForCheckIn` não recebe a entrevista**: a troca por dor só usa alternativas disponíveis em *todos* os ambientes do exercício original (`alt.equipment ⊇ original.equipment`), garantindo compatibilidade de equipamento.
7. **`LlmResponse.provider`**: `openrouter` ou `openrouter:<upstream>` quando o OpenRouter informa o provedor real.
8. **`createMockLlm`**: uma entrada do script com `name: '__throw__'` (`MOCK_THROW`) faz a chamada rejeitar com `content` como mensagem (simula erro/timeout). O client retornado expõe `calls` para inspeção.
9. **Segurança – flag**: em `urgent/blocking` o agente chama `flagSafety` uma vez, com `rule` = ids das regras unidos por vírgula e `context` = primeiros 200 caracteres do texto.
10. **"Dor no peito" com contexto muscular** (supino, crucifixo, "dor muscular", "treinei peito") é rebaixada a `warning` (`chest_muscle_pain`), exceto se houver sinal cardíaco (braço esquerdo, irradiação, suor frio, falta de ar), que mantém `urgent`.
11. **`quase desmaiei`** é `warning` (tontura), não `urgent`.

## Decisões

- Plano: ~3 min por série (`MINUTES_PER_SET`), bloco de 6 semanas, deload = 60% das séries + nota de −10% carga, 1 semana. Volume semanal-alvo por músculo = base (10/14/18) × fator do músculo (braços 0,7, core/panturrilha 0,6, antebraço 0,4...).
- Progressão: o −5% é arredondado ao incremento do exercício (máx. 2,5 kg), ex.: 80 kg → 75 kg. RPE ausente conta como "ok" (≤ 8).
- Estagnação: ≥ 4 sessões com carga; melhor e1RM das 3 últimas ≤ melhor e1RM anterior, e as 3 sessões cobrem ≥ 14 dias desde a sessão de referência.
- Aderência: planejado = dias do plano × min(14, idade do plano)/7; só é avaliada com ≥ 2 treinos planejados. `low_adherence` só com plano ≥ 14 dias; `missed_workouts` = ≥ 5 dias sem treinar com plano ≥ 7 dias.
- Nutrição adaptativa: últimos 28 dias, ≥ 4 pesagens cobrindo ≥ 14 dias, ≥ 80% dos dias com ≥ 800 kcal registradas; Δpeso via regressão linear; resultado limitado a ±25% da fórmula. Piso de segurança de energia: max(TMB, 1500 H / 1200 M).
- Análise de foto: confiança por item limitada a `moderate`; geral = menor confiança dos itens; macros recalculados pela tabela quando o nome casa com um alimento (score ≥ 70) e há gramas.
- Agente: última iteração (quando `maxSteps` > 1) é feita sem ferramentas para forçar resposta; se ainda assim não houver texto → fallback offline com `error`. Propostas duplicadas (mesmo payload) na mesma execução são rejeitadas; o offline usa o mesmo conjunto de chaves, então um fallback após erro do LLM não duplica propostas já criadas. Offline cria no máx. 2 propostas por execução.

## Pendências / ideias

- Quadríceps com lesão no joelho: todos os exercícios de quadríceps do catálogo estressam o joelho, então o grupo fica sem exercício direto (explicado no rationale). Peito × ombro idem (dor recorrente no ombro em exercício de peito não gera proposta de troca, só orientação).
- Valores da tabela de alimentos são aproximações da TACO; revisar com nutricionista antes de produção.
- Regras de segurança são regex pt-BR: ampliar com casos reais (gírias, erros de digitação).
