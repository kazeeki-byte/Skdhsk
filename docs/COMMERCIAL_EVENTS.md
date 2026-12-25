# Histórico de eventos comerciais

Criado na 0.9.3.0. Conferido em 25/12/2026 e válido para a 0.12.0.0.

O Gerenciador guarda, em ordem, os acontecimentos comerciais de cada card. Esse registro continua valendo quando o card muda de etapa depois. **Resultados**, na interface nova, e **Perdas** e **Desempenho**, no painel antigo, leem daqui.

## Onde fica

- **IndexedDB** do navegador, no domínio do CRM: banco `sphubs-eventos`, store `eventos`, chave `eventId`.
- Índices: `ciclo` (cycleId), `gravado` (recordedAt) e `tipo` (eventType).
- Resumo leve em `localStorage` (`sphubs-eventos-meta-v1`), só para a linha do Diagnóstico: total, dia do primeiro evento, contagem por tipo e falhas.
- Não há sincronização externa, servidor nem Google. Cada navegador tem o seu histórico.

### Por que IndexedDB e não localStorage

| Critério | localStorage (atual) | IndexedDB (eventos) |
|---|---|---|
| Capacidade | ~5 MB por domínio, dividido com todo o resto do Gerenciador | Centenas de MB; cresce sem disputar espaço |
| Desempenho | Lê e grava o JSON inteiro a cada mudança, de forma síncrona | Grava um evento por vez, de forma assíncrona, sem travar a tela |
| Consultas e índices | Nenhum; tudo em memória | Índices por card, data e tipo |
| Concorrência | Última escrita vence (perde dados entre abas) | Transação por evento; `add` recusa o mesmo id vindo de outra aba |
| Migração | Manual | `onupgradeneeded` por versão do esquema |
| Recuperação de falha | Uma gravação corrompida pode levar o JSON todo | Um evento por registro; falha não afeta os outros |

Os dados atuais (resultados, cadência, filas) **continuam** no localStorage. Nada foi migrado nem apagado.

## Estrutura do evento (esquema 1)

```js
{
  eventId,            // tipo:funil:card:chave, determinístico
  schemaVersion: 1,
  scriptVersion,      // versão do Gerenciador que gravou
  opportunityId,      // id do card no CRM
  pipelineId,         // 1 = Comercial, 2 = Renovações
  cycleId,            // funil:card. Cada renovação é um card novo no CRM, então o card já separa os ciclos
  eventType,
  occurredAt,         // quando aconteceu; null quando é desconhecido (nunca a data de hoje no lugar)
  recordedAt,         // quando o Gerenciador gravou
  source,             // atendimento | classificacao | cadencia | reagendar | perdido | evento_crm | leitura_contrato
  confirmationStatus, // confirmado_crm | observado_crm | informado_usuario | inferido_local
  // só quando se aplica:
  activityId, cadenceType, attemptNumber, channel, dueAt, result, contractId
}
```

`evBuild` monta o evento e descarta qualquer outro campo. `evCheck` confere a qualidade de um evento gravado. As duas funções são puras e ficam no bloco `// <pure:eventos>`, com testes em `tests/unit.cjs`.

Nunca são gravados: nomes, telefones, CPF/CNPJ, e-mail, texto das notas ou mensagens, valores de contrato, respostas do servidor, tokens.

## Eventos gravados desde a 0.9.3.0

| Evento | Quando | Status | Chave (deduplicação) |
|---|---|---|---|
| `tentativa_realizada` | Não atendeu (call) ou WhatsApp enviado, registrado e conferido no CRM | confirmado_crm | dia + tipo |
| `tentativa_realizada` (cadência) | A cadência avançou para a tentativa N depois de gravar no CRM | confirmado_crm | cadência + início + N |
| `proposta_enviada` | Resultado "Proposta enviada" registrado | confirmado_crm | dia |
| `negociacao_iniciada` | Resultado "Em negociação" registrado | confirmado_crm | dia |
| `cobranca_assinatura` | "Cobrei assinatura". É cobrança, **não** contrato assinado | confirmado_crm | dia |
| `cobranca_pagamento` | "Cobrei pagamento". É cobrança, **não** pagamento confirmado | confirmado_crm | dia |
| (os 6 acima, só classificação) | Card já atendido hoje e marcado só no Gerenciador | informado_usuario | mesma chave: não duplica |
| `atendimento_registrado` | Contato registrado sem resultado escolhido (agenda, fila) | confirmado_crm | dia |
| `compromisso_programado` | Próximo compromisso criado junto do registro | confirmado_crm | dia + data/hora do compromisso |
| `compromisso_reagendado` | Reagendar conferido (mesmo ID de atividade, nova data) | confirmado_crm | atividade + nova data/hora |
| `cadencia_iniciada` | Card incluído na cadência | informado_usuario | cadência + início |
| `cadencia_encerrada` | Respondeu, perdido ou removido da cadência | informado_usuario; inferido_local quando o encerramento foi automático; confirmado_crm quando veio do Perdido conferido | cadência + início |
| `resposta_confirmada` | Só quando o usuário marca "Respondeu" | informado_usuario | cadência + início |
| `oportunidade_perdida` | Perdido conferido pelo Gerenciador, ou evento `crm360:opportunity:lost` do CRM | confirmado_crm / observado_crm | dia |
| `venda_ganha` | Evento `crm360:opportunity:won` do CRM com id numérico | observado_crm | dia |
| `contrato_assinado` | Leitura do contrato mostra assinado | observado_crm, `occurredAt` null | id do contrato: reler não gera outro |

Regras respeitadas:

- Abrir card, abrir a janela de proposta e consultar o contrato não viram tentativa nem proposta.
- Proposta enviada e o encerramento automático da cadência por proposta, negociação ou cobrança **não** geram `resposta_confirmada`.

### Ainda não gravados (precisam de evidência que o Gerenciador não tem hoje)

- Oportunidade identificada.
- Atendimento iniciado.
- Compromisso concluído isolado.
- Pagamento confirmado.
- Oportunidade reaberta (o funil a reconhece pela etapa: volta de Ganho/Perdido para uma etapa aberta).
- Nova rodada de renovação.

## Acrescentados depois

| Evento | Versão | Quando | Status | Chave |
|---|---|---|---|---|
| `motivo_perda_identificado` | 0.9.4.0 | Perda lida no card (ao vivo ou importada) | confirmado_crm | data e hora da perda |
| `oportunidade_criada` | 0.9.5.0 | Leitura do histórico do CRM (item "Oportunidade criada") | observado_crm | `c` |
| `etapa_alterada` | 0.9.5.0 | Cada mudança de etapa registrada pelo CRM, com `fromStage`/`toStage` (ids) e a data real | observado_crm | id do item do histórico |
| `venda_ganha` (importado) | 0.9.5.0 | Ganho lido do card: `won_at` e valor final | observado_crm | dia do ganho (o mesmo do ganho ao vivo) |

## Integridade

- **Id determinístico + `add`**: a mesma confirmação gera sempre o mesmo `eventId`, e o IndexedDB recusa a segunda cópia (`ConstraintError`, tratado como "repetido", não como falha). Isso cobre:
  - reabrir o card;
  - recarregar a página;
  - processar de novo a fila;
  - recuperar uma confirmação;
  - duas abas gravando ao mesmo tempo.
- O primeiro registro vence e nunca é sobrescrito.
- **Escolha consciente**: o mesmo tipo de tentativa no mesmo card e no mesmo dia vira um evento só. Preferimos perder uma 2ª ligação no mesmo dia a contar em dobro.
- **Validação**: tipo, ids numéricos, status e datas são conferidos antes de gravar. Um evento inválido não é gravado e vai para o registro de falhas.
- **Esquema versionado**: `EV_SCHEMA` é a versão do banco. Cada versão nova acrescenta o que falta em `onupgradeneeded`, a partir de `oldVersion`, sem apagar eventos.
- **Nunca bloqueia o CRM**: `evRecord` é chamado depois que a gravação no CRM e o resultado local já foram confirmados. Ninguém espera por ele e ele nunca lança erro. Se falhar:
  - registra `fault('eventos', …, 'operacional')`;
  - conta no resumo;
  - avisa uma vez na aba: "O CRM já está salvo. Só o histórico comercial deste navegador não gravou o evento".
- **Correção e reconciliação**: ainda não há evento a corrigir. O caminho previsto é um evento de correção que aponta o `eventId` original, sem apagar nada.

## Onde ver

Em Ajustes → Diagnóstico → Compatibilidade com o CRM:

- Linha "Histórico comercial: N eventos registrados desde dd/mm neste navegador", com o aviso de falhas, se houver.
- Botão **Conferir histórico comercial**: lê todos os eventos e mostra quantos estão íntegros, quantos cards e a contagem por tipo.
- O diagnóstico único leva `events` só com contagens (sem ids de card).

## Apagar

O banco não interfere em nada se ficar sem uso. Para apagar: ferramentas do desenvolvedor do Chrome → Application → IndexedDB → `sphubs-eventos`. O que foi registrado aqui e não está no CRM (tentativas, respostas, cobranças) não volta.
