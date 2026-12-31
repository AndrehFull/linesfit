# Privacidade e segurança

## Classificação

Fotos corporais, peso, medidas, restrições, dores e hábitos alimentares são dados de alta sensibilidade para o produto. Devem receber controles mais rigorosos que dados comuns de interface, mesmo quando a classificação jurídica específica variar.

## Padrões de privacidade

- a foto é descartada após a análise por padrão;
- análise e armazenamento usam consentimentos separados;
- nenhuma caixa de opt-in vem marcada;
- finalidade e retenção aparecem antes do envio;
- histórico de fotos pode ser desligado sem impedir o uso das demais funções;
- exclusão deve remover banco, objetos e derivados identificáveis;
- treinamento de modelos com dados do usuário não faz parte do consentimento padrão.

## Ciclo de vida da imagem

1. Captura local com orientação clara.
2. Remoção de metadados desnecessários, incluindo EXIF.
3. Upload autenticado para chave opaca e temporária.
4. Validação de tipo real, tamanho e dimensões.
5. Análise pelo provedor aprovado.
6. Persistência do JSON mínimo necessário.
7. Exclusão do objeto temporário e registro da operação.
8. Se houver opt-in, movimentação controlada para armazenamento de histórico com retenção explícita.

URLs de acesso são assinadas, curtas e geradas sob autorização. Buckets não são públicos. Criptografia at-rest e TLS são obrigatórios.

### Avaliação corporal (implementado)

- O rosto é coberto no aparelho, antes do envio; a foto original não sai dele. Quem confirma a posição da tarja é a pessoa.
- A API remove EXIF e qualquer dado depois do fim da imagem. Só para maiores de 18 anos.
- A análise usa um modelo da OpenAI (GPT) por meio do kie.ai: três leituras da mesma foto, e só entra a medida que se repete.
- Foto de comida no chat do coach: exige `ai_analysis`, vai só para a IA e é descartada; na conversa fica apenas "[1 foto]".
- `ai_analysis` libera o envio ao provedor de IA; `photo_storage` libera guardar. Sem o segundo, a foto é descartada após a análise.
- As fotos não têm endereço público nem assinado: saem só por `GET /v1/body/photos/:id`, para o dono logado, sem cache.
- Retirar `photo_storage`, apagar a avaliação ou excluir a conta apaga os arquivos. A cópia do banco não contém fotos.
- O provedor pode recusar fotos corporais. A recusa não é repetida nem contornada: ficam as fotos (se autorizadas) e as medidas de fita.

## Consentimento

Registrar versão do texto, finalidade, decisão, data e origem. Revogar consentimento deve interromper novos tratamentos dependentes dele e iniciar a exclusão aplicável. Mudança material de finalidade exige novo consentimento.

## Autorização

- autenticação real desde o primeiro deploy;
- cookies de sessão seguros e proteção contra CSRF conforme a estratégia adotada;
- isolamento obrigatório por tenant;
- menor privilégio para banco, storage e serviços;
- segredos fora do repositório e com rotação;
- ações sensíveis, como exportar ou excluir, exigem reautenticação quando apropriado.

## Provedores de IA

Antes de habilitar um modelo, registrar:

- quais dados recebe;
- região e prazo de retenção;
- uso ou não para treinamento;
- subprocessadores relevantes;
- opções de zero data retention;
- procedimento de incidente e exclusão.

Enviar apenas o necessário. Identidade, e-mail e outros atributos não acompanham a imagem quando não forem essenciais.

## Segurança de upload

- allowlist de formatos efetivamente decodificados;
- limite de bytes, pixels e quantidade;
- nome fornecido pelo usuário nunca vira chave de storage;
- processamento isolado e sem execução de conteúdo;
- proteção contra abuso, repetição e custo excessivo;
- limpeza idempotente de arquivos órfãos.

## Direitos do usuário

Disponibilizar acesso, correção, exportação e exclusão. A interface informa o que será apagado, o que precisa ser retido por obrigação e o prazo esperado. A exclusão completa deve ser testável e auditável.

## Alertas de segurança humana

Gatilhos devem cobrir ao menos:

- dor aguda, piora persistente ou suspeita de lesão;
- sintomas que indiquem necessidade de avaliação médica;
- restrições incompatíveis com o treino proposto;
- metas energéticas extremas ou perda de peso acelerada;
- linguagem sugestiva de transtorno alimentar ou sofrimento relevante;
- pedidos de diagnóstico ou prescrição clínica.

Ao acionar uma regra, o sistema não dramatiza nem diagnostica. Explica o limite, suspende a recomendação de risco e orienta a procurar profissional adequado. Situações potencialmente urgentes devem apresentar orientação de emergência apropriada à localidade.

## Resposta a incidentes

Manter procedimento para contenção, preservação de evidências, avaliação de impacto, rotação de credenciais, comunicação e prevenção de recorrência. Logs de auditoria não devem virar uma segunda cópia de conteúdo sensível.

## Checklist para produção

- threat model dos fluxos de foto e autenticação;
- teste de isolamento entre tenants;
- política de retenção automatizada;
- backup criptografado e restauração testada;
- inventário de provedores e dados enviados;
- exclusão ponta a ponta testada;
- redaction em logs e monitoramento;
- termos, privacidade e disclaimers revisados por profissional qualificado antes do lançamento público.
