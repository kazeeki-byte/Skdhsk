# Arquitetura do SPHubs Gerenciador (0.12.0.1)

Atualizado em 25/12/2026, no fim da auditoria integral e do ensaio no CRM real. Substitui a versão de 0.9.2.0.

## Regra de ouro

O Tampermonkey baixa **um arquivo só**, `sphubs-gerenciador.user.js` (1018 KB), sempre da mesma URL. Ele é a junção, byte a byte, dos 41 pedaços de `src/`, na ordem de `src/ordem.json`. Não há bundler, dependência, servidor nem custo. Todos os pedaços vivem dentro da mesma função e enxergam as mesmas variáveis.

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
| `core/11-som-trafego-silencio.js` | 27,9 | Proteção de tráfego (`traffic`), silenciar avisos do CRM e som da agenda. |
| `core/12-armazenamento-e-travas.js` | 8,7 | Ler e guardar com conferência (`read`, `persistChecked`, `storedOnce`), trava de execução (`executionLock`), pendências por card. |
| `core/13-eventos-comerciais.js` | 14,1 | Histórico comercial no IndexedDB. Ver `COMMERCIAL_EVENTS.md`. |
| `core/14-pedidos-ao-crm.js` | 5,9 | As quatro portas para o CRM: dados, página, situação de um card e gravação. Reconhece sessão encerrada (`crmLoggedOut`). |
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
| `agenda/32-lote.js` | 52,7 | Reagendar em lote do painel antigo; `rbPost` (adiar) e `rbBoardCard` (atualizar o card na tela) servem também à interface nova. |
| `atendimento/71-resultado-e-fila.js` | 65,5 | Faixa de resultado, Atender marcados, Preparar venda e WhatsApp do card. |
| `comercial/80-cadencia.js` | 65,8 | Regras da cadência, notas "Retomada N/M" e o painel da cadência no card. |
| `ui/51-meu-dia.js` | 7,2 | Meu dia do painel antigo. |
| `financeiro/61-pagamentos-e-ganho.js` | 31,9 | Contratos e faturas, Conferir ganho. |
| `financeiro/62-monitor-pagamentos.js` | 17,6 | Monitor de pagamentos (uma aba confere por todas, depois da leitura da carteira: `monYields`). |
| `ui/52-faixa-e-tema.js` | 4,7 | Estilo da faixa do card. |
| `comercial/81-renovacoes.js` | 40,8 | Análise de renovações, perda percebida no CRM e telefone. |
| `comercial/82-perdas.js` | 16,0 | Motivos de perda. Ver `LOSS_REASONS.md`. |
| `comercial/84-perdidos-lote.js` | 22,5 | Perdidos em lote do painel antigo e as regras da perda, usadas também pela interface nova. |
| `crm/25-filtrar-e-marcar.js` | 13,1 | Páginas do quadro (`boardStages`), filtros do CRM e marcar pelo filtro. |
| `crm/26-duplicados.js` | 6,3 | Regras e leitura do filtro Duplicados do Comercial. |
| `comercial/83-desempenho.js` | 29,3 | Funil e desempenho. Ver `PERFORMANCE_FUNNEL.md`. |
| `janela/90-leitura.js` | 19,4 | Leitura da carteira: funil da tela primeiro, histórico só de quem mudou, cache por card. |
| `janela/91-gravacao.js` | 32,4 | Fila de gravação: um registro por pedido, envio direto, reserva pelo formulário, conferência do lote em bloco, espera quando o CRM cai, reenvio seguro. |
| `janela/92-janela.js` | 33,4 | Regras de cada ação da cadência (`JN_ACTS`), Desfazer, proteção contra clique duplo (`uiTwice`) e a tabela antiga da cadência. |
| `janela/93-entre-abas.js` | 2,8 | O que uma aba leu ou gravou passa para as outras, e o que você faz pelos botões do próprio CRM também (`jnCrmDid`). |
| `comercial/85-resultados-do-crm.js` | 15 | Números da aba Resultados: vendas e perdas pela lista de oportunidades e leitura em bloco, contatos pelo histórico dos cards. Cópia em `sphubs-resultados-crm-v1`, que pode ser perdida sem prejuízo. |
| `comercial/86-copia-na-pasta.js` | 17 | Banco numa pasta escolhida pela pessoa (File System Access): um arquivo por assunto (`cpBanks`), o mais novo por cima (`cpJoin`), e a volta do que faltar. |
| `interface/94-avisos.js` | 14 | Central de avisos: assinaturas e pagamentos das notificações do CRM, com o número no sino. `Visto` marca também no CRM. |
| `interface/95-gravar.js` | 18,2 | Perdido, tag, responsável e etapa pela fila; cards de todos do funil; card aberto por link. |
| `interface/96-app.js` | 32,7 | As quatro abas e Ajustes. |
| `interface/97-fichas.js` | 18,7 | As fichas de cada ação. |
| `interface/98-janela-e-card.js` | 22,8 | Lugar da janela, barra dos marcados, botões dentro do card e o acompanhamento da tela. |
| `crm/22-paineis-e-reagendar-nativo.js` | 13,8 | Recolher painéis do CRM, correções do Reagendar nativo e a partida do programa. |

## Como um atendimento é gravado

1. O clique vale uma vez (`uiTwice`): o segundo de um clique duplo, ou o Enter segurado, é ignorado. Enquanto o botão do mouse está apertado, a lista não se redesenha.
2. A ação (`JN_ACTS` em `92`) calcula o novo estado e monta o pedido: card, nota, data nova, compromisso atual e a data dele.
3. O pedido ganha um registro próprio no navegador (`sphubs-janela-pedido-…`). Em lote, espera 6 segundos pelo Desfazer; um cliente só vai direto e passa na frente do que falta do lote.
4. Uma aba por vez trabalha na fila (trava `sphubs-janela-fila`), de preferência a do clique. Se ela fechar, outra continua.
5. O card é conferido no CRM (`bootstrap/ID`). Se o compromisso ou a data dele não forem os que você viu na tela, para e avisa.
6. `save_interaction`, depois `complete_activity` do compromisso anterior. A resposta do CRM serve de prova quando traz o card, o número e a data certos (`writeReply`). Senão, o card é relido.
7. Confirmado: cadência, resultado do dia e agenda são guardados, e as outras abas recebem o card novo.

**Em lote.** A partir de 6 cards, `jnPre` confere até 20 de uma vez, num pedido só. A conferência vale 15 segundos (`JN_PRE_MS`); passou disso, ou se o card foi mexido em qualquer aba ou pelos botões do CRM, ele é relido sozinho antes de gravar. No fim, outra leitura em bloco prova os que ficaram (`jnDefer`, `jnProve`); quem não aparece confirmado é relido um a um.

## Quando algo falha

| O que acontece | O que o Gerenciador faz |
|---|---|
| Recusa clara do CRM (400, 404, 405, 409, 422 ou "não aceito") | Põe o card em Para conferir, com o motivo. Os outros seguem. |
| Sem permissão num card (403) | Lê o card de novo para saber se o problema é só dele. É: fica de lado, sem recarregar a página. Três seguidas no mesmo lote: para o lote e mostra uma tela para todos. |
| Sem internet | Nada sai. A fila mostra que está esperando e volta sozinha. |
| CRM fora do ar | A fila inteira espera (`JN_DOWN`) e tenta de novo em intervalos. O card só leva a culpa se o CRM estiver respondendo a outras coisas. |
| Resposta perdida | O card é relido por até 90 segundos. Se a gravação não estiver lá, vai mais uma vez com a mesma chave. Se falhar de novo, espera você em Para conferir. |
| Gravou uma parte (nota entrou, compromisso anterior não concluiu) | Diz o que entrou e o que falta (`kind: parte`), e Tentar de novo faz só o que falta. |
| Sessão encerrada (401, 419 ou desvio para a entrada) | Pede para recarregar. Nada é repetido. |
| Envio direto recusado pelo formato | O card passa pelo formulário do próprio CRM num quadro escondido. Em 3 cards diferentes, a versão inteira passa a usar só o formulário. |

## Como a carteira é lida

1. `kanban/data` com os seus cards (até 100 por etapa) e `stage_cards` para o resto. O funil da tela vem primeiro (`jnBoard`). Na primeira leitura da aba, ele aparece assim que chega inteiro (`jnRead.have`), sem esperar o outro. Só a lista dos dois vale como carteira (`jnRead.complete`): até lá, nada guardado é apagado.
2. Cada card traz `updated_at` e `next_due_at`. Se forem iguais aos guardados, o histórico não é pedido.
3. Cards novos ou mudados: `timeline/ID`, um por vez.
4. Depois, os cards de todos do funil, para Clientes e "de quem saiu".
5. Só então a conferência automática de pagamentos, que espera a leitura por até 2 minutos (`monYields`).

A releitura acontece a cada 15 minutos com a tela à vista (`JN_FRESH`). Se falhar, tem hora marcada para tentar de novo: 30 segundos, 1 minuto, 2 minutos, até 5 (`ifV.again`). "Parar" espera 15 minutos. A lista antiga do CRM só entra se o Kanban mudar de formato ou falhar três vezes seguidas.

Uma aba lê por vez (`sphubs-janela-leitura`); a que esperou recebe pronto. `updated_at` muda com contato, compromisso, etapa e dono, e não muda com tag (medido).

## Travas entre abas (Web Locks)

| Trava | Para quê |
|---|---|
| `sphubs-reads-826` | Um pedido ao CRM por vez, com 125 ms entre eles |
| `sphubs-execution-v040` | Uma operação que grava por vez |
| `sphubs-janela-fila` | Uma aba trabalha na fila de gravação |
| `sphubs-janela-leitura` | Uma aba lê a carteira |
| `sphubs-monitor` | Uma aba confere pagamentos |
| `sphubs-avisos`, `sphubs-avisos-envio` | Uma aba lê as notificações do CRM e uma avisa os vistos |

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

Nada de telefone, documento, e-mail ou conversa. Os arquivos da pasta escolhida em Ajustes (`86`) têm nome de cliente e texto das notas, e não ficam no navegador. Usuários diferentes têm chaves separadas (`sphubs-u<nº>|`).

| Chave | Conteúdo |
|---|---|
| `sphubs-cadencia-v085`, `sphubs-cadencia-ajustes-v085`, `sphubs-cadencia-resultados-v087` | Tentativas por card, dias da cadência e resultados |
| `sphubs-janela-pedido-<nº>` | Um pedido de gravação (com o texto da nota, até o CRM confirmar) |
| `sphubs-janela-cards-v1` | Histórico resumido por card, com a marca da última mudança |
| `sphubs-janela-direta-v1` | Cards e versão em que o envio direto foi recusado |
| `sphubs-resultados-v070`, `sphubs-retorno-padrao-v1`, `sphubs-interface-v1` | Resultado do dia, retorno padrão, posição e modo da janela |
| `sphubs-monitor-pagamentos-v1`, `sphubs-monitor-auto-v1` | Pagamentos vistos e conferência automática |
| `sphubs-avisos-v1`, `sphubs-avisos-enviar-v1` | Avisos de assinatura e pagamento dos últimos 7 dias (só números e horas) e os vistos que o CRM ainda não confirmou |
| `sphubs-rb-*` | Lote de reagendar do painel antigo |
| `sphubs-saneamento-journal-v050`, `sphubs-card-holds-v063`, `sphubs-agenda-holds-v063`, `sphubs-carteira-*` | Lotes, pendências, critérios e observações do painel antigo |
| `sphubs-net-*` | Pausas da proteção de tráfego |
| `sphubs-falhas-v1` | Registro técnico de falhas |
| `sphubs-precos-v078-*` | Tabela de preços de Preparar venda |
| IndexedDB `sphubs-eventos` | Histórico comercial |
| IndexedDB `sphubs-copia-u*`, `sphubs-copia-v1` | Acesso à pasta da cópia e a conta da última cópia |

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

- **Um arquivo, sem servidor.** Restrição do projeto. A cópia do histórico usa uma pasta do computador, não um servidor. Trabalho com o CRM fechado fica limitado por isso.
- **A tentativa mora na nota do CRM** ("Retomada N/M"), não no navegador. Por isso ela aparece em outro computador.
- **A resposta do CRM é a prova**, com três conferências (card, número, data). Na dúvida, relê. Nunca se supõe que gravou.
- **O envio direto usa os campos do botão do CRM**, incluindo a chave contra repetição. A cópia escondida é só reserva.
- **O painel antigo continua montado.** A faixa do card (contrato, cadastro, Preparar venda) ainda usa partes dele. É a maior dívida técnica.

## Dívidas conhecidas

1. Duas interfaces. O painel antigo e as suas três filas (`30`, `32`, `21`) repetem o que a interface nova faz. Retirar depende do Caio confirmar que não usa.
2. Estado solto compartilhado (`busy`, `scanning`, `journal`, `sanLog`, `quickRunning`…) no painel antigo. A interface nova usa `jnRun`, `jnRead`, `ifV`.
3. Funções longas: `openSale`, `startNativeTrace`, `startGlobalSilence`, `resultSync`, `cadSync`, `followSync`.
4. Os lotes conferem a permissão de mudar etapa pelo primeiro card. O CRM recusa os que não puderem, um a um.
5. Nomes de atendentes e tags escritos no programa (`SAN_OWNERS`, `SAN_OWNER_TAG`, `IF_LEFT`). As etapas já vêm do CRM.
6. O banco na pasta (`86`) depende de a pessoa ligar.
