# Experiência e design

> **Atualização 25/12/2026:** a paleta clara foi substituída pela direção escura high tech com holograma descrita em [08-coach-agentico §7–8](08-coach-agentico.md). Os princípios de hierarquia, toque e "linha = dado real" continuam valendo.

## Direção

O LinesFit deve ter a calma, a hierarquia e a precisão tátil associadas a bons apps nativos em SwiftUI, mas com identidade própria. Isso significa conteúdo primeiro, navegação previsível, controles familiares, tipografia muito bem ajustada e movimento funcional. Não significa copiar componentes, ícones ou telas da Apple.

A interface deve parecer projetada por uma equipe que usa o produto: poucos elementos, decisões consistentes e dados reais ocupando o centro.

## Assinatura visual: a linha de evolução

A linha é a representação contínua do histórico do usuário. Ela pode mudar de direção, estabilizar e conter lacunas. Nunca deve ser adicionada onde não há dado.

Usos:

- traço de 2 px no topo do dashboard, com a tendência das últimas semanas;
- contorno parcial da silhueta durante a captura e comparação corporal;
- sparkline em peso, volume de treino e aderência;
- transição entre períodos, usando o final de uma série e o início da próxima.

Não usar como rabisco decorativo, moldura aleatória, onda abstrata ou fundo em todas as telas.

## Sensação da interface

- superfícies claras, frias e silenciosas;
- profundidade indicada por agrupamento e contraste, não por sombras genéricas;
- bordas apenas onde ajudam a entender interação ou separação;
- controles com área de toque confortável e resposta imediata;
- fotografia sem filtros, molduras ou efeitos cosméticos;
- densidade moderada: informação suficiente sem formar um painel administrativo.

## Tokens visuais

### Cores

| Token | Claro | Escuro | Uso |
|---|---:|---:|---|
| `surface-canvas` | `#EDEEEB` | `#141413` | fundo principal |
| `surface-raised` | `#F7F8F5` | `#201F1D` | grupos e sheets |
| `surface-pressed` | `#E2E4DF` | `#2A2926` | estado pressionado |
| `text-primary` | `#201F1D` | `#F3F4F1` | título e conteúdo |
| `text-secondary` | `#6B6A66` | `#A9AAA5` | apoio e legenda |
| `accent-primary` | `#2F6B62` | `#65A99D` | ações e seleção |
| `accent-copper` | `#B5723E` | `#D59460` | sequência e marco |
| `line-active` | `#C9A227` | `#DFC34D` | dado ativo |
| `border-subtle` | `#D4D6D1` | `#353531` | separação necessária |
| `status-danger` | `#A63D40` | `#E07173` | risco e erro |

O âmbar é reservado à linha de dado. O petróleo identifica ação. O cobre marca constância. Não misturar os três numa mesma área sem necessidade semântica.

### Tipografia

- **Display e números:** Space Grotesk, pesos 500–600.
- **Interface e leitura:** Inter, pesos 400–600.
- **Unidades, horários e metadados:** IBM Plex Mono, peso 400–500.

Escala sugerida: 12, 14, 16, 20, 24, 32 e 44 px. Números em cartões usam algarismos tabulares. Nunca usar texto abaixo de 12 px. Títulos usam capitalização de frase, não caixa alta.

### Forma e espaço

- grid base: 4 px;
- margens mobile: 16 px; tablet: 24–32 px;
- espaçamentos preferidos: 8, 12, 16, 24, 32 e 48 px;
- raio de controles: 12 px;
- raio de grupos grandes e sheets: 18–22 px;
- alvo mínimo de toque: 44 × 44 px;
- borda padrão: 1 px; linha de dado: 2 px.

Evitar cápsulas em todo lugar. Usá-las para filtros compactos, estados e seleções curtas — não para cartões ou parágrafos.

## Estrutura de navegação

No mobile, uma barra inferior com quatro destinos:

1. **Hoje** — estado do dia, treino e alimentação.
2. **Evolução** — fotos, peso, tendências e revisões.
3. **Plano** — plano atual, histórico e ajustes.
4. **Perfil** — preferências, privacidade e conta.

A captura de refeição ou evolução nasce dentro do contexto correspondente. Não usar um botão flutuante global sem destino claro. No tablet, a barra pode virar navegação lateral compacta.

Títulos de tela permanecem estáveis; ações contextuais ficam no topo. Sheets são usadas para tarefas curtas e reversíveis. Fluxos longos, como onboarding e revisão de plano, usam páginas dedicadas.

## Telas-chave

### Hoje

Ordem recomendada:

1. data e resumo curto;
2. linha de tendência semanal;
3. treino do dia com ação “Começar treino”;
4. refeições do dia em grade fotográfica;
5. resumo de energia e macros;
6. alertas ou pendências, somente quando existirem.

Não abrir com saudação genérica. Abrir com algo útil: “Treino B · costas e bíceps” ou “2 de 4 treinos concluídos nesta semana”.

### Execução de treino

Uma série por foco visual. Exercício atual, carga anterior, alvo e descanso ficam imediatamente acessíveis. O botão principal é “Concluir série”; após a ação, a confirmação é “Série concluída”. Durante descanso, o cronômetro substitui temporariamente a ação primária sem bloquear navegação.

### Scan corporal

A captura ocupa a tela, com silhueta-guia discreta e instrução de uma linha. O progresso mostra “Frente”, “Lado” e “Costas”, nunca apenas três pontos sem rótulo. Antes do envio, a tela separa claramente “Analisar e descartar” de “Guardar no histórico”.

### Resultado do scan

Começa pela qualidade da captura e nível de confiança. Depois apresenta faixa de gordura, equilíbrio visual e regiões de foco. Cada observação inclui “por que apareceu” e pode ser marcada como incorreta. O CTA é “Usar no plano”, não “Aceitar diagnóstico”.

### Refeição

A fotografia é seguida por uma lista editável de itens. Quantidade e preparo aparecem antes dos macros. Intervalos são preferidos quando a imagem não permite precisão. O total só se consolida após “Salvar refeição”.

### Evolução

A timeline alterna períodos, não fotos isoladas em uma galeria. O usuário pode comparar duas datas; a interface mantém enquadramento e escala equivalentes quando possível. A linha mostra tendência e lacunas honestamente.

## Componentes

### Botões

- **Primário:** fundo petróleo, texto de alto contraste, um por área de decisão.
- **Secundário:** superfície neutra com borda sutil.
- **Textual:** ações auxiliares e navegação local.
- **Destrutivo:** vermelho apenas no momento da ação; confirmação descreve o objeto afetado.

Rótulos começam com verbo específico: “Salvar treino”, “Revisar itens”, “Excluir foto”. Evitar “Continuar” quando o próximo efeito puder ser nomeado.

### Grupos, não cartões em excesso

Elementos do mesmo assunto compartilham uma superfície. Usar divisores internos discretos. Um cartão existe quando a unidade pode ser tocada, movida ou compreendida isoladamente; não apenas para colocar uma borda em cada informação.

### Gráficos

- sem eixo ou grade quando duas ou três referências resolvem;
- rótulo direto na série, evitando legenda distante;
- tooltip acessível por toque e teclado;
- faixa de incerteza visível nas estimativas;
- estado sem dados nunca inventa curva;
- cor não é o único meio de transmitir mudança.

### Ícones

Escolher uma única família de ícones outline com pesos coerentes. Cada ícone interativo possui rótulo acessível; ações ambíguas exibem texto. Não usar emoji como iconografia de interface.

## Movimento e resposta

O movimento explica continuidade:

- 120–180 ms para pressão, seleção e troca pequena;
- 220–320 ms para sheet ou mudança de contexto;
- a linha pode ser desenhada uma vez ao revelar um novo período;
- sucesso usa mudança de estado e microfeedback, não confete;
- skeleton preserva a geometria final.

Com `prefers-reduced-motion`, remover desenho de linha, paralaxe e transformações; manter apenas fades breves quando necessários. Nenhuma função depende de animação.

## Conteúdo e voz

Frases curtas, concretas e sem julgamento.

| Evitar | Preferir |
|---|---|
| “Você está arrasando!” | “3 semanas seguidas treinando pernas” |
| “Oops, algo deu errado” | “Não foi possível analisar a foto. Tente novamente.” |
| “Continuar” | “Gerar plano” |
| “Resultado preciso” | “Estimativa com confiança moderada” |
| “Refeição ruim” | “Acima da meta estimada de energia” |

Confirmação repete o verbo da ação: “Salvar treino” → “Treino salvo”.

## Acessibilidade

- contraste mínimo WCAG AA;
- foco de teclado sempre visível e com offset;
- navegação e edição completas sem gesto complexo;
- gráficos possuem resumo textual equivalente;
- fotos têm descrição funcional, não inferências corporais desnecessárias;
- erros são associados ao campo e anunciados;
- zoom a 200% não esconde ação primária;
- não usar peso, cor ou forma corporal como juízo moral.

## O que torna o design reconhecível

1. Linha baseada em dados reais.
2. Fotografia honesta e alinhada entre períodos.
3. Números grandes, unidades discretas e faixas de incerteza claras.
4. Superfícies agrupadas como em uma interface nativa, sem mosaico de cartões.
5. Linguagem factual que registra consistência sem fabricar motivação.

## Checklist de revisão visual

- A tela possui uma ação primária inequívoca?
- Cada superfície agrupa um assunto real?
- A linha representa dado ou virou decoração?
- Há algum número que comunica certeza inexistente?
- A hierarquia continua clara sem cor?
- O estado vazio conduz a uma ação útil?
- A interface funciona com movimento reduzido e teclado?
- Há sombra, gradiente, cápsula ou ícone sem função?
- O resultado parece parte do LinesFit, e não de um template genérico?
