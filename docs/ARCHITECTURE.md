# Arquitetura do SPHubs Gerenciador (0.12.0.0)

Atualizado em 24/12/2026, na auditoria integral. Substitui a versão de 0.9.2.0.

## Regra de ouro

O Tampermonkey baixa **um arquivo só**, `sphubs-gerenciador.user.js` (978 KB), sempre da mesma URL. Ele é a junção, byte a byte, dos 40 pedaços de `src/`, na ordem de `src/ordem.json`. Não há bundler, dependência, servidor nem custo. Todos os pedaços vivem dentro da mesma função e enxergam as mesmas variáveis.

**Para mudar algo:** edite o pedaço em `src/`, rode `node tools/montar.cjs`, depois os testes (`tests/README.md`), e faça o commit dos dois. Nunca edite o `.user.js` direto: `node tools/montar.cjs --check` e o GitHub recusam. **Publicar** é mesclar na `main`, só com o "pode publicar" do Caio. **Voltar atrás** é reverter o commit.

## Visão geral

```mermaid
flowchart LR
  subgraph Tela
    I[Interface nova<br/>95 a 98] --- P[Painel antigo<br/>20 a 25, 30 a 32, 50 a 52, 70, 71]
  end
  I --> A[Regras das ações<br/>92, 80, 95]
  A --> Q[(Fila de gravação<br/>91)]
  I --> L[Leitura da carteira<br/>90]
  M[Monitor de pagamentos<br/>62] --> C
  L --> C[Pedidos ao CRM<br/>14]
  Q --> C
  P --> C
  C --> T[Proteção de tráfego<br/>11] --> CRM[(CRM)]
  L <--> O[Outras abas<br/>93]
  Q <--> O
  M <--> O
```

O CRM atende **um pedido por vez** para cada login (limite do servidor, não nosso). Por isso a regra que vale para tudo aqui é: pedir pouco, pedir leve e nunca pedir duas vezes a mesma coisa. Paralelizar não ajuda: 12 históricos ao mesmo tempo levaram 3,5 segundos, o mesmo que um atrás do outro (medido em 24/12/2026).

## Os pedaços

| Arquivo | KB | O que faz |
|---|---|---|
| `00-cabecalho.user.js` | 0,6 | Cabeçalho do Tampermonkey: versão e endereço de atualização. |
| `01-inicio.js` | 0,1 | Abertura do programa. |
| `core/09-usuario.js` | 3,4 | Quem está logado, quem pode usar (`USERS`) e o armazenamento separado por usuário. |
| `core/10-configuracao-e-falhas.js` | 8,9 | `VERSION`, funis, registro de falhas (`fault`) e utilitários (`norm`, `fold`, `id`, `reAll`). |
| `core/11-som-trafego-silencio.js` | 26,6 | Proteção de tráfego (`traffic`), silenciar avisos do CRM e som da agenda. |
| `core/12-armazenamento-e-travas.js` | 8,7 | Ler e guardar com conferência (`read`, `persistChecked`, `storedOnce`), trava de execução (`executionLock`), pendências por card. |
| `core/13-eventos-comerciais.js` | 14,1 | Histórico comercial no IndexedDB. Ver `COMMERCIAL_EVENTS.md`. |
| `core/14-pedidos-ao-crm.js` | 5,2 | As quatro portas para o CRM: dados, página, situação de um card e gravação. |
| `crm/20-leitura-do-crm.js` | 45,8 | Painel antigo (base), leitura do Kanban e do card na tela, esperas que acordam com mudanças da página. |
| `crm/23-leitura-em-bloco.js` | 3,1 | Até 100 cards seus num pedido (`crmBlock`) e as regras de comparação. |
| `crm/24-saneamento-direto.js` | 17,0 | Mudar responsável, tag e etapa sem abrir o card. |
| `agenda/30-fila-e-provas.js` | 33,6 | Fila antiga pelo formulário do CRM e as provas de gravação (`writeReply` é a prova pela resposta). |
| `diagnostico/40-shadow-e-rastreio.js` | 58,8 | Rastreio técnico das gravações antigas e o arquivo de diagnóstico. |
| `ui/50-painel.js` | 23,7 | Áreas do painel antigo e as caixas de marcar no Kanban. |
| `diagnostico/41-sentinela.js` | 11,6 | Sentinela: confere se os pontos do CRM de que dependemos continuam lá. |
| `crm/21-saneamento-e-assumir.js` | 60,4 | Regras de tag, responsável e etapa; conferência do card aberto (`verifyDrawer`, `sanSnapshot`); Assumir no painel antigo. |
| `financeiro/60-contrato.js` | 21,9 | Contrato no card de renovação. |
| `atendimento/70-acompanhamento.js` | 54,6 | Registro de acompanhamento no card e recarga da Central do CRM. |
| `agenda/31-reagendar.js` | 41,1 | Reagendar individual do painel antigo. |
| `agenda/32-lote.js` | 52,1 | Reagendar em lote do painel antigo; `rbPost` (adiar) e `rbBoardCard` (atualizar o card na tela) servem também à interface nova. |
| `atendimento/71-resultado-e-fila.js` | 65,5 | Faixa de resultado, Atender marcados, Preparar venda e WhatsApp do card. |
| `comercial/80-cadencia.js` | 65,1 | Regras da cadência, notas "Retomada N/M" e o painel da cadência no card. |
| `ui/51-meu-dia.js` | 7,2 | Meu dia do painel antigo. |
| `financeiro/61-pagamentos-e-ganho.js` | 31,9 | Contratos e faturas, Conferir ganho. |
| `financeiro/62-monitor-pagamentos.js` | 16,7 | Monitor de pagamentos (uma aba confere por todas). |
| `ui/52-faixa-e-tema.js` | 4,7 | Estilo da faixa do card. |
| `comercial/81-renovacoes.js` | 40,8 | Análise de renovações, perda percebida no CRM e telefone. |
| `comercial/82-perdas.js` | 16,0 | Motivos de perda. Ver `LOSS_REASONS.md`. |
| `comercial/84-perdidos-lote.js` | 22,5 | Perdidos em lote do painel antigo e as regras da perda, usadas também pela interface nova. |
| `crm/25-filtrar-e-marcar.js` | 12,8 | Páginas do quadro (`ffPages`), filtros do CRM e marcar pelo filtro. |
| `comercial/83-desempenho.js` | 29,3 | Funil e desempenho. Ver `PERFORMANCE_FUNNEL.md`. |
| `janela/90-leitura.js` | 16,9 | Leitura da carteira: lista do Kanban, histórico só de quem mudou, cache por card. |
| `janela/91-gravacao.js` | 23,5 | Fila de gravação: um registro por pedido, envio direto, reserva pelo formulário, reenvio seguro. |
| `janela/92-janela.js` | 32,8 | Regras de cada ação da cadência (`JN_ACTS`), Desfazer e a tabela antiga da cadência. |
| `janela/93-entre-abas.js` | 2,2 | O que uma aba leu ou gravou passa para as outras. |
| `interface/95-gravar.js` | 14,9 | Perdido, tag, responsável e etapa pela fila; cards de todos do funil; card aberto por link. |
| `interface/96-app.js` | 31,1 | As quatro abas e Ajustes. |
| `interface/97-fichas.js` | 18,3 | As fichas de cada ação. |
| `interface/98-janela-e-card.js` | 20,7 | Lugar da janela, barra dos marcados, botões dentro do card e o acompanhamento da tela. |
| `crm/22-paineis-e-reagendar-nativo.js` | 13,6 | Recolher painéis do CRM, correções do Reagendar nativo e a partida do programa. |

## Como um atendimento é gravado

1. A ação (`JN_ACTS` em `92`) calcula o novo estado e monta o pedido: card, nota, data e compromisso atual.
2. O pedido ganha um registro próprio no navegador (`sphubs-janela-pedido-…`). Em lote, espera 6 segundos pelo Desfazer; um cliente só vai direto.
3. Uma aba por vez trabalha na fila (trava `sphubs-janela-fila`). Se ela fechar, outra continua.
4. O card é lido no CRM (`bootstrap/ID`). Se o compromisso não for o que você viu na tela, para e avisa.
5. `save_interaction`, depois `complete_activity` do compromisso anterior. A resposta do CRM serve de prova quando traz o card, o número e a data certos (`writeReply`). Senão, o card é relido.
6. Confirmado: cadência, resultado do dia e agenda são guardados, e as outras abas recebem o card novo.

**Se algo falha:** recusa clara para na hora, com o motivo. Sem internet, nada sai. Resposta perdida: o card é relido por até 90 segundos; se a gravação não estiver lá, vai mais uma vez com a mesma chave; se falhar de novo, espera você em Para conferir. O envio direto recusado passa pelo formulário do próprio CRM num quadro escondido, e a versão segue só por ele.

## Como a carteira é lida

1. `kanban/data` com os seus cards (até 100 por etapa) e `stage_cards` para o resto.
2. Cada card traz `updated_at` e `next_due_at`. Se forem iguais aos guardados, o histórico não é pedido.
3. Cards novos ou mudados: `timeline/ID`, um por vez.
4. Depois, os cards de todos do funil, para Clientes e "de quem saiu".

Uma aba lê por vez (`sphubs-janela-leitura`); a que esperou recebe pronto. `updated_at` muda com contato, compromisso, etapa e dono, e não muda com tag (medido).

## Travas entre abas (Web Locks)

| Trava | Para quê |
|---|---|
| `sphubs-reads-826` | Um pedido ao CRM por vez, com 125 ms entre eles |
| `sphubs-execution-v040` | Uma operação que grava por vez |
| `sphubs-janela-fila` | Uma aba trabalha na fila de gravação |
| `sphubs-janela-leitura` | Uma aba lê a carteira |
| `sphubs-monitor` | Uma aba confere pagamentos |

Entre abas também: canal `sphubs-abas-<usuário>` (`oi`, `lista`, `quadro`, `card`, `pagamentos`, `fim`), só na memória.

## Rotas do CRM

| Rota | Uso | Tempo visto no CRM real |
|---|---|---|
| `GET kanban/data` | Lista de cards | 0,56 s (92 cards), 0,86 a 1,1 s (121) |
| `GET kanban/stage_cards` | Resto de uma etapa | 0,4 a 0,94 s |
| `GET opportunity_center/bootstrap/ID` | Situação do card com 15 registros do histórico | 0,42 s, 10 a 29 KB |
| `GET opportunity_center/load/ID` | O mesmo mais o HTML do card; só quando o formulário é necessário | 0,42 s, 70 a 117 KB |
| `GET opportunity_center/timeline/ID` | Histórico maior | 0,24 a 0,3 s |
| `POST kanban/cards-status` | Até 100 cards seus de uma vez; conferência de lotes | 2,3 a 3,9 s com 100 |
| `POST save_interaction/ID` | Registrar | 0,5 a 0,74 s |
| `POST complete_activity/ID` | Concluir compromisso | 0,56 a 1,14 s |
| `POST postpone_activity/ID` | Adiar | lote real: 1,4 s por card, com as conferências |
| `POST mark_lost/ID` | Perder | lote real: 1,2 s por card, com as conferências |
| `POST update_opportunity/ID`, `sync_tags/ID`, `move_stage/ID` | Responsável, tag e etapa | não medido |

Medições de 22 a 24/12/2026, só leitura ou em gravações feitas pelo Caio.

## O que fica guardado no navegador

Nada de telefone, documento, e-mail ou conversa. Usuários diferentes têm chaves separadas (`sphubs-u<nº>|`).

| Chave | Conteúdo |
|---|---|
| `sphubs-cadencia-v085`, `sphubs-cadencia-ajustes-v085`, `sphubs-cadencia-resultados-v087` | Tentativas por card, dias da cadência e resultados |
| `sphubs-janela-pedido-<nº>` | Um pedido de gravação (com o texto da nota, até o CRM confirmar) |
| `sphubs-janela-cards-v1` | Histórico resumido por card, com a marca da última mudança |
| `sphubs-janela-direta-v1` | Versão em que o envio direto foi recusado |
| `sphubs-resultados-v070`, `sphubs-retorno-padrao-v1`, `sphubs-interface-v1` | Resultado do dia, retorno padrão, posição e modo da janela |
| `sphubs-monitor-pagamentos-v1`, `sphubs-monitor-auto-v1` | Pagamentos vistos e conferência automática |
| `sphubs-rb-*` | Lote de reagendar do painel antigo |
| `sphubs-saneamento-journal-v050`, `sphubs-card-holds-v063`, `sphubs-agenda-holds-v063`, `sphubs-carteira-*` | Lotes, pendências, critérios e observações do painel antigo |
| `sphubs-net-*` | Pausas da proteção de tráfego |
| `sphubs-falhas-v1` | Registro técnico de falhas |
| `sphubs-precos-v078-*` | Tabela de preços de Preparar venda |
| IndexedDB `sphubs-eventos` | Histórico comercial |

## O que roda sozinho

| Intervalo | O quê | Onde |
|---|---|---|
| 0,4 s | Acompanhar a tela na interface nova | `98` |
| 0,5 s | Botões Pausar e Parar do painel antigo, só aberto | `50` |
| 0,65 s | Silenciar avisos, só com a aba à vista | `11` |
| 0,75 s | Painéis e faixa do card, só com card aberto | `22` |
| 4 s | Sentinela | `41` |
| 5 s | Ver se é hora de conferir pagamentos (a cada 15 min) | `62` |
| 15 s | Resumo do painel antigo recolhido | `50` |

Fora da tela, um worker mantém o ritmo dos lotes; o resto pausa.

## Decisões e motivos

- **Um arquivo, sem servidor.** Restrição do projeto. Backup, uso em outro computador e trabalho com o CRM fechado ficam limitados por isso.
- **A tentativa mora na nota do CRM** ("Retomada N/M"), não no navegador. Por isso ela aparece em outro computador.
- **A resposta do CRM é a prova**, com três conferências (card, número, data). Na dúvida, relê. Nunca se supõe que gravou.
- **O envio direto usa os campos do botão do CRM**, incluindo a chave contra repetição. A cópia escondida é só reserva.
- **O painel antigo continua montado.** A faixa do card (contrato, cadastro, Preparar venda) ainda usa partes dele. É a maior dívida técnica.

## Dívidas conhecidas

1. Duas interfaces. O painel antigo e as suas três filas (`30`, `32`, `21`) repetem o que a interface nova faz. Retirar depende do Caio confirmar que não usa.
2. Estado solto compartilhado (`busy`, `scanning`, `journal`, `sanLog`, `quickRunning`…) no painel antigo. A interface nova usa `jnRun`, `jnRead`, `ifV`.
3. Funções longas: `openSale`, `startNativeTrace`, `startGlobalSilence`, `resultSync`, `cadSync`, `followSync`.
4. Nomes de atendentes e tags escritos no programa (`SAN_OWNERS`, `SAN_OWNER_TAG`, `IF_LEFT`). As etapas já vêm do CRM.
5. Histórico comercial sem cópia fora do navegador.
