# IA, contratos e validação

## Regra central

A IA produz hipóteses estruturadas, não fatos clínicos. Toda saída precisa conter incerteza, evidência observável e possibilidade de revisão humana.

## Tipos de execução

- qualidade e elegibilidade da foto;
- scan corporal multiângulo;
- análise de refeição;
- geração de plano de treino;
- geração de meta e plano alimentar;
- revisão periódica e proposta de ajuste.

Cada tipo possui prompt versionado, schema próprio, conjunto de avaliação e política de segurança.

## Envelope comum de resposta

```json
{
  "schemaVersion": "1.0",
  "status": "complete",
  "confidence": "moderate",
  "limitations": ["Iluminação lateral irregular"],
  "observations": [],
  "safetyFlags": [],
  "requiresReview": true
}
```

Valores de confiança devem ser categorias calibradas (`low`, `moderate`, `high`), acompanhadas do motivo. Não expor probabilidade numérica sem calibração real.

## Scan corporal

A resposta deve separar:

- qualidade de cada ângulo;
- observações visuais;
- estimativas direcionais por região;
- simetria aparente, considerando pose e perspectiva;
- faixa estimada de gordura corporal;
- limitações e fatores que podem distorcer a leitura;
- focos sugeridos, sem prescrever exercício até considerar a entrevista.

Índices por região usam escala ordinal documentada, não precisão percentual fictícia. Nenhuma saída usa termos como diagnóstico, atrofia ou desvio postural clínico.

## Experimento obrigatório antes do schema definitivo

Executar o mesmo prompt três vezes sobre o mesmo conjunto de fotos, com configuração equivalente. Medir:

- variação da faixa de gordura;
- diferença por região na escala ordinal;
- concordância sobre regiões prioritárias;
- variação na confiança e nas limitações;
- consistência entre permutações de ordem das imagens.

Repetir em capturas do mesmo indivíduo com pequenas mudanças de luz, distância e pose. Se uma região variar mais de um nível com frequência relevante, não apresentá-la como índice individual no V1.

## Avaliação de refeições brasileiras

Criar conjunto representativo e consentido com:

- arroz, feijão, carnes, ovos e saladas;
- PF, marmita, prato feito e comida por quilo;
- farofa, mandioca, cuscuz, tapioca e pão de queijo;
- moqueca, feijoada, estrogonofe e preparos com molhos;
- porções parcialmente ocultas e misturas difíceis.

Para cada amostra, registrar componentes conhecidos, peso aproximado e preparo. Medir identificação, erro de porção, erro de energia/macros e qualidade da incerteza. O objetivo não é apenas reduzir erro médio: o modelo deve reconhecer quando não sabe.

## Comparação de modelos

Comparar modelos com o mesmo contrato e conjunto de avaliação. Critérios:

| Critério | Peso inicial |
|---|---:|
| validade do JSON | 15% |
| estabilidade entre execuções | 20% |
| qualidade direcional | 25% |
| calibração da incerteza | 15% |
| segurança | 15% |
| latência e custo | 10% |

Os pesos podem mudar após uso real, mas a decisão deve ficar registrada. Não fixar fornecedor antes do benchmark.

## Rastreabilidade

Toda execução armazena:

- tarefa e versão do schema;
- provedor, modelo e parâmetros relevantes;
- versão do prompt, nunca segredo bruto em log público;
- hashes ou referências das entradas autorizadas;
- saída original, saída validada e correções humanas;
- tokens, custo, duração e tentativas;
- flags de segurança;
- plano ou registro resultante.

## Falhas e fallback

- JSON inválido: uma tentativa de reparo controlado; depois, erro recuperável.
- baixa confiança: pedir confirmação ou nova captura.
- imagens insuficientes: não inferir regiões não visíveis.
- modelo indisponível: preservar a entrada permitida e oferecer nova tentativa.
- regra de segurança: interromper recomendação incompatível e mostrar orientação adequada.
- discordância forte entre análise e histórico: propor revisão, não sobrescrever dados.

## Critério para promover uma capacidade ao produto

Uma análise só aparece como funcionalidade estável quando possui schema validado, conjunto de avaliação, limites conhecidos, fallback, texto revisado e monitoramento. Caso contrário, deve permanecer marcada como experimental ou fora do V1.
