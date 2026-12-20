# Roadmap pós 0.9

| Versão | Conteúdo | Estado |
|---|---|---|
| 0.9.1.0 | Sentinela corrigida, contrato com horário e ↻, registro central de falhas, catch críticos registrando, `VERSION`/`ME_ID` centralizados, `tests/unit.cjs` | publicado (PR 47) |
| 0.9.1.1 | Prova do Reagendar com várias atividades pelo GET da Central | testado o formato no CRM real; este PR |
| 0.9.2.0 | Arquitetura: `src/` em arquivos por área, montagem do `.user.js` por script Node sem dependências, GitHub Action que só confere (não publica) que o arquivo montado é igual ao commitado. O arquivo publicado e a URL de atualização não mudam | planejado |
| 0.9.3.0 | Histórico de eventos comerciais (IndexedDB, local, deduplicado por ID determinístico) | planejado |
| 0.9.4.0 | Motivos de perda: investigar a janela Perdido no CRM real (só leitura) e mapear para categorias | planejado |
| 0.9.5.0 | Desempenho e funil comercial (subárea de Meu dia ou Mais) | planejado |
| 0.9.6.0 | Auditoria dos indicadores com amostras reais | planejado |

Fora do escopo agora: ver seção 7 do plano (IA, WhatsApp automático, servidor, Google, pontuação, backup completo).

## Arquitetura (resumo da análise para a 0.9.2)

- 576 funções num IIFE; 252 `const` e 34 `let` no nível do módulo; 25 chaves de `localStorage`/`sessionStorage`.
- Maiores funções (caracteres): `openSale` 16k, `startNativeTrace` 11k, `resultSync` 11k, `startGlobalSilence` 11k, `cadSync` 10k, `followSync` 10k, `rbOne` 9,5k.
- Estado compartilhado mutável: `busy`, `scanning`, `stopScan`, `journal`, `sanLog`, `pid`, `rows`, `quickRunning`, `followRunning`. Quase toda operação lê vários deles; é o principal acoplamento e o motivo de a extração ser gradual.
- Nomes repetidos em escopos diferentes (`read`, `render`, `mark`, `inspect`, `observe`, `save`, `field`): atenção ao separar em arquivos.
- Primeiras extrações seguras (funções puras, já com testes rápidos possíveis): Sentinela (feito), datas e cadência (`cadCfg`, `cadState`, `followDate`), `ctrParse`/`ctrText`, `issueCode`, `faultHint`, validações de registro (`validRecord`).
- Montagem proposta: `src/*.js` concatenados em ordem fixa dentro do mesmo IIFE, cabeçalho do Tampermonkey gerado a partir de `VERSION`. Reversão: o `.user.js` continua commitado; voltar = reverter o commit.
