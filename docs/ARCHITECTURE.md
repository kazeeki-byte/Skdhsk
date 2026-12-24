# Arquitetura do SPHubs Gerenciador (0.9.2.0)

## Regra de ouro

O Tampermonkey continua baixando **um arquivo só**, `sphubs-gerenciador.user.js`, da mesma URL. Esse arquivo é a concatenação, byte a byte, dos pedaços em `src/` na ordem de `src/ordem.json`. Não existe módulo, `import`, bundler, dependência nem objeto global novo: todos os pedaços continuam dentro do mesmo IIFE e enxergam as mesmas variáveis de antes.

## Como alterar

1. Edite o pedaço em `src/`.
2. `node tools/montar.cjs` (regrava `sphubs-gerenciador.user.js`).
3. `node tests/unit.cjs` e, para mudanças de comportamento, `node tests/atendimento.cjs`.
4. Commit dos dois (`src/` e o `.user.js`).

`node tools/montar.cjs --check` falha se o `.user.js` commitado não for igual à montagem, se `@version` for diferente de `VERSION` ou se a URL de atualização mudar. O GitHub roda essa conferência e os testes rápidos em todo PR (`.github/workflows/conferir.yml`). A Action **não publica**: publicar continua sendo o merge na `main`, com o seu ok.

**Reversão:** reverter o commit. Como o `.user.js` continua commitado, a versão anterior volta a ser servida na hora, sem depender de montagem.

## Pedaços

| Arquivo | Linhas | Conteúdo |
|---|---|---|
| `00-cabecalho.user.js` | 12 | cabeçalho do Tampermonkey (`@version`, URLs) |
| `01-inicio-e-historico.js` | ~95 | abertura do IIFE e histórico de versões |
| `core/09-usuario.js` | ~70 | Usuário logado no CRM: `USERS` (liberados), `ME_ID`, `ME_NAME`, `ME_SHORT`, `ME_TAG`, `ME_HELLO` e o armazenamento separado por usuário |
| `core/10-configuracao-e-falhas.js` | ~80 | `VERSION`, `DEFAULTS`, registro de falhas `fault()`, utilitários (`norm`, `fold`, `id`) |
| `core/11-som-trafego-silencio.js` | ~340 | som do Agenda360, controle de tráfego (`traffic`), silêncio global |
| `core/12-armazenamento-e-travas.js` | ~130 | `read`/`persistChecked`, `storageFault`, trava entre abas (`executionLock`) |
| `core/13-eventos-comerciais.js` | ~150 | 0.9.3.0: histórico comercial no IndexedDB (`evBuild`/`evCheck` puros, `evRecord`, `evAudit`, `evFromResult`, `evFromCadence`). Ver `docs/COMMERCIAL_EVENTS.md` |
| `crm/20-leitura-do-crm.js` | ~250 | painel base, leitura do card (`drawer`, `ownerOf`, `stageOf`, sinais do Kanban), esperas reativas |
| `agenda/30-fila-e-provas.js` | ~245 | fila de execução (`journal`), provas por atividade (`activityRows`, `exactNew`, `reconciliationProof`), `runOne` |
| `diagnostico/40-shadow-e-rastreio.js` | ~375 | Shadow Mode, rastreio nativo, diagnóstico único (`exportReport`) |
| `ui/50-painel.js` | ~120 | áreas do painel, navegação, mini, seleção no Kanban |
| `diagnostico/41-sentinela.js` | ~95 | Sentinela (`sentinelStep` puro) e captura técnica |
| `crm/21-saneamento-e-assumir.js` | ~570 | saneamento, Assumir card, tags, responsável, confirmações de retorno |
| `financeiro/60-contrato.js` | ~270 | contrato no card de renovação (selo, ↻, Copiar dados) |
| `atendimento/70-acompanhamento.js` | ~385 | registro de acompanhamento, recarga da Central, conclusão nativa |
| `agenda/31-reagendar.js` | ~305 | Reagendar individual e as provas (inclui `activityItemProof`) |
| `agenda/32-lote.js` | ~540 | reagendamento em lote, Meus vencidos/sem compromisso |
| `atendimento/71-resultado-e-fila.js` | ~880 | faixa Resultado, atalhos, fila de marcados, prévia (`buildPreview`) |
| `comercial/80-cadencia.js` | ~405 | cadência de retomadas e resultados da cadência |
| `ui/51-meu-dia.js` | ~75 | aba Meu dia |
| `financeiro/61-pagamentos-e-ganho.js` | ~430 | Pagamentos e contratos, Conferir Ganho |
| `financeiro/62-monitor-pagamentos.js` | ~290 | 0.10.1.0: monitor de pagamentos (`monGroups`/`monLate`/`monVerdict` puros, leitura de Pagamentos e Faturas, card e contrato de cada pagamento novo) |
| `ui/52-faixa-e-tema.js` | ~27 | CSS da faixa única e tema |
| `comercial/81-renovacoes.js` | ~565 | análise de renovações, perda confirmada, observação do CRM |
| `comercial/82-perdas.js` | ~170 | 0.9.4.0: motivos de perda (`lossClassify`/`lossIndicators` puros, captura, importação só leitura, área Perdas). Ver `docs/LOSS_REASONS.md` |
| `comercial/84-perdidos-lote.js` | ~300 | 0.10.5.0: perdidos em lote (`plReason`/`plBefore`/`plFields`/`plState` puros, conferência em bloco, envio direto e prova depois) |
| `comercial/83-desempenho.js` | ~330 | 0.9.5.0: desempenho e funil (`dsPeriod`/`dsTimelineEvents`/`dsIndicators` puros, leitura só do histórico de etapas do CRM, área Desempenho). Ver `docs/PERFORMANCE_FUNNEL.md` |
| `janela/90-leitura.js`, `91-gravacao.js`, `92-janela.js` | ~560 | 0.10.0.0: janela nova, aba Cadência. Leitura da carteira pelo servidor, fila de gravação por quadro escondido (`jnJobState` puro decide se repete, conclui ou dá como feito) e a tela |
| `crm/23-leitura-em-bloco.js` | ~65 | 0.10.3.0: leitura de até 100 cards por pedido (`crmBlock`) e regras puras de comparação e prova (`bloco`); usada pelo lote e pela janela |
| `crm/24-saneamento-direto.js` | ~230 | 0.10.4.0: conferência e execução do Saneamento sem abrir os cards (`sanPrepare`, `sanExecute`), com releitura antes e prova depois |
| `crm/25-filtrar-e-marcar.js` | ~165 | 0.10.6.0: Filtrar e marcar (`ffQuery`/`ffApplied`/`ffKeep`/`ffSnapshot` puros, contagem por `kanban/data` e `kanban/stage_cards`, filtro na tela do CRM) |
| `crm/22-paineis-e-reagendar-nativo.js` | ~120 | recolher painéis do CRM, correções da janela Reagendar nativa, inicialização |

Os cortes respeitam a ordem original. Como tudo roda no mesmo escopo, a ordem importa para `const`/`let` usados durante a carga (não para chamadas dentro de funções).

## Dependências observadas (referências a nomes declarados em outro pedaço)

- Base usada por todos: `configuracao-e-falhas`, `leitura-do-crm`, `armazenamento-e-travas`, `painel`.
- `saneamento-e-assumir` virou um "hub": `verifyDrawer`, `sanSnapshot`, `checkedLive` e afins são usados por acompanhamento (27 referências), lote (16), contrato (9). Primeiro candidato a separar em `crm/card.js` (leitura e conferência do card) e `crm/saneamento.js` (gravação).
- `fila-e-provas` ↔ `shadow-e-rastreio` (33 referências): a prova e o rastreio estão acoplados.
- `lote` depende de `reagendar` (21): o lote reaproveita o caminho individual, como deve.

## Estado compartilhado (o maior risco)

Variáveis de módulo mutáveis lidas por quase tudo: `busy`, `scanning`, `stopScan`, `pauseScan`, `journal`, `sanLog`, `pid`, `rows`, `quickRunning`, `followRunning`, `resultRunning`, `rescheduleActive`, `executionOwned`, `storageFault`. São elas que garantem "uma operação por vez" junto com `executionLock` (Web Locks entre abas). Por isso a extração é gradual e mantém o mesmo escopo; trocar por objetos de estado só depois de testes que cubram cada flag.

## Funções grandes (caracteres)

`openSale` 16k, `startNativeTrace` 11k, `resultSync` 11k, `startGlobalSilence` 11k, `cadSync` 10k, `followSync` 10k, `rbOne` 9,5k, `quickClaim` 6,8k, `buildPreview` 6,5k, `renderRenewals` 6,4k. Várias estão escritas em uma linha só, o que esconde o tamanho real na contagem de linhas.

## Funções puras testadas fora do navegador

Marcadas com `// <pure:nome>` … `// </pure:nome>` e carregadas por `tests/unit.cjs`: `sentinel`, `ctrAge`, `activityProof`. Próximas candidatas: `cadCfg`/`cadState`/`followDate`, `ctrParse`/`ctrText`, `issueCode`, `faultHint`, `validRecord`.

## Próximos passos de arquitetura (0.9.2.x, um por vez)

1. Separar leitura do card do saneamento (`crm/card.js`).
2. Juntar as chaves de armazenamento (25) num só lugar, com o formato de cada uma.
3. Marcar mais funções puras e cobrir com testes rápidos.
4. Nomes repetidos em escopos diferentes (`read`, `render`, `mark`, `inspect`, `observe`, `save`, `field`) não conflitam hoje; cuidado ao mover código entre pedaços.
