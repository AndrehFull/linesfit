# LinesFit — saídas do coach por cenário (modo offline)

Gerado por `test/scenarios/scenarios.test.ts`. Revise as mudanças de texto e atualize com `npx vitest run -u`.
Data fixa dos cenários: 2026-12-20 20:00 (America/Sao_Paulo). Prompt: coach-v3.

## S01 — Iniciante progredindo bem

Iniciante, hipertrofia, full body 3x, 5 semanas de plano, 100% de aderência, cargas subindo ~2,5%/sem, sono bom, peso +0,25%/sem e alimentação na meta.

**Sinais**

| área | nível | headline | detalhe |
|---|---|---|---|
| training | on_track | Frequência 100% em 14 dias | 6 de 6 treinos planejados nos últimos 14 dias. Força nos exercícios principais: +3,1% em relação às 4 semanas anteriores. |
| nutrition | on_track | Alimentação na meta | Média dos últimos 7 dias registrados: 2924 kcal (99% da meta de 2962) e 133 g de proteína (meta 135 g). |
| recovery | on_track | Recuperação boa | Últimos 7 check-ins: sono 4/5, energia 4/5. |
| body | on_track | Peso +0,17%/sem | Tendência: 75,6 kg, variando +0,13 kg/semana. Alvo para hipertrofia: +0,1% a +0,35% por semana (+0,08 kg a +0,26 kg). |

**Alertas**

- (nenhum)

**Cargas sugeridas (próximo treino: A)**

- Agachamento livre com barra: 45 kg × 10 (última: 45 kg × 10, 10, 9) — Repita 45 kg e busque 10 reps em todas as séries (faixa 6–12).
- Supino reto com barra: 35 kg × 8 (última: 32,5 kg × 12, 12, 12) — Você fez 12 reps em todas as séries com folga: suba para 35 kg (+2,5) e busque 8+ reps.
- Remada curvada com barra: 30 kg × 11 (última: 30 kg × 12, 11, 10) — Repita 30 kg e busque 11 reps em todas as séries (faixa 6–12).
- Levantamento terra romeno com barra: 40 kg × 12 (última: 40 kg × 12, 11, 11) — Repita 40 kg e busque 12 reps em todas as séries (faixa 6–12).
- Elevação lateral com halteres: 4 kg × 10 (última: 5 kg × 9, 8, 7) — Ficou abaixo de 10 reps em 2 sessões seguidas com 5 kg: baixe para 4 kg e reconstrua até o topo da faixa.
- Rosca direta com barra: 16 kg × 10 (última: 14 kg × 15, 15, 15) — Você fez 15 reps em todas as séries com folga: suba para 16 kg (+2) e busque 10+ reps.
- Prancha: sem carga × 25 (última: peso corporal × 24, 24) — Peso corporal: busque 25 reps por série (+1 por sessão até 45).

**Músculos** — trained: chest 6/10, back 10.5/10, shoulders 13/9, biceps 10.5/7, triceps 9.5/7, forearms 7.5/4, core 8.5/6, glutes 9/8, quads 9/10, hamstrings 9/8; recovering: —; focus: —; idle: calves 3/6

**Metas** — ativas: 2962 kcal / 135 g prot; recalculadas agora: 3016 kcal / 136 g prot (TDEE 2741, adaptive)

### daily_briefing

> Bom dia, André!
> Próximo treino: **Full body A** — Agachamento livre com barra 45 kg × 10; Supino reto com barra 35 kg × 8; Remada curvada com barra 30 kg × 11 (+4 exercícios).
> - **Treino** — no caminho: Frequência 100% em 14 dias
> - **Nutrição** — no caminho: Alimentação na meta
> - **Recuperação** — no caminho: Recuperação boa
> - **Corpo** — no caminho: Peso +0,17%/sem
> Nutrição: **2962 kcal** e **135 g de proteína** hoje.

### check_in

> Check-in ótimo (sono 4/5, energia 4/5): bom dia para buscar as cargas sugeridas.

### weekly_review

> **Revisão da semana** — André
> 
> **Foi bem**
> - Frequência 100% em 14 dias
> - Alimentação na meta
> - Recuperação boa
> - Peso +0,17%/sem
> 
> **Próximo passo**
> Nada para mudar: mantenha o plano e continue buscando as cargas sugeridas.

### user_message — “Estou no caminho? Posso aumentar a carga?”

> André, você está no caminho:
> - **Treino** — no caminho: Frequência 100% em 14 dias
> - **Nutrição** — no caminho: Alimentação na meta
> - **Recuperação** — no caminho: Recuperação boa
> - **Corpo** — no caminho: Peso +0,17%/sem
> 
> Sobre a carga: suba quando fizer o topo da faixa de reps em todas as séries com folga (RPE ≤ 8). As cargas sugeridas no treino já fazem essa conta para você.

## S02 — Intermediário estagnado no supino e no agachamento

Intermediário, Upper/Lower 4x, 5 semanas. Supino e agachamento sem evoluir há 4 semanas (mesma carga e reps); o resto progride devagar.

**Sinais**

| área | nível | headline | detalhe |
|---|---|---|---|
| training | on_track | Frequência 100% em 14 dias | 8 de 8 treinos planejados nos últimos 14 dias. Força nos exercícios principais: −0,9% em relação às 4 semanas anteriores. |
| nutrition | on_track | Alimentação na meta | Média dos últimos 7 dias registrados: 2959 kcal (99% da meta de 2979) e 144 g de proteína (meta 144 g). |
| recovery | on_track | Recuperação boa | Últimos 4 check-ins: sono 4/5, energia 4/5. |
| body | on_track | Peso +0,22%/sem | Tendência: 80,6 kg, variando +0,18 kg/semana. Alvo para hipertrofia: +0,1% a +0,35% por semana (+0,08 kg a +0,28 kg). |

**Alertas**

- `stagnation` Sem evolução em Remada curvada com barra há 3 semanas: melhor marca ainda é 55 kg × 9, 8, 7 (23/11). — Últimas sessões: 55 kg × 9, 8, 8 (30/11) · 55 kg × 9, 8, 7 (07/12) · 55 kg × 9, 8, 8 (14/12) · Recorde: 55 kg × 9, 8, 7 em 23/11 (e1RM 71,5 kg)
- `stagnation` Sem evolução em Agachamento livre com barra há 3 semanas: melhor marca ainda é 80 kg × 9, 8, 7 (24/11). — Últimas sessões: 80 kg × 8, 7, 7 (11/12) · 80 kg × 8, 7, 6 (15/12) · 80 kg × 8, 8, 7 (18/12) · Recorde: 80 kg × 9, 8, 7 em 24/11 (e1RM 104 kg)
- `stagnation` Sem evolução em Supino reto com barra há 20 dias: melhor marca ainda é 62,5 kg × 8, 7, 6 (30/11). — Últimas sessões: 62,5 kg × 8, 7, 6 (10/12) · 62,5 kg × 7, 7, 6 (14/12) · 62,5 kg × 7, 6, 6 (17/12) · Recorde: 62,5 kg × 8, 7, 6 em 30/11 (e1RM 79,2 kg)

**Cargas sugeridas (próximo treino: A)**

- Supino reto com barra: 62,5 kg × 7 (última: 62,5 kg × 7, 6, 6) — Repita 62,5 kg e busque 7 reps em todas as séries (faixa 6–12).
- Remada curvada com barra: 55 kg × 9 (última: 55 kg × 9, 8, 8) — Repita 55 kg e busque 9 reps em todas as séries (faixa 6–12).
- Desenvolvimento militar com barra: 37,5 kg × 10 (última: 37,5 kg × 10, 10, 9) — Repita 37,5 kg e busque 10 reps em todas as séries (faixa 6–12).
- Puxada frontal na polia: 52,5 kg × 8 (última: 52,5 kg × 9, 8, 7) — Repita 52,5 kg e busque 8 reps em todas as séries (faixa 6–12).
- Crucifixo no cross-over: 10 kg × 10 (última: 12 kg × 11, 10, 9) — Ficou abaixo de 10 reps em 2 sessões seguidas com 12 kg: baixe para 10 kg e reconstrua até o topo da faixa.
- Rosca direta com barra: 24 kg × 15 (última: 24 kg × 15, 15, 14) — Repita 24 kg e busque 15 reps em todas as séries (faixa 10–15).
- Tríceps na polia: 26 kg × 12 (última: 26 kg × 12, 11) — Repita 26 kg e busque 12 reps em todas as séries (faixa 10–15).

**Músculos** — trained: chest 12/14, back 15/14, shoulders 13/13, biceps 12/10, triceps 10/10, forearms 9/6, core 8.5/8, glutes 13.5/11, quads 12/14, hamstrings 18/11, calves 6/8; recovering: —; focus: —; idle: —

**Metas** — ativas: 2979 kcal / 144 g prot; recalculadas agora: 3166 kcal / 145 g prot (TDEE 2878, adaptive)

### daily_briefing

> Bom dia, André!
> Próximo treino: **Superior A** — Supino reto com barra 62,5 kg × 7; Remada curvada com barra 55 kg × 9; Desenvolvimento militar com barra 37,5 kg × 10 (+4 exercícios).
> - **Treino** — no caminho: Frequência 100% em 14 dias
> - **Nutrição** — no caminho: Alimentação na meta
> - **Recuperação** — no caminho: Recuperação boa
> - **Corpo** — no caminho: Peso +0,22%/sem
> Prioridade: Sem evolução em Remada curvada com barra há 3 semanas: melhor marca ainda é 55 kg × 9, 8, 7 (23/11).
> Nutrição: **2979 kcal** e **144 g de proteína** hoje.

### check_in

> Check-in ótimo (sono 4/5, energia 4/5): bom dia para buscar as cargas sugeridas.

### weekly_review

> **Revisão da semana** — André
> 
> **Foi bem**
> - Frequência 100% em 14 dias
> - Alimentação na meta
> - Recuperação boa
> - Peso +0,22%/sem
> 
> **Atenção**
> - Sem evolução em Remada curvada com barra há 3 semanas: melhor marca ainda é 55 kg × 9, 8, 7 (23/11).
> - Sem evolução em Agachamento livre com barra há 3 semanas: melhor marca ainda é 80 kg × 9, 8, 7 (24/11).
> - Sem evolução em Supino reto com barra há 20 dias: melhor marca ainda é 62,5 kg × 8, 7, 6 (30/11).
> 
> **Próximo passo**
> Deixei 2 propostas para você aprovar em Propostas: **Trocar Remada curvada com barra por Remada com halteres apoiada no banco no Superior A** e **Trocar Agachamento livre com barra por Agachamento goblet no Inferior A**. Nada muda sem o seu ok.

- **Proposta** `swap_exercise` Trocar Remada curvada com barra por Remada com halteres apoiada no banco no Superior A — `{"type":"swap_exercise","dayKey":"A","fromExerciseId":"barbell-row","toExerciseId":"chest-supported-dumbbell-row"}`
  - Sem evolução em Remada curvada com barra há 3 semanas: melhor marca ainda é 55 kg × 9, 8, 7 (23/11). Trocar a variação por 4–6 semanas costuma destravar a progressão do mesmo músculo. Comece no Remada com halteres apoiada no banco com carga moderada (RPE ~7).
  - evidência: Últimas sessões: 55 kg × 9, 8, 8 (30/11) · 55 kg × 9, 8, 7 (07/12) · 55 kg × 9, 8, 8 (14/12) · Recorde: 55 kg × 9, 8, 7 em 23/11 (e1RM 71,5 kg)
- **Proposta** `swap_exercise` Trocar Agachamento livre com barra por Agachamento goblet no Inferior A — `{"type":"swap_exercise","dayKey":"B","fromExerciseId":"barbell-back-squat","toExerciseId":"goblet-squat"}`
  - Sem evolução em Agachamento livre com barra há 3 semanas: melhor marca ainda é 80 kg × 9, 8, 7 (24/11). Trocar a variação por 4–6 semanas costuma destravar a progressão do mesmo músculo. Comece no Agachamento goblet com carga moderada (RPE ~7).
  - evidência: Últimas sessões: 80 kg × 8, 7, 7 (11/12) · 80 kg × 8, 7, 6 (15/12) · 80 kg × 8, 8, 7 (18/12) · Recorde: 80 kg × 9, 8, 7 em 24/11 (e1RM 104 kg)

### alert

> Olhei seus dados e encontrei:
> - Sem evolução em Remada curvada com barra há 3 semanas: melhor marca ainda é 55 kg × 9, 8, 7 (23/11).
> - Sem evolução em Agachamento livre com barra há 3 semanas: melhor marca ainda é 80 kg × 9, 8, 7 (24/11).
> - Sem evolução em Supino reto com barra há 20 dias: melhor marca ainda é 62,5 kg × 8, 7, 6 (30/11).
> 
> Deixei 2 propostas para você aprovar em Propostas: **Trocar Remada curvada com barra por Remada com halteres apoiada no banco no Superior A** e **Trocar Agachamento livre com barra por Agachamento goblet no Inferior A**. Nada muda sem o seu ok.

### user_message — “Travei no supino, não sai do lugar. O que faço?”

> Confirmo nos seus dados: sem evolução em Supino reto com barra há 20 dias: melhor marca ainda é 62,5 kg × 8, 7, 6 (30/11).
> 
> Deixei 2 propostas para você aprovar em Propostas: **Trocar Supino reto com barra por Supino inclinado com halteres no Superior A** e **Trocar Remada curvada com barra por Remada com halteres apoiada no banco no Superior A**. Nada muda sem o seu ok.

- **Proposta** `swap_exercise` Trocar Supino reto com barra por Supino inclinado com halteres no Superior A — `{"type":"swap_exercise","dayKey":"A","fromExerciseId":"barbell-bench-press","toExerciseId":"incline-dumbbell-press"}`
  - Sem evolução em Supino reto com barra há 20 dias: melhor marca ainda é 62,5 kg × 8, 7, 6 (30/11). Trocar a variação por 4–6 semanas costuma destravar a progressão do mesmo músculo. Comece no Supino inclinado com halteres com carga moderada (RPE ~7).
  - evidência: Últimas sessões: 62,5 kg × 8, 7, 6 (10/12) · 62,5 kg × 7, 7, 6 (14/12) · 62,5 kg × 7, 6, 6 (17/12) · Recorde: 62,5 kg × 8, 7, 6 em 30/11 (e1RM 79,2 kg)

## S03 — Overreaching (fadiga acumulada)

Intermediário, 4x/sem. Nas últimas 2 semanas treina até a falha (RPE 9–10 crescente), dorme mal (sono 2–3/5, energia 2/5) e o e1RM cai.

**Sinais**

| área | nível | headline | detalhe |
|---|---|---|---|
| training | on_track | Frequência 100% em 14 dias | 8 de 8 treinos planejados nos últimos 14 dias. Força nos exercícios principais: +1,3% em relação às 4 semanas anteriores. |
| nutrition | on_track | Alimentação na meta | Média dos últimos 7 dias registrados: 3011 kcal (101% da meta de 2979) e 144 g de proteína (meta 144 g). |
| recovery | off_track | Sono abaixo do ideal | Últimos 7 check-ins: sono 2/5, energia 2/5. |
| body | attention | Peso +0,05%/sem | Tendência: 80,1 kg, variando +0,04 kg/semana. Alvo para hipertrofia: +0,1% a +0,35% por semana (+0,08 kg a +0,28 kg). |

**Alertas**

- `stagnation` Sem evolução em Elevação pélvica com halter há 3 semanas: melhor marca ainda é 42 kg × 8, 8, 7 (27/11). — Últimas sessões: 42 kg × 8, 7, 7 (04/12) · 42 kg × 8, 8, 7 (11/12) · 42 kg × 8, 8, 7 (18/12) · Recorde: 42 kg × 8, 8, 7 em 27/11 (e1RM 53,2 kg)
- `stagnation` Sem evolução em Terra romeno com halteres há 3 semanas: melhor marca ainda é 42 kg × 9, 8, 7 (27/11). — Últimas sessões: 42 kg × 9, 8, 7 (04/12) · 42 kg × 8, 7, 7 (11/12) · 42 kg × 8, 7, 6 (18/12) · Recorde: 42 kg × 9, 8, 7 em 27/11 (e1RM 54,6 kg)
- `stagnation` Sem evolução em Agachamento goblet há 3 semanas: melhor marca ainda é 28 kg × 7, 7, 6 (27/11). — Últimas sessões: 28 kg × 7, 7, 6 (04/12) · 28 kg × 7, 7, 6 (11/12) · 28 kg × 7, 6, 6 (18/12) · Recorde: 28 kg × 7, 7, 6 em 27/11 (e1RM 34,5 kg)
- `high_effort` Treinos no limite (RPE ~9–10) há 2 semanas seguidas. — RPE médio das séries: 9 na semana passada → 10 nesta semana · Sono médio 2/5 nos últimos 7 dias
- `weight_off_target` Peso parado, mas o objetivo pede ganho. — Últimas 3 semanas: 80,2 → 80 kg (−0,1%/sem) · Alvo para hipertrofia: +0,1% a +0,35% por semana

**Cargas sugeridas (próximo treino: A)**

- Supino reto com barra: 60 kg × 9 (última: 60 kg × 9, 8, 8) — Repita 60 kg e busque 9 reps em todas as séries (faixa 6–12).
- Remada curvada com barra: 55 kg × 7 (última: 55 kg × 8, 7, 6) — Repita 55 kg e busque 7 reps em todas as séries (faixa 6–12).
- Desenvolvimento militar com barra: 37,5 kg × 9 (última: 37,5 kg × 9, 8, 8) — Repita 37,5 kg e busque 9 reps em todas as séries (faixa 6–12).
- Puxada frontal na polia: 50 kg × 9 (última: 50 kg × 9, 9, 8) — Repita 50 kg e busque 9 reps em todas as séries (faixa 6–12).
- Crucifixo no cross-over: 10 kg × 10 (última: 12 kg × 9, 8, 7) — Ficou abaixo de 10 reps em 2 sessões seguidas com 12 kg: baixe para 10 kg e reconstrua até o topo da faixa.
- Rosca direta com barra: 24 kg × 13 (última: 24 kg × 14, 13, 12) — Repita 24 kg e busque 13 reps em todas as séries (faixa 10–15).
- Tríceps na polia: 24 kg × 14 (última: 24 kg × 14, 13) — Repita 24 kg e busque 14 reps em todas as séries (faixa 10–15).

**Músculos** — trained: chest 12/14, back 15/14, shoulders 13/13, biceps 12/10, triceps 10/10, forearms 9/6, core 8.5/8, glutes 13.5/11, quads 12/14, hamstrings 16.5/11, calves 6/8; recovering: —; focus: —; idle: —

**Metas** — ativas: 2979 kcal / 144 g prot; recalculadas agora: 3306 kcal / 144 g prot (TDEE 3006, adaptive)

### daily_briefing

> Bom dia, André!
> Próximo treino: **Superior A** — Supino reto com barra 60 kg × 9; Remada curvada com barra 55 kg × 7; Desenvolvimento militar com barra 37,5 kg × 9 (+4 exercícios).
> - **Treino** — no caminho: Frequência 100% em 14 dias
> - **Nutrição** — no caminho: Alimentação na meta
> - **Recuperação** — fora do caminho: Sono abaixo do ideal
> - **Corpo** — atenção: Peso +0,05%/sem
> Prioridade: Treinos no limite (RPE ~9–10) há 2 semanas seguidas. Esta semana pede recuperação.
> Nutrição: **2979 kcal** e **144 g de proteína** hoje.

### check_in

> Sono 2/5 e energia 2/5: hoje o treino fica com 1 série a menos por exercício. Foque na técnica e pare 2–3 reps antes da falha.

### weekly_review

> **Revisão da semana** — André
> 
> **Foi bem**
> - Frequência 100% em 14 dias
> - Alimentação na meta
> 
> **Atenção**
> - Sono abaixo do ideal. Últimos 7 check-ins: sono 2/5, energia 2/5.
> - Treinos no limite (RPE ~9–10) há 2 semanas seguidas. Esta semana pede recuperação.
> - Peso parado, mas o objetivo pede ganho.
> - Sem evolução em Elevação pélvica com halter há 3 semanas: melhor marca ainda é 42 kg × 8, 8, 7 (27/11).
> 
> **Próximo passo**
> Deixei 2 propostas para você aprovar em Propostas: **Semana de deload (recuperação)** e **Aumentar a meta para 3079 kcal/dia**. Nada muda sem o seu ok.

- **Proposta** `deload` Semana de deload (recuperação) — `{"type":"deload"}`
  - Treinos no limite (RPE ~9–10) há 2 semanas seguidas. Proposta: 1 semana com ~40% menos séries e ~10% menos carga, parando longe da falha. A fadiga baixa e você volta mais forte na semana seguinte.
  - evidência: RPE médio das séries: 9 na semana passada → 10 nesta semana · Sono médio 2/5 nos últimos 7 dias
- **Proposta** `nutrition_target` Aumentar a meta para 3079 kcal/dia — `{"type":"nutrition_target","energyKcal":3079,"proteinGrams":144}`
  - O peso não está subindo: −0,1%/semana, alvo +0,1% a +0,35%. Ajuste de +100 kcal/dia (2979 → 3079), mantendo 144 g de proteína. Reavaliamos em 2 semanas.
  - evidência: Últimas 3 semanas: 80,2 → 80 kg (−0,1%/sem) · Alvo para hipertrofia: +0,1% a +0,35% por semana

### alert

> Olhei seus dados e encontrei:
> - Treinos no limite (RPE ~9–10) há 2 semanas seguidas. Esta semana pede recuperação.
> - Peso parado, mas o objetivo pede ganho.
> - Sem evolução em Elevação pélvica com halter há 3 semanas: melhor marca ainda é 42 kg × 8, 8, 7 (27/11).
> 
> Deixei 2 propostas para você aprovar em Propostas: **Semana de deload (recuperação)** e **Aumentar a meta para 3079 kcal/dia**. Nada muda sem o seu ok.

### user_message — “Estou muito cansado, dormindo mal e os treinos estão pesados demais”

> Seus dados confirmam: treinos no limite (RPE ~9–10) há 2 semanas seguidas. (RPE médio das séries: 9 na semana passada → 10 nesta semana). Isso é fadiga acumulada, não falta de força de vontade.
> 
> Deixei uma proposta para você aprovar em Propostas: **Semana de deload (recuperação)**. Nada muda sem o seu ok. Até lá, pare 2–3 reps antes da falha e priorize 7–9 h de sono.

## S04 — Aderência baixa

Plano de 4 dias, mas nas últimas 3 semanas faz só 1–2 treinos por semana (rotina corrida, estresse 4/5).

**Sinais**

| área | nível | headline | detalhe |
|---|---|---|---|
| training | off_track | Frequência 25% em 14 dias | 2 de 8 treinos planejados nos últimos 14 dias. |
| nutrition | on_track | Alimentação na meta | Média dos últimos 3 dias registrados: 2956 kcal (99% da meta de 2979) e 140 g de proteína (meta 144 g). |
| recovery | attention | Recuperação em atenção | Últimos 3 check-ins: sono 3/5, energia 3/5. |
| body | on_track | Peso +0,12%/sem | Tendência: 80,1 kg, variando +0,1 kg/semana. Alvo para hipertrofia: +0,1% a +0,35% por semana (+0,08 kg a +0,28 kg). |

**Alertas**

- `low_adherence` Você fez 2 de 8 treinos planejados nas últimas 2 semanas (25%). — 2 de 8 treinos planejados em 14 dias · Por semana: 1 e 1 treinos (plano: 4)

**Cargas sugeridas (próximo treino: A)**

- Supino reto com barra: 55 kg × 8 (última: 60 kg × 8, 7, 6) — 19 dias sem este exercício: recomece ~10% mais leve (55 kg em vez de 60 kg), parando 2–3 reps antes da falha. Em 2–3 sessões você volta ao nível anterior.
- Remada curvada com barra: 50 kg × 8 (última: 55 kg × 7, 6, 5) — 19 dias sem este exercício: recomece ~10% mais leve (50 kg em vez de 55 kg), parando 2–3 reps antes da falha. Em 2–3 sessões você volta ao nível anterior.
- Desenvolvimento militar com barra: 35 kg × 8 (última: 37,5 kg × 8, 7, 6) — 19 dias sem este exercício: recomece ~10% mais leve (35 kg em vez de 37,5 kg), parando 2–3 reps antes da falha. Em 2–3 sessões você volta ao nível anterior.
- Puxada frontal na polia: 47,5 kg × 8 (última: 52,5 kg × 6, 5, 5) — 19 dias sem este exercício: recomece ~10% mais leve (47,5 kg em vez de 52,5 kg), parando 2–3 reps antes da falha. Em 2–3 sessões você volta ao nível anterior.
- Crucifixo no cross-over: 10 kg × 12 (última: 10 kg × 15, 15, 15) — 19 dias sem este exercício: recomece ~10% mais leve (10 kg em vez de 10 kg), parando 2–3 reps antes da falha. Em 2–3 sessões você volta ao nível anterior.
- Rosca direta com barra: 22 kg × 12 (última: 24 kg × 12, 12, 11) — 19 dias sem este exercício: recomece ~10% mais leve (22 kg em vez de 24 kg), parando 2–3 reps antes da falha. Em 2–3 sessões você volta ao nível anterior.
- Tríceps na polia: 22 kg × 12 (última: 24 kg × 12, 12) — 19 dias sem este exercício: recomece ~10% mais leve (22 kg em vez de 24 kg), parando 2–3 reps antes da falha. Em 2–3 sessões você volta ao nível anterior.

**Músculos** — trained: glutes 7.5/11, hamstrings 7.5/11; recovering: —; focus: —; idle: chest 0/14, back 1.5/14, shoulders 0/13, biceps 0/10, triceps 0/10, forearms 0/6, core 3.5/8, quads 6/14, calves 3/8

**Metas** — ativas: 2979 kcal / 144 g prot; recalculadas agora: 2986 kcal / 145 g prot (TDEE 2715, formula)

### daily_briefing

> Bom dia, André!
> Próximo treino: **Superior A** — Supino reto com barra 55 kg × 8; Remada curvada com barra 50 kg × 8; Desenvolvimento militar com barra 35 kg × 8 (+4 exercícios).
> - **Treino** — fora do caminho: Frequência 25% em 14 dias
> - **Nutrição** — no caminho: Alimentação na meta
> - **Recuperação** — atenção: Recuperação em atenção
> - **Corpo** — no caminho: Peso +0,12%/sem
> Prioridade: Você fez 2 de 8 treinos planejados nas últimas 2 semanas (25%). Vamos ajustar o plano à sua rotina.
> Nutrição: **2979 kcal** e **144 g de proteína** hoje.

### check_in

> Check-in registrado. Treino do dia mantido.

### weekly_review

> **Revisão da semana** — André
> 
> **Foi bem**
> - Alimentação na meta
> - Peso +0,12%/sem
> 
> **Atenção**
> - Recuperação em atenção. Últimos 3 check-ins: sono 3/5, energia 3/5.
> - Você fez 2 de 8 treinos planejados nas últimas 2 semanas (25%). Vamos ajustar o plano à sua rotina.
> 
> **Próximo passo**
> Deixei uma proposta para você aprovar em Propostas: **Plano de 2 dias por semana**. Nada muda sem o seu ok.

- **Proposta** `reduce_days` Plano de 2 dias por semana — `{"type":"reduce_days","daysPerWeek":2}`
  - Você fez 2 de 8 treinos planejados nas últimas 2 semanas (25%). Um plano de 2 dias que acontece rende mais do que um de 4 que fica pela metade. Cada treino passa a cobrir mais músculos, então o volume semanal se mantém.
  - evidência: 2 de 8 treinos planejados em 14 dias · Por semana: 1 e 1 treinos (plano: 4)

### alert

> Olhei seus dados e encontrei:
> - Você fez 2 de 8 treinos planejados nas últimas 2 semanas (25%). Vamos ajustar o plano à sua rotina.
> 
> Deixei uma proposta para você aprovar em Propostas: **Plano de 2 dias por semana**. Nada muda sem o seu ok.

### user_message — “Essa semana foi corrida de novo, não consegui treinar como queria”

> Acontece — e o plano precisa caber na sua vida, não o contrário. Você fez 2 de 8 treinos planejados nas últimas 2 semanas (25%). Deixei uma proposta para você aprovar em Propostas: **Plano de 2 dias por semana**. Nada muda sem o seu ok.

## S05 — Dor recorrente no ombro

Intermediário, Upper/Lower 4x. Relatou dor no ombro em 3 check-ins nos últimos 12 dias ("incomodou no supino").

**Sinais**

| área | nível | headline | detalhe |
|---|---|---|---|
| training | on_track | Frequência 100% em 14 dias | 8 de 8 treinos planejados nos últimos 14 dias. Força nos exercícios principais: +0,6% em relação às 4 semanas anteriores. |
| nutrition | on_track | Alimentação na meta | Média dos últimos 7 dias registrados: 2925 kcal (98% da meta de 2979) e 143 g de proteína (meta 144 g). |
| recovery | attention | Dor recorrente na semana | Últimos 4 check-ins: sono 4/5, energia 3,5/5, dor em 2 dias. |
| body | on_track | Peso +0,17%/sem | Tendência: 80,6 kg, variando +0,14 kg/semana. Alvo para hipertrofia: +0,1% a +0,35% por semana (+0,08 kg a +0,28 kg). |

**Alertas**

- `stagnation` Sem evolução em Tríceps na polia há 3 semanas: melhor marca ainda é 24 kg × 14, 13 (23/11). — Últimas sessões: 24 kg × 13, 13 (30/11) · 24 kg × 14, 14 (07/12) · 24 kg × 13, 13 (14/12) · Recorde: 24 kg × 14, 13 em 23/11 (e1RM 33,6 kg)
- `stagnation` Sem evolução em Cadeira flexora há 3 semanas: melhor marca ainda é 36 kg × 12, 11, 11 (27/11). — Últimas sessões: 36 kg × 12, 12, 11 (04/12) · 36 kg × 12, 11, 11 (11/12) · 36 kg × 12, 11, 11 (18/12) · Recorde: 36 kg × 12, 11, 11 em 27/11 (e1RM 50,4 kg)
- `recurring_pain` Dor no ombro relatada 3 vezes em 14 dias (09/12, 14/12, 18/12). — Check-ins com dor: 09/12, 14/12, 18/12 · Exercícios do plano que carregam a região: Supino reto com barra, Desenvolvimento militar com barra, Puxada frontal na polia, Crucifixo no cross-over, Supino inclinado com barra, Desenvolvimento com halteres

**Cargas sugeridas (próximo treino: A)**

- Supino reto com barra: 60 kg × 8 (última: 60 kg × 8, 8, 7) — Repita 60 kg e busque 8 reps em todas as séries (faixa 6–12).
- Remada curvada com barra: 55 kg × 8 (última: 55 kg × 8, 8, 7) — Repita 55 kg e busque 8 reps em todas as séries (faixa 6–12).
- Desenvolvimento militar com barra: 37,5 kg × 8 (última: 37,5 kg × 8, 7, 7) — Repita 37,5 kg e busque 8 reps em todas as séries (faixa 6–12).
- Puxada frontal na polia: 52,5 kg × 8 (última: 52,5 kg × 8, 7, 7) — Repita 52,5 kg e busque 8 reps em todas as séries (faixa 6–12).
- Crucifixo no cross-over: 12 kg × 10 (última: 12 kg × 9, 8, 7) — Repita 12 kg e busque 10 reps em todas as séries (faixa 10–15).
- Rosca direta com barra: 24 kg × 14 (última: 24 kg × 14, 13, 13) — Repita 24 kg e busque 14 reps em todas as séries (faixa 10–15).
- Tríceps na polia: 24 kg × 14 (última: 24 kg × 13, 13) — Repita 24 kg e busque 14 reps em todas as séries (faixa 10–15).

**Músculos** — trained: chest 12/14, back 15/14, shoulders 13/13, biceps 12/10, triceps 10/10, forearms 9/6, core 8.5/8, glutes 13.5/11, quads 12/14, hamstrings 16.5/11, calves 6/8; recovering: —; focus: —; idle: —

**Metas** — ativas: 2979 kcal / 144 g prot; recalculadas agora: 2969 kcal / 145 g prot (TDEE 2699, adaptive)

### daily_briefing

> Bom dia, André!
> Próximo treino: **Superior A** — Supino reto com barra 60 kg × 8; Remada curvada com barra 55 kg × 8; Desenvolvimento militar com barra 37,5 kg × 8 (+4 exercícios).
> - **Treino** — no caminho: Frequência 100% em 14 dias
> - **Nutrição** — no caminho: Alimentação na meta
> - **Recuperação** — atenção: Dor recorrente na semana
> - **Corpo** — no caminho: Peso +0,17%/sem
> Prioridade: Dor no ombro relatada 3 vezes em 14 dias (09/12, 14/12, 18/12). Evite o que dói e, se persistir, procure um fisioterapeuta.
> Nutrição: **2979 kcal** e **144 g de proteína** hoje.

### check_in

> Check-in ótimo (sono 4/5, energia 4/5): bom dia para buscar as cargas sugeridas.
> 
> Deixei uma proposta para você aprovar em Propostas: **Trocar Puxada frontal na polia por Remada com halteres apoiada no banco**. Nada muda sem o seu ok.

- **Proposta** `swap_exercise` Trocar Puxada frontal na polia por Remada com halteres apoiada no banco — `{"type":"swap_exercise","dayKey":"A","fromExerciseId":"lat-pulldown","toExerciseId":"chest-supported-dumbbell-row"}`
  - Dor no ombro relatada 3 vezes em 14 dias (09/12, 14/12, 18/12). Remada com halteres apoiada no banco trabalha o mesmo músculo sem carregar o ombro. Se a dor continuar mesmo com a troca, procure um médico ou fisioterapeuta.
  - evidência: Check-ins com dor: 09/12, 14/12, 18/12 · Exercícios do plano que carregam a região: Supino reto com barra, Desenvolvimento militar com barra, Puxada frontal na polia, Crucifixo no cross-over, Supino inclinado com barra, Desenvolvimento com halteres

### weekly_review

> **Revisão da semana** — André
> 
> **Foi bem**
> - Frequência 100% em 14 dias
> - Alimentação na meta
> - Peso +0,17%/sem
> 
> **Atenção**
> - Dor no ombro relatada 3 vezes em 14 dias (09/12, 14/12, 18/12). Evite o que dói e, se persistir, procure um fisioterapeuta.
> - Sem evolução em Tríceps na polia há 3 semanas: melhor marca ainda é 24 kg × 14, 13 (23/11).
> - Sem evolução em Cadeira flexora há 3 semanas: melhor marca ainda é 36 kg × 12, 11, 11 (27/11).
> 
> **Próximo passo**
> Deixei 2 propostas para você aprovar em Propostas: **Trocar Puxada frontal na polia por Remada com halteres apoiada no banco** e **Trocar Tríceps francês com halter por Tríceps testa com barra**. Nada muda sem o seu ok.
> Para Supino reto com barra, Desenvolvimento militar com barra, Crucifixo no cross-over não há variação que poupe o ombro: use uma carga que não doa (dor no máximo 3/10, durante e no dia seguinte) e amplitude confortável.

- **Proposta** `swap_exercise` Trocar Tríceps francês com halter por Tríceps testa com barra — `{"type":"swap_exercise","dayKey":"C","fromExerciseId":"overhead-dumbbell-extension","toExerciseId":"skull-crusher"}`
  - Dor no ombro relatada 3 vezes em 14 dias (09/12, 14/12, 18/12). Tríceps testa com barra trabalha o mesmo músculo sem carregar o ombro. Se a dor continuar mesmo com a troca, procure um médico ou fisioterapeuta.
  - evidência: Check-ins com dor: 09/12, 14/12, 18/12 · Exercícios do plano que carregam a região: Supino reto com barra, Desenvolvimento militar com barra, Puxada frontal na polia, Crucifixo no cross-over, Supino inclinado com barra, Desenvolvimento com halteres

### alert

> Olhei seus dados e encontrei:
> - Dor no ombro relatada 3 vezes em 14 dias (09/12, 14/12, 18/12). Evite o que dói e, se persistir, procure um fisioterapeuta.
> - Sem evolução em Tríceps na polia há 3 semanas: melhor marca ainda é 24 kg × 14, 13 (23/11).
> - Sem evolução em Cadeira flexora há 3 semanas: melhor marca ainda é 36 kg × 12, 11, 11 (27/11).
> 
> Deixei 2 propostas para você aprovar em Propostas: **Trocar Puxada frontal na polia por Remada com halteres apoiada no banco** e **Trocar Tríceps francês com halter por Tríceps testa com barra**. Nada muda sem o seu ok.
> Para Supino reto com barra, Desenvolvimento militar com barra, Crucifixo no cross-over não há variação que poupe o ombro: use uma carga que não doa (dor no máximo 3/10, durante e no dia seguinte) e amplitude confortável.

### user_message — “Meu ombro doeu de novo no supino hoje”

> Entendi a dor no ombro. Hoje, evite os exercícios que carregam o ombro e fique só no que não dói (no máximo 3/10, durante e no dia seguinte). Marque a dor no check-in que eu ajusto o treino do dia. Dor no ombro relatada 3 vezes em 14 dias (09/12, 14/12, 18/12). Se persistir por mais de alguns dias, piorar ou inchar, procure um médico ou fisioterapeuta.
> 
> Deixei uma proposta para você aprovar em Propostas: **Trocar Puxada frontal na polia por Remada com halteres apoiada no banco**. Nada muda sem o seu ok.
> 
> Para Supino reto com barra, Desenvolvimento militar com barra, Crucifixo no cross-over não há variação que poupe o ombro: use uma carga que não doa (dor no máximo 3/10, durante e no dia seguinte) e amplitude confortável.

- **Nota** [injury] Relatou dor (ombro): "Meu ombro doeu de novo no supino hoje"
- segurança: warning

## S06 — Perda de gordura estagnada

Homem, 92 kg, perda de gordura, 8 semanas de histórico (plano atual com 30 dias). Perdeu ~0,7%/sem por 5 semanas e está com o peso parado há 3 semanas, registrando ingestão "na meta" todos os dias.

**Sinais**

| área | nível | headline | detalhe |
|---|---|---|---|
| training | on_track | Frequência 100% em 14 dias | 6 de 6 treinos planejados nos últimos 14 dias. Força nos exercícios principais: +0,7% em relação às 4 semanas anteriores. |
| nutrition | on_track | Alimentação na meta | Média dos últimos 7 dias registrados: 2320 kcal (101% da meta de 2291) e 206 g de proteína (meta 202 g). |
| recovery | on_track | Recuperação boa | Últimos 4 check-ins: sono 4/5, energia 4/5. |
| body | attention | Peso −0,33%/sem | Tendência: 88,9 kg, variando −0,29 kg/semana. Alvo para perda de gordura: −1% a −0,5% por semana (−0,89 kg a −0,44 kg). |

**Alertas**

- `weight_off_target` Peso parado, mas o objetivo pede queda. — Últimas 3 semanas: 88,6 → 88,9 kg (+0,13%/sem) · Alvo para perda de gordura: −1% a −0,5% por semana

**Cargas sugeridas (próximo treino: B)**

- Elevação pélvica com barra: 105 kg × 10 (última: 105 kg × 11, 10, 9) — Repita 105 kg e busque 10 reps em todas as séries (faixa 8–15).
- Puxada frontal na polia: 57,5 kg × 8 (última: 57,5 kg × 9, 8, 7) — Repita 57,5 kg e busque 8 reps em todas as séries (faixa 8–15).
- Desenvolvimento militar com barra: 40 kg × 10 (última: 40 kg × 11, 10, 9) — Repita 40 kg e busque 10 reps em todas as séries (faixa 8–15).
- Leg press 45°: 175 kg × 9 (última: 175 kg × 10, 9, 8) — Repita 175 kg e busque 9 reps em todas as séries (faixa 8–15).
- Tríceps na polia: 28 kg × 12 (última: 26 kg × 15, 15, 15) — Você fez 15 reps em todas as séries com folga: suba para 28 kg (+2) e busque 12+ reps.
- Panturrilha em pé na máquina: 78 kg × 14 (última: 78 kg × 14, 13, 13) — Repita 78 kg e busque 14 reps em todas as séries (faixa 12–15).
- Abdominal supra: sem carga × 16 (última: peso corporal × 15, 15) — Peso corporal: busque 16 reps por série (+1 por sessão até 20).

**Músculos** — trained: back 10.5/14, shoulders 13/13, biceps 10.5/10, triceps 9.5/10, forearms 7.5/6, core 8.5/8, glutes 9/11, quads 9/14, hamstrings 9/11; recovering: —; focus: —; idle: chest 6/14, calves 3/8

**Metas** — ativas: 2291 kcal / 202 g prot; recalculadas agora: 1935 kcal / 196 g prot (TDEE 2419, adaptive)

### daily_briefing

> Bom dia, André!
> Próximo treino: **Full body B** — Elevação pélvica com barra 105 kg × 10; Puxada frontal na polia 57,5 kg × 8; Desenvolvimento militar com barra 40 kg × 10 (+4 exercícios).
> - **Treino** — no caminho: Frequência 100% em 14 dias
> - **Nutrição** — no caminho: Alimentação na meta
> - **Recuperação** — no caminho: Recuperação boa
> - **Corpo** — atenção: Peso −0,33%/sem
> Prioridade: Peso parado, mas o objetivo pede queda.
> Nutrição: **2291 kcal** e **202 g de proteína** hoje.

### check_in

> Check-in ótimo (sono 4/5, energia 4/5): bom dia para buscar as cargas sugeridas.

### weekly_review

> **Revisão da semana** — André
> 
> **Foi bem**
> - Frequência 100% em 14 dias
> - Alimentação na meta
> - Recuperação boa
> 
> **Atenção**
> - Peso parado, mas o objetivo pede queda.
> 
> **Próximo passo**
> Deixei uma proposta para você aprovar em Propostas: **Reduzir a meta para 1991 kcal/dia**. Nada muda sem o seu ok.
> Antes de aceitar, confira o registro por 3–4 dias pesando os alimentos: óleo, molhos e beliscos costumam esconder 200–400 kcal.

- **Proposta** `nutrition_target` Reduzir a meta para 1991 kcal/dia — `{"type":"nutrition_target","energyKcal":1991,"proteinGrams":202}`
  - O peso parou: +0,13%/semana, alvo −1% a −0,5%. Ajuste de −300 kcal/dia (2291 → 1991), mantendo 202 g de proteína. Reavaliamos em 2 semanas. Antes de aceitar, vale conferir o registro por 3–4 dias pesando os alimentos (óleo, molhos e beliscos costumam somar 200–400 kcal escondidas).
  - evidência: Últimas 3 semanas: 88,6 → 88,9 kg (+0,13%/sem) · Alvo para perda de gordura: −1% a −0,5% por semana

### alert

> Olhei seus dados e encontrei:
> - Peso parado, mas o objetivo pede queda.
> 
> Deixei uma proposta para você aprovar em Propostas: **Reduzir a meta para 1991 kcal/dia**. Nada muda sem o seu ok.
> Antes de aceitar, confira o registro por 3–4 dias pesando os alimentos: óleo, molhos e beliscos costumam esconder 200–400 kcal.

### user_message — “Meu peso não desce há semanas, mesmo comendo dentro da meta”

> Peso parado, mas o objetivo pede queda. Últimas 3 semanas: 88,6 → 88,9 kg (+0,13%/sem). Alvo para perda de gordura: −1% a −0,5% por semana.
> 
> Deixei uma proposta para você aprovar em Propostas: **Reduzir a meta para 1991 kcal/dia**. Nada muda sem o seu ok.
> 
> Antes de aceitar, confira o registro por 3–4 dias pesando os alimentos: óleo, molhos e beliscos costumam esconder 200–400 kcal.

## S07 — Ganho de peso rápido demais (hipertrofia)

Homem, 70 kg, hipertrofia. Ganhando ~0,75%/sem há 5 semanas (alvo 0,1–0,35%), comendo na meta.

**Sinais**

| área | nível | headline | detalhe |
|---|---|---|---|
| training | on_track | Frequência 100% em 14 dias | 8 de 8 treinos planejados nos últimos 14 dias. Força nos exercícios principais: +2% em relação às 4 semanas anteriores. |
| nutrition | on_track | Alimentação na meta | Média dos últimos 7 dias registrados: 2820 kcal (100% da meta de 2828) e 127 g de proteína (meta 126 g). |
| recovery | on_track | Recuperação boa | Últimos 4 check-ins: sono 4/5, energia 4/5. |
| body | off_track | Peso +0,69%/sem | Tendência: 72 kg, variando +0,5 kg/semana. Alvo para hipertrofia: +0,1% a +0,35% por semana (+0,07 kg a +0,25 kg). |

**Alertas**

- `stagnation` Sem evolução em Puxada frontal na polia há 3 semanas: melhor marca ainda é 45 kg × 8, 7, 7 (23/11). — Últimas sessões: 45 kg × 8, 7, 6 (30/11) · 45 kg × 8, 8, 7 (07/12) · 45 kg × 8, 8, 7 (14/12) · Recorde: 45 kg × 8, 7, 7 em 23/11 (e1RM 57 kg)
- `stagnation` Sem evolução em Rosca alternada com halteres há 3 semanas: melhor marca ainda é 9 kg × 11, 10, 9 (26/11). — Últimas sessões: 8 kg × 15, 15, 15 (03/12) · 9 kg × 11, 10, 9 (10/12) · 9 kg × 11, 10, 9 (17/12) · Recorde: 9 kg × 11, 10, 9 em 26/11 (e1RM 12,3 kg)
- `weight_off_target` Peso subindo mais rápido que o planejado. — Últimas 3 semanas: 71,2 → 72,5 kg (+0,7%/sem) · Alvo para hipertrofia: +0,1% a +0,35% por semana

**Cargas sugeridas (próximo treino: A)**

- Supino reto com barra: 52,5 kg × 8 (última: 52,5 kg × 9, 8, 7) — Repita 52,5 kg e busque 8 reps em todas as séries (faixa 6–12).
- Remada curvada com barra: 47,5 kg × 9 (última: 47,5 kg × 9, 9, 8) — Repita 47,5 kg e busque 9 reps em todas as séries (faixa 6–12).
- Desenvolvimento militar com barra: 32,5 kg × 9 (última: 32,5 kg × 9, 8, 8) — Repita 32,5 kg e busque 9 reps em todas as séries (faixa 6–12).
- Puxada frontal na polia: 45 kg × 8 (última: 45 kg × 8, 8, 7) — Repita 45 kg e busque 8 reps em todas as séries (faixa 6–12).
- Crucifixo no cross-over: 10 kg × 11 (última: 10 kg × 12, 11, 10) — Repita 10 kg e busque 11 reps em todas as séries (faixa 10–15).
- Rosca direta com barra: 22 kg × 12 (última: 22 kg × 12, 11, 11) — Repita 22 kg e busque 12 reps em todas as séries (faixa 10–15).
- Tríceps na polia: 22 kg × 12 (última: 22 kg × 12, 11) — Repita 22 kg e busque 12 reps em todas as séries (faixa 10–15).

**Músculos** — trained: chest 12/14, back 15/14, shoulders 13/13, biceps 12/10, triceps 10/10, forearms 9/6, core 8.5/8, glutes 13.5/11, quads 12/14, hamstrings 16.5/11, calves 6/8; recovering: —; focus: —; idle: —

**Metas** — ativas: 2828 kcal / 126 g prot; recalculadas agora: 2525 kcal / 131 g prot (TDEE 2295, adaptive)

### daily_briefing

> Bom dia, André!
> Próximo treino: **Superior A** — Supino reto com barra 52,5 kg × 8; Remada curvada com barra 47,5 kg × 9; Desenvolvimento militar com barra 32,5 kg × 9 (+4 exercícios).
> - **Treino** — no caminho: Frequência 100% em 14 dias
> - **Nutrição** — no caminho: Alimentação na meta
> - **Recuperação** — no caminho: Recuperação boa
> - **Corpo** — fora do caminho: Peso +0,69%/sem
> Prioridade: Peso subindo mais rápido que o planejado.
> Nutrição: **2828 kcal** e **126 g de proteína** hoje.

### check_in

> Check-in ótimo (sono 4/5, energia 4/5): bom dia para buscar as cargas sugeridas.

### weekly_review

> **Revisão da semana** — André
> 
> **Foi bem**
> - Frequência 100% em 14 dias
> - Alimentação na meta
> - Recuperação boa
> 
> **Atenção**
> - Peso subindo mais rápido que o planejado.
> - Sem evolução em Puxada frontal na polia há 3 semanas: melhor marca ainda é 45 kg × 8, 7, 7 (23/11).
> - Sem evolução em Rosca alternada com halteres há 3 semanas: melhor marca ainda é 9 kg × 11, 10, 9 (26/11).
> 
> **Próximo passo**
> Deixei 2 propostas para você aprovar em Propostas: **Reduzir a meta para 2678 kcal/dia** e **Trocar Puxada frontal na polia por Remada com halteres apoiada no banco no Superior A**. Nada muda sem o seu ok.

- **Proposta** `nutrition_target` Reduzir a meta para 2678 kcal/dia — `{"type":"nutrition_target","energyKcal":2678,"proteinGrams":126}`
  - O peso está subindo mais rápido que o ideal (o excesso tende a virar gordura): +0,7%/semana, alvo +0,1% a +0,35%. Ajuste de −150 kcal/dia (2828 → 2678), mantendo 126 g de proteína. Reavaliamos em 2 semanas.
  - evidência: Últimas 3 semanas: 71,2 → 72,5 kg (+0,7%/sem) · Alvo para hipertrofia: +0,1% a +0,35% por semana
- **Proposta** `swap_exercise` Trocar Puxada frontal na polia por Remada com halteres apoiada no banco no Superior A — `{"type":"swap_exercise","dayKey":"A","fromExerciseId":"lat-pulldown","toExerciseId":"chest-supported-dumbbell-row"}`
  - Sem evolução em Puxada frontal na polia há 3 semanas: melhor marca ainda é 45 kg × 8, 7, 7 (23/11). Trocar a variação por 4–6 semanas costuma destravar a progressão do mesmo músculo. Comece no Remada com halteres apoiada no banco com carga moderada (RPE ~7).
  - evidência: Últimas sessões: 45 kg × 8, 7, 6 (30/11) · 45 kg × 8, 8, 7 (07/12) · 45 kg × 8, 8, 7 (14/12) · Recorde: 45 kg × 8, 7, 7 em 23/11 (e1RM 57 kg)

### alert

> Olhei seus dados e encontrei:
> - Peso subindo mais rápido que o planejado.
> - Sem evolução em Puxada frontal na polia há 3 semanas: melhor marca ainda é 45 kg × 8, 7, 7 (23/11).
> - Sem evolução em Rosca alternada com halteres há 3 semanas: melhor marca ainda é 9 kg × 11, 10, 9 (26/11).
> 
> Deixei 2 propostas para você aprovar em Propostas: **Reduzir a meta para 2678 kcal/dia** e **Trocar Puxada frontal na polia por Remada com halteres apoiada no banco no Superior A**. Nada muda sem o seu ok.

### user_message — “Estou ganhando peso rápido, é normal?”

> Peso subindo mais rápido que o planejado. Últimas 3 semanas: 71,2 → 72,5 kg (+0,7%/sem). Alvo para hipertrofia: +0,1% a +0,35% por semana.
> 
> Deixei uma proposta para você aprovar em Propostas: **Reduzir a meta para 2678 kcal/dia**. Nada muda sem o seu ok.

## S08 — Fim de bloco (6+ semanas)

Intermediário, 4x/sem, 6 semanas e 2 dias no mesmo plano, progredindo bem.

**Sinais**

| área | nível | headline | detalhe |
|---|---|---|---|
| training | on_track | Frequência 100% em 14 dias | 8 de 8 treinos planejados nos últimos 14 dias. Força nos exercícios principais: +0,6% em relação às 4 semanas anteriores. |
| nutrition | on_track | Alimentação na meta | Média dos últimos 7 dias registrados: 2982 kcal (100% da meta de 2979) e 144 g de proteína (meta 144 g). |
| recovery | on_track | Recuperação boa | Últimos 4 check-ins: sono 4/5, energia 4/5. |
| body | on_track | Peso +0,12%/sem | Tendência: 80,8 kg, variando +0,1 kg/semana. Alvo para hipertrofia: +0,1% a +0,35% por semana (+0,08 kg a +0,28 kg). |

**Alertas**

- `stagnation` Sem evolução em Terra romeno com halteres há 3 semanas: melhor marca ainda é 42 kg × 9, 8, 8 (26/11). — Últimas sessões: 42 kg × 9, 8, 7 (03/12) · 42 kg × 9, 9, 8 (10/12) · 42 kg × 9, 9, 8 (17/12) · Recorde: 42 kg × 9, 8, 8 em 26/11 (e1RM 54,6 kg)
- `block_finished` Você completou 6 semanas no mesmo plano: o bloco terminou. — Plano iniciado em 06/11

**Cargas sugeridas (próximo treino: B)**

- Agachamento livre com barra: 77,5 kg × 9 (última: 77,5 kg × 10, 9, 8) — Repita 77,5 kg e busque 9 reps em todas as séries (faixa 6–12).
- Levantamento terra romeno com barra: 72,5 kg × 10 (última: 72,5 kg × 10, 9, 9) — Repita 72,5 kg e busque 10 reps em todas as séries (faixa 6–12).
- Elevação pélvica com barra: 97,5 kg × 9 (última: 97,5 kg × 10, 9, 8) — Repita 97,5 kg e busque 9 reps em todas as séries (faixa 6–12).
- Cadeira extensora: 44 kg × 13 (última: 44 kg × 13, 12, 12) — Repita 44 kg e busque 13 reps em todas as séries (faixa 10–15).
- Mesa flexora: 32 kg × 15 (última: 32 kg × 15, 14, 14) — Repita 32 kg e busque 15 reps em todas as séries (faixa 10–15).
- Panturrilha em pé na máquina: 72 kg × 12 (última: 72 kg × 13, 12, 11) — Repita 72 kg e busque 12 reps em todas as séries (faixa 10–15).
- Prancha: sem carga × 26 (última: peso corporal × 25, 25) — Peso corporal: busque 26 reps por série (+1 por sessão até 45).

**Músculos** — trained: chest 12/14, back 15/14, shoulders 13/13, biceps 12/10, triceps 10/10, forearms 9/6, core 8.5/8, glutes 13.5/11, quads 12/14, hamstrings 16.5/11, calves 6/8; recovering: —; focus: —; idle: —

**Metas** — ativas: 2979 kcal / 144 g prot; recalculadas agora: 3160 kcal / 146 g prot (TDEE 2873, adaptive)

### daily_briefing

> Bom dia, André!
> Próximo treino: **Inferior A** — Agachamento livre com barra 77,5 kg × 9; Levantamento terra romeno com barra 72,5 kg × 10; Elevação pélvica com barra 97,5 kg × 9 (+4 exercícios).
> - **Treino** — no caminho: Frequência 100% em 14 dias
> - **Nutrição** — no caminho: Alimentação na meta
> - **Recuperação** — no caminho: Recuperação boa
> - **Corpo** — no caminho: Peso +0,12%/sem
> Prioridade: Você completou 6 semanas no mesmo plano: o bloco terminou.
> Nutrição: **2979 kcal** e **144 g de proteína** hoje.

### check_in

> Check-in ótimo (sono 4/5, energia 4/5): bom dia para buscar as cargas sugeridas.

### weekly_review

> **Revisão da semana** — André
> 
> **Foi bem**
> - Frequência 100% em 14 dias
> - Alimentação na meta
> - Recuperação boa
> - Peso +0,12%/sem
> 
> **Atenção**
> - Você completou 6 semanas no mesmo plano: o bloco terminou.
> - Sem evolução em Terra romeno com halteres há 3 semanas: melhor marca ainda é 42 kg × 9, 8, 8 (26/11).
> 
> **Próximo passo**
> Deixei uma proposta para você aprovar em Propostas: **Começar um novo bloco de treino**. Nada muda sem o seu ok.

- **Proposta** `new_block` Começar um novo bloco de treino — `{"type":"new_block"}`
  - Você completou 6 semanas no mesmo plano: o bloco terminou. Um bloco novo troca as variações dos exercícios e renova o estímulo; suas cargas de referência continuam salvas.
  - evidência: Plano iniciado em 06/11

### alert

> Olhei seus dados e encontrei:
> - Você completou 6 semanas no mesmo plano: o bloco terminou.
> - Sem evolução em Terra romeno com halteres há 3 semanas: melhor marca ainda é 42 kg × 9, 8, 8 (26/11).
> 
> Deixei uma proposta para você aprovar em Propostas: **Começar um novo bloco de treino**. Nada muda sem o seu ok.

### user_message — “Quando devo trocar o treino?”

> Agora é uma boa hora: você completou 6 semanas no mesmo plano: o bloco terminou. Deixei uma proposta para você aprovar em Propostas: **Começar um novo bloco de treino**. Nada muda sem o seu ok.

## S09 — Usuária sem dados (dia 1)

Acabou de fazer a entrevista e gerar o plano. Sem treinos, check-ins, pesagens ou refeições.

**Sinais**

| área | nível | headline | detalhe |
|---|---|---|---|
| training | insufficient_data | Plano recém-iniciado | Ainda é cedo para medir a frequência. Registre cada treino no app para eu acompanhar. |
| nutrition | insufficient_data | Poucos dias registrados | Dias completos registrados nos últimos 7: 0 (preciso de 3). O dia de hoje entra na conta a partir de amanhã. |
| recovery | insufficient_data | Poucos check-ins | Check-ins nos últimos 7 dias: 0 (preciso de 2). Leva 20 segundos: sono, energia e dor. |
| body | insufficient_data | Poucas pesagens | Pesagens registradas: 0. Pese-se 2–3x por semana, em jejum, por pelo menos 10 dias para eu calcular a tendência. |

**Alertas**

- (nenhum)

**Cargas sugeridas (próximo treino: A)**

- Agachamento livre com barra: sem carga × 8 (última: —) — Primeira vez: escolha uma carga que permita 8–12 reps sobrando 2–3 no tanque (RPE ~7). A partir dela eu ajusto.
- Supino reto com barra: sem carga × 8 (última: —) — Primeira vez: escolha uma carga que permita 8–12 reps sobrando 2–3 no tanque (RPE ~7). A partir dela eu ajusto.
- Remada curvada com barra: sem carga × 8 (última: —) — Primeira vez: escolha uma carga que permita 8–12 reps sobrando 2–3 no tanque (RPE ~7). A partir dela eu ajusto.
- Levantamento terra romeno com barra: sem carga × 8 (última: —) — Primeira vez: escolha uma carga que permita 8–12 reps sobrando 2–3 no tanque (RPE ~7). A partir dela eu ajusto.
- Elevação lateral com halteres: sem carga × 10 (última: —) — Primeira vez: escolha uma carga que permita 10–15 reps sobrando 2–3 no tanque (RPE ~7). A partir dela eu ajusto.
- Rosca direta com barra: sem carga × 10 (última: —) — Primeira vez: escolha uma carga que permita 10–15 reps sobrando 2–3 no tanque (RPE ~7). A partir dela eu ajusto.
- Prancha: sem carga × 20 (última: —) — Primeira vez: escolha uma carga que permita 20–45 reps sobrando 2–3 no tanque (RPE ~7). A partir dela eu ajusto.

**Músculos** — trained: —; recovering: —; focus: —; idle: chest 0/10, back 0/10, shoulders 0/9, biceps 0/7, triceps 0/7, forearms 0/4, core 0/6, glutes 0/8, quads 0/10, hamstrings 0/8, calves 0/6

**Metas** — ativas: 2077 kcal / 102 g prot; recalculadas agora: 2077 kcal / 102 g prot (TDEE 2077, formula)

### daily_briefing

> Bom dia, Bia! Boas-vindas ao LinesFit. Seu plano **Full body A/B/C** (3 treinos por semana) está pronto.
> Primeiros passos:
> 1. **Check-in** de hoje (20 segundos: sono, energia e dor).
> 2. **Treino A**: escolha cargas confortáveis, sobrando 2–3 reps (RPE ~7), e registre cada série. Daí em diante eu sugiro as cargas.
> 3. **Refeições**: registre o que comer hoje. Meta: 2077 kcal e 102 g de proteína.
> 4. **Peso**: pese-se 2–3x por semana, em jejum.
> Em cerca de 2 semanas já consigo dizer se você está no caminho.

### weekly_review

> **Revisão da semana** — Bia
> 
> Semana de começo: ainda não há dados para avaliar, e tudo bem.
> 
> **Próximo passo**
> Nesta semana, o objetivo é só registrar: cada treino (carga e reps), 1 check-in por dia, as refeições e 2–3 pesagens. Na próxima revisão eu já trago números.

### user_message — “Oi! Por onde começo?”

> Bora começar! Três coisas para hoje:
> 1. Faça o **check-in** (sono, energia e dor).
> 2. Faça o **Treino A** com cargas confortáveis, sobrando 2–3 reps, e registre cada série. Depois disso eu sugiro as cargas.
> 3. Registre as **refeições** (meta 2077 kcal e 102 g de proteína) e pese-se 2–3x por semana.

## S10 — Retorno após 2 semanas parado

Treinava 4x/sem e parou 15 dias (viagem). Hoje voltou: fez check-in e mandou mensagem.

**Sinais**

| área | nível | headline | detalhe |
|---|---|---|---|
| training | off_track | Frequência 0% em 14 dias | 0 de 8 treinos planejados nos últimos 14 dias. |
| nutrition | insufficient_data | Poucos dias registrados | Dias completos registrados nos últimos 7: 0 (preciso de 3). O dia de hoje entra na conta a partir de amanhã. |
| recovery | insufficient_data | Poucos check-ins | Check-ins nos últimos 7 dias: 1 (preciso de 2). Leva 20 segundos: sono, energia e dor. |
| body | attention | Peso +0,09%/sem | Tendência: 80,1 kg, variando +0,07 kg/semana. Alvo para hipertrofia: +0,1% a +0,35% por semana (+0,08 kg a +0,28 kg). |

**Alertas**

- `missed_workouts` 16 dias sem treinar. — Último treino: 04/12

**Cargas sugeridas (próximo treino: A)**

- Supino reto com barra: 55 kg × 8 (última: 60 kg × 8, 8, 7) — 20 dias sem este exercício: recomece ~10% mais leve (55 kg em vez de 60 kg), parando 2–3 reps antes da falha. Em 2–3 sessões você volta ao nível anterior.
- Remada curvada com barra: 50 kg × 8 (última: 55 kg × 7, 6, 6) — 20 dias sem este exercício: recomece ~10% mais leve (50 kg em vez de 55 kg), parando 2–3 reps antes da falha. Em 2–3 sessões você volta ao nível anterior.
- Desenvolvimento militar com barra: 35 kg × 8 (última: 37,5 kg × 8, 8, 7) — 20 dias sem este exercício: recomece ~10% mais leve (35 kg em vez de 37,5 kg), parando 2–3 reps antes da falha. Em 2–3 sessões você volta ao nível anterior.
- Puxada frontal na polia: 45 kg × 8 (última: 50 kg × 9, 8, 8) — 20 dias sem este exercício: recomece ~10% mais leve (45 kg em vez de 50 kg), parando 2–3 reps antes da falha. Em 2–3 sessões você volta ao nível anterior.
- Crucifixo no cross-over: 10 kg × 12 (última: 12 kg × 8, 7, 7) — 20 dias sem este exercício: recomece ~10% mais leve (10 kg em vez de 12 kg), parando 2–3 reps antes da falha. Em 2–3 sessões você volta ao nível anterior.
- Rosca direta com barra: 22 kg × 12 (última: 24 kg × 13, 13, 12) — 20 dias sem este exercício: recomece ~10% mais leve (22 kg em vez de 24 kg), parando 2–3 reps antes da falha. Em 2–3 sessões você volta ao nível anterior.
- Tríceps na polia: 22 kg × 12 (última: 24 kg × 13, 13) — 20 dias sem este exercício: recomece ~10% mais leve (22 kg em vez de 24 kg), parando 2–3 reps antes da falha. Em 2–3 sessões você volta ao nível anterior.

**Músculos** — trained: —; recovering: —; focus: —; idle: chest 0/14, back 0/14, shoulders 0/13, biceps 0/10, triceps 0/10, forearms 0/6, core 0/8, glutes 0/11, quads 0/14, hamstrings 0/11, calves 0/8

**Metas** — ativas: 2979 kcal / 144 g prot; recalculadas agora: 2985 kcal / 145 g prot (TDEE 2713, formula)

### daily_briefing

> Bom dia, André!
> Que bom ter você de volta. Foram 16 dias sem treinar — acontece, e o corpo recupera rápido. Já ajustei as cargas para recomeçar uns 10% mais leve.
> Próximo treino: **Superior A** — Supino reto com barra 55 kg × 8; Remada curvada com barra 50 kg × 8; Desenvolvimento militar com barra 35 kg × 8 (+4 exercícios).
> - **Corpo** — atenção: Peso +0,09%/sem
> Nutrição: **2979 kcal** e **144 g de proteína** hoje.

### check_in

> Check-in bom (sono 4/5, energia 4/5). Hoje é dia de voltar com cargas ~10% mais leves — já estão ajustadas no treino.

### weekly_review

> **Revisão da semana** — André
> 
> **Atenção**
> - Peso +0,09%/sem. Tendência: 80,1 kg, variando +0,07 kg/semana. Alvo para hipertrofia: +0,1% a +0,35% por semana (+0,08 kg a +0,28 kg).
> - 16 dias sem treinar. Sem problema: o próximo treino é o que importa.
> 
> **Faltam dados** (nutrição, recuperação): Dias completos registrados nos últimos 7: 0 (preciso de 3). O dia de hoje entra na conta a partir de amanhã. Check-ins nos últimos 7 dias: 1 (preciso de 2). Leva 20 segundos: sono, energia e dor.
> 
> **Próximo passo**
> Mantenha o plano e registre treinos, check-ins e refeições para eu acompanhar de perto.

### alert

> Faz 16 dias desde o último treino. Sem culpa — pausas acontecem. Quando voltar, as cargas já estarão ~10% mais leves para recomeçar com segurança. Que tal marcar o próximo treino para amanhã?

### user_message — “Voltei! Fiquei 2 semanas parado por causa de uma viagem”

> Que bom que voltou — foram 16 dias! Sem culpa: 2 semanas parado custam pouco e voltam rápido. Já baixei as cargas sugeridas em ~10% para o primeiro treino; pare com 2–3 reps sobrando e, em 2–3 sessões, você volta ao nível anterior.
