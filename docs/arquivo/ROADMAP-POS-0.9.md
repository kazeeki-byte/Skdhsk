> **Arquivado em 25/12/2026.** Plano que levou da 0.9.1 à 0.9.6, já cumprido ou superado. O atual está em [ROADMAP.md](../ROADMAP.md).

# Roadmap pós 0.9

| Versão | Conteúdo | Estado |
|---|---|---|
| 0.9.1.0 | Sentinela corrigida, contrato com horário e ↻, registro central de falhas, catch críticos registrando, `VERSION`/`ME_ID` centralizados, `tests/unit.cjs` | publicado (PR 47) |
| 0.9.1.1 | Prova do Reagendar com várias atividades pelo GET da Central | publicado (PR 48) |
| 0.9.2.0 | Arquitetura: `src/` em 22 pedaços, `tools/montar.cjs` sem dependências, Action que só confere. Arquivo publicado idêntico (byte a byte) ao da 0.9.1.1 fora a versão. Ver `docs/ARCHITECTURE.md` | publicado (PR 49) |
| 0.9.3.0 | Histórico de eventos comerciais (IndexedDB, local, deduplicado por ID determinístico). Ver `docs/COMMERCIAL_EVENTS.md` | publicado (PR 50 e 51) |
| 0.9.4.0 | Motivos de perda: leitura do CRM, categorias, evento no histórico, importação das antigas e área Perdas. Ver `docs/LOSS_REASONS.md` | publicado (PR 52) |
| 0.9.4.1 | Conferir ganho e Preparar venda no cabeçalho do card, ao lado do Ganho do CRM | PR 53 (entra junto na 0.9.5.0) |
| 0.9.5.0 | Desempenho e funil (Mais ▾ → Desempenho) com o histórico de etapas do próprio CRM. Ver `docs/PERFORMANCE_FUNNEL.md` | este PR |
| 0.9.6.0 | Auditoria dos indicadores com amostras reais | planejado |

Fora do escopo agora: ver seção 7 do plano (IA, WhatsApp automático, servidor, Google, pontuação, backup completo).

## Arquitetura (resumo da análise para a 0.9.2)

- 576 funções num IIFE; 252 `const` e 34 `let` no nível do módulo; 25 chaves de `localStorage`/`sessionStorage`.
- Maiores funções (caracteres): `openSale` 16k, `startNativeTrace` 11k, `resultSync` 11k, `startGlobalSilence` 11k, `cadSync` 10k, `followSync` 10k, `rbOne` 9,5k.
- Estado compartilhado mutável: `busy`, `scanning`, `stopScan`, `journal`, `sanLog`, `pid`, `rows`, `quickRunning`, `followRunning`. Quase toda operação lê vários deles; é o principal acoplamento e o motivo de a extração ser gradual.
- Nomes repetidos em escopos diferentes (`read`, `render`, `mark`, `inspect`, `observe`, `save`, `field`): atenção ao separar em arquivos.
- Primeiras extrações seguras (funções puras, já com testes rápidos possíveis): Sentinela (feito), datas e cadência (`cadCfg`, `cadState`, `followDate`), `ctrParse`/`ctrText`, `issueCode`, `faultHint`, validações de registro (`validRecord`).
- Montagem proposta: `src/*.js` concatenados em ordem fixa dentro do mesmo IIFE, cabeçalho do Tampermonkey gerado a partir de `VERSION`. Reversão: o `.user.js` continua commitado; voltar = reverter o commit.
