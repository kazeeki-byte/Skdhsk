# Testes do Gerenciador

Nenhum teste acessa o CRM real nem usa dado de cliente. Todos os nomes são inventados. As notas de teste de cada versão até a 0.11.1.1 estão em [docs/arquivo/TESTES-POR-VERSAO.md](../docs/arquivo/TESTES-POR-VERSAO.md). O resultado da última rodada completa está em [docs/auditoria-2026-12/TESTES.md](../docs/auditoria-2026-12/TESTES.md).

## Como rodar

Precisa de Node 20 ou mais novo. Os testes rápidos não precisam de mais nada:

```sh
node tools/montar.cjs --check      # o arquivo publicado é igual à montagem de src/
node tests/unit.cjs                # regras puras, menos de 1 segundo
node tests/trafego.cjs             # proteção de tráfego, com relógio simulado
```

Os de navegador precisam do Playwright com Chromium e do jQuery 3:

```sh
npm install --no-save --package-lock=false playwright jquery@3
npx playwright install chromium
export JQUERY_PATH=$PWD/node_modules/jquery/dist/jquery.min.js
node tests/interface.cjs
```

| Variável | O que faz |
|---|---|
| `FILTRO=texto` | roda só os cenários com esse texto no nome |
| `PARTE=1/3` | roda um terço dos cenários, para dividir em processos ao mesmo tempo |
| `PRINTS=pasta` | salva as telas |
| `SPHUBS=arquivo.user.js` | testa outra versão do Gerenciador (só as suítes da interface nova e as medições) |

Durante o trabalho, rode os rápidos e as suítes da parte mexida. Antes de publicar, rode todas uma vez. Quatro processos ao mesmo tempo levam perto de 15 minutos.

## O que cada suíte cobre

| Suíte | Cenários | O que confere |
|---|---|---|
| `unit` | 89 | Regras puras: cadência, datas e feriados, respostas do CRM, lotes, contratos, perdas, desempenho, falhas |
| `trafego` | 16 | Modo lento, pausas, sessão vencida, uma leitura por vez entre abas, limites de tempo |
| `interface` | 32 | Interface nova de ponta a ponta: Hoje, Clientes, Cadência, Resultados, fichas, botões no card, clique duplo |
| `leitura` | 21 | O que aparece primeiro ao abrir, quando a carteira é lida de novo, o que a tela diz quando falha, cadência, virada do dia, pagamentos |
| `lote-janela` | 15 | Lotes da interface nova: conferência em bloco, um cliente na frente, mudança no meio do lote, total do topo do Kanban |
| `crm-doente` | 17 | CRM que recusa, cai, demora, encerra a sessão ou grava pela metade |
| `abas` | 7 | Várias abas gravando e lendo ao mesmo tempo, queda de internet, aba fechada no meio |
| `janela` | 19 | Gravação de cada ação da cadência e a reserva pelo formulário do CRM |
| `monitor` | 9 | Pagamentos: fatura estranha, valor parcial, duas abas |
| `lote` | 19 | Reagendar em lote do painel antigo |
| `perdidos` | 18 | Perdidos em lote do painel antigo |
| `saneamento` | 13 | Etapa, tag e responsável do painel antigo |
| `filtrar` | 15 | Filtrar e marcar |
| `usuario` | 28 | Quem pode usar e a separação dos dados de cada pessoa |
| `atendimento` | 163 | Painel antigo e tudo o que a interface nova ainda usa dele: faixa do card, contrato, ganho, venda, renovações |
| `zpro` | 15 | O script do Z-PRO: achar a empresa pelo telefone, gravar o nome, desfazer, falhas dos dois sites. Não precisa de jQuery |
| `ensaio` | 3 | A ferramenta do ensaio no CRM real: nenhuma gravação sai, os dados da pessoa não mudam, nada fica para trás |

## O CRM fictício

`crm-ficticio.cjs` é o CRM das suítes da interface nova. O servidor roda no Node, a página é aberta de verdade no Chromium, e as respostas têm o formato visto no CRM real em 24/12/2026. Opções úteis num cenário:

| Opção | O que simula |
|---|---|
| `tempo` | um pedido por vez, com o tempo de cada rota do CRM real |
| `consultas` | as consultas que o CRM repete sozinho |
| `fora`, `caiu`, `saiu` | sem internet, CRM fora do ar, sessão encerrada |
| `on(rota, card)` | recusa, resposta perdida, erro depois de gravar, gravação pela metade |
| `le(rota, card)`, `espera(rota, card)` | erro ou demora numa leitura |

`porFora` muda um card como se fosse outra pessoa, e `nativo` como se fosse o botão do próprio CRM. `relogio` adianta a hora da página. `simulador.cjs` testa a proteção de tráfego sem navegador.

**O que ele não prova:** que o CRM real responde igual. As respostas de adiar, perder, tag, responsável e etapa nunca foram vistas por inteiro. Aqui elas vêm incompletas de propósito, para obrigar o programa a conferir.

## Ensaiar no CRM real

`tools/ensaio-crm.js` roda uma versão com os dados de verdade, só com leitura, no navegador da pessoa e com ela sabendo. Duas travas separadas seguram as gravações: a função que grava só anota o pedido, e a rede do quadro só deixa passar leitura. O passo a passo está no começo do arquivo. Serve para ver tempos reais e o pedido que sairia. **Não prova que o CRM aceita a gravação.**

## Medir

`medir.cjs` mede tempo e pedidos de cada operação. `medir-cpu.cjs` mede o quanto a página trabalha. Não aprovam nem reprovam: servem para comparar versões nas mesmas condições. Como repetir está em [DESEMPENHO.md](../docs/auditoria-2026-12/DESEMPENHO.md).
