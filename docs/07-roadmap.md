# Roadmap e validação

## Estratégia

O produto cresce em quatro fases. Cada passagem depende de evidência, não apenas de entrega técnica.

## Fase 1 — V1 pessoal

**Objetivo:** construir a menor experiência completa e segura.

Entregas:

- autenticação, consentimentos e conta;
- entrevista e scan experimental;
- plano de treino versionado;
- execução e histórico de treino;
- peso, evolução e fotos opt-in;
- refeição por foto com revisão;
- logs de IA e safety flags;
- exclusão e exportação básicas.

Saída da fase: as jornadas funcionam no uso real e os benchmarks mínimos de IA estão documentados.

## Fase 2 — validação por 60–90 dias

**Objetivo:** descobrir se o produto cria recorrência e melhora decisões.

Rotina de avaliação:

- revisão semanal de fricções e falhas;
- registro de toda correção feita à IA;
- entrevista curta consigo mesmo a cada duas semanas, separando percepção de evidência;
- análise mensal de semanas úteis, aderência e tempo de registro;
- nenhuma expansão grande antes de quatro semanas de uso.

Critérios indicativos para avançar:

- uso consistente por pelo menos oito das doze semanas;
- plano consultado e treinos registrados sem depender de lembrete externo;
- correções de refeição aceitáveis para uso cotidiano;
- ao menos uma revisão de plano percebida como útil;
- ausência de falha crítica de privacidade ou segurança;
- proposta de valor explicável em uma frase baseada no uso real.

## Fase 3 — soft launch

**Objetivo:** verificar se a utilidade se transfere a outras pessoas.

- grupo pequeno e próximo, com consentimento e suporte direto;
- onboarding observado;
- instrumentação de ativação e retenção;
- canal rápido para reportar análise inadequada;
- revisão jurídica e operacional antes de ampliar acesso;
- cobrança ainda pode permanecer desligada até existir sinal de retenção.

## Fase 4 — distribuição e monetização

**Objetivo:** crescer com retenção conhecida.

- conteúdo orgânico em marca própria LinesFit;
- mídia paga contínua com orçamento e payback limitados;
- preço de referência entre R$29 e R$39 por mês, validado por teste real;
- meta econômica de aproximadamente 285 assinantes a R$35 para alcançar R$10 mil de MRR;
- wedge de treino e evolução física; alimentação como segundo motor de aquisição.

## Hipóteses a validar

| Hipótese | Evidência esperada |
|---|---|
| A evolução visual cria recorrência | retorno periódico à timeline e novos registros |
| O foco muscular sugerido é útil | usuário aceita e executa ajustes relacionados |
| Foto reduz atrito alimentar | registro mais frequente que entrada manual |
| Comida brasileira diferencia | menos correções em pratos locais que benchmarks gerais |
| Rastreabilidade aumenta confiança | usuário consulta justificativa e aceita mais ajustes |
| Há disposição a pagar | conversão em oferta real, não apenas resposta a pesquisa |

## Decisões já tomadas

- LinesFit é marca independente.
- Sem vídeo automático no V1.
- ~~Sem avatar 3D no V1.~~ Revisto em 25/12/2026: holograma 3D procedural do corpo, dirigido por medidas reais (ver doc 08).
- Coach de IA agêntico e contínuo entra no V1 (ver doc 08).
- Gateway de modelos: kie.ai (OpenRouter como alternativa).
- Sem paywall durante a validação pessoal.

## Riscos principais

- baixa estabilidade das análises corporais;
- falsa sensação de precisão em macros e gordura corporal;
- custo ou latência inviável de visão em fluxo síncrono;
- armazenamento acidental de imagens sem consentimento;
- escopo crescer antes de provar recorrência;
- aquisição funcionar antes de retenção, mascarando produto fraco.

## Próxima sequência de trabalho

1. Executar benchmark de estabilidade do scan.
2. Desenhar fluxos de onboarding, Hoje e execução de treino em baixa fidelidade.
3. Definir schemas e regras de segurança.
4. Modelar banco e contratos.
5. Implementar a fatia vertical: entrevista → plano → treino concluído.
6. Adicionar evolução física.
7. Adicionar alimentação com conjunto de avaliação brasileiro.
8. Iniciar a janela formal de 60–90 dias.
