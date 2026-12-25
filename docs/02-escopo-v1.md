# Escopo e requisitos do V1

## Objetivo do V1

Validar por 60 a 90 dias se o LinesFit ajuda a manter uma rotina de treino e alimentação melhor informada. O V1 é pessoal, possui autenticação real e não possui paywall.

## Jornada principal

1. Criar conta e aceitar termos de uso e privacidade.
2. Informar objetivo, experiência, disponibilidade, equipamentos e restrições.
3. Realizar scan corporal opcional com fotos de frente, lado e costas.
4. Revisar as estimativas e corrigir informações quando aplicável.
5. Gerar um plano de treino rastreável.
6. Executar e registrar treinos.
7. Registrar peso, fotos de evolução e refeições.
8. Receber uma revisão periódica com mudanças propostas e justificativa.

## Onboarding

### Entrevista obrigatória

- objetivo principal e horizonte desejado;
- experiência de treino;
- dias e duração disponíveis;
- local e equipamentos;
- exercícios preferidos ou evitados;
- restrições, lesões, dores e acompanhamento profissional;
- dados necessários ao cálculo energético, com explicação de finalidade.

### Scan corporal opcional

- captura guiada de frente, lado e costas;
- instruções de distância, luz, postura e enquadramento;
- confirmação de que a análise é direcional;
- consentimento separado para analisar e para armazenar cada foto;
- resultado estruturado por região, simetria observável e faixa estimada de gordura;
- revisão antes de usar o resultado na geração do plano.

### Critérios de aceite

- o onboarding pode ser concluído sem armazenar fotos;
- o usuário pode voltar e editar respostas;
- falha na IA não perde entrevista nem consentimentos;
- toda recomendação indica quais entradas foram consideradas;
- restrições relevantes produzem alerta antes da geração.

## Treino e evolução física

### Funcionalidades

- gerar plano a partir da entrevista e do scan, quando disponível;
- visualizar treino do dia, exercícios, séries, repetições, carga e descanso;
- registrar conclusão, carga, repetições e percepção de esforço;
- trocar exercício com justificativa e preservar histórico;
- registrar peso e foto de evolução com periodicidade livre;
- exibir timeline e tendências;
- sugerir revisão do plano com base no histórico, nunca alterá-lo silenciosamente.

### Critérios de aceite

- plano inclui versão, data, origem e justificativa resumida;
- qualquer ajuste gera nova versão comparável à anterior;
- estimativa de gordura é sempre uma faixa;
- regiões menos desenvolvidas são descritas como foco sugerido;
- fotos só aparecem na timeline quando o opt-in de armazenamento estiver ativo.

## Alimentação

### Funcionalidades

- calcular meta energética inicial e macros com premissas visíveis;
- fotografar ou enviar foto de uma refeição;
- reconhecer itens, quantidades aproximadas e preparo provável;
- estimar calorias e macros em intervalos;
- permitir corrigir item, porção e método de preparo antes de salvar;
- mostrar o total diário e a distância da meta sem linguagem punitiva;
- recalibrar a meta somente após histórico mínimo definido.

### Critérios de aceite

- resultados de visão nunca são salvos como fato sem tela de revisão;
- pratos brasileiros frequentes fazem parte do conjunto de avaliação;
- baixa confiança é explicitada e solicita confirmação;
- meta diária mostra fórmula, atividade presumida e última atualização.

## Estados essenciais

Toda jornada deve prever: vazio, carregando, sucesso, erro recuperável, indisponibilidade da IA, baixa confiança, alerta de segurança e funcionamento com conexão instável.

## Fora do V1

- cobrança, assinatura e paywall;
- módulo financeiro;
- armazenamento de documentos e notas fiscais;
- vídeo automático de evolução;
- avatar corporal 3D;
- feed social, ranking ou comunidade;
- integração com wearables;
- fila assíncrona dedicada.

## Definição de pronto do V1

- jornadas principais funcionam em mobile e tablet;
- PWA instalável e utilizável em conexão instável nos fluxos sem IA;
- acessibilidade de teclado, contraste e redução de movimento verificadas;
- exclusão de conta e dados testada;
- logs de IA, versões de prompt e flags de segurança auditáveis;
- suite de validação das análises executada e documentada;
- nenhum texto comunica diagnóstico ou precisão profissional.
