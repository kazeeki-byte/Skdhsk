# Relatório final da auditoria

SPHubs Gerenciador, de 24 a 25/12/2026. Versão de origem: **0.11.1.1**. Versão resultante: **0.12.0.0**, pronta e **não publicada**.

Neste relatório, **medido no CRM** é o que vi no CRM real, só com leitura. **Simulado** é o que rodei num navegador de verdade contra um CRM fictício com os tempos do real. Nenhuma gravação da versão nova foi feita no CRM real.

## A. Resumo executivo

**Como estava.** O Gerenciador funcionava, mas tinha dois problemas de fundo. Era lento na hora de gravar: 7 segundos por atendimento, 10 no dia a dia com duas abas abertas. E se perdia quando algo saía do normal: um clique duplo, o CRM fora do ar, um card sem permissão.

**Como ficou.** Um atendimento grava em 2 segundos. Os lotes levam perto de um terço do tempo no dia a dia. Quando algo falha, o programa espera, tenta de novo sem repetir e diz o que aconteceu.

**Os problemas que mais pesavam**

1. **Clique duplo gravava também no cliente seguinte.** O segundo clique caía no próximo da lista. **Isso acontece na versão que você usa hoje:** até atualizar, clique uma vez só.
2. **O Gerenciador andava devagar quase sempre.** Ele achava que o CRM estava com problema quando uma resposta passava de 2 segundos. As consultas que o próprio CRM faz sozinho levam de 2,3 a 3,9.
3. **Para gravar um atendimento, ele abria uma cópia escondida do CRM inteiro.** Eram 10 pedidos. Agora são 3.
4. **Um card com problema parava os outros.** Um cliente sem permissão prendia a fila, e o CRM fora do ar por um minuto e meio marcava o lote inteiro como não gravado.
5. **Com muitos clientes, a tela travava.** Na primeira leitura de 600 cards eram 186 travadas curtas. Agora são 2.

**Números:** 70 problemas registrados (2 críticos, 15 altos, 36 médios, 17 baixos), todos corrigidos, um deles com um limite conhecido (parte I). 10 nasceram nas minhas próprias mudanças e foram corrigidos antes de publicar. 96 cenários de teste novos.

**Avaliação.** A versão é mais rápida ou igual em tudo o que medi, e não encontrei nada que tenha piorado. Não digo que é perfeita. Falta a prova principal: usar o novo jeito de gravar no CRM real. Se o CRM recusar, o jeito antigo assume sozinho, mais lento.

### Nível de confiança por área

| Área | Confiança | Por quê |
|---|---|---|
| Ler a carteira e os cards | alta | formatos e tempos vistos no CRM real |
| Reagendar, perder, mudar etapa, tag e responsável | alta no pedido, média na conferência | o pedido é o mesmo que você já usa; a resposta completa do CRM nunca foi vista, então o programa relê o card |
| Registrar atendimento pelo jeito novo | média até a primeira gravação real | os campos são os do botão Registrar, lidos no código do CRM, mas nunca enviados por nós |
| Várias abas, quedas e recusas | alta em simulação | perto de 7.500 gravações simuladas com falhas de todo tipo |
| Pagamentos | média | listas vistas no CRM real; pouco tempo de uso |
| Painel antigo, contratos e ganho | alta | mudou pouco e tem a suíte mais longa |
| Login do Paulo | baixa | só simulado |
| Celular | não avaliado | não é usado hoje |

## B. Inventário funcional

49 funções. O detalhe de cada uma, com 14 respostas, está em [INVENTARIO.md](INVENTARIO.md).

| Funcionalidade | Estado inicial | Problemas encontrados | Alterações realizadas | Testes | Estado final |
|---|---|---|---|---|---|
| Janela: abrir, recolher e mover | funcionava bem | nenhum | nenhuma | interface, unit | mantida |
| Leitura da carteira | funcionava, mas relia tudo e pesava com carteira grande | P02, P05, P06, P19, P30, P34, P37, P38, P55, P58, P59, P62, P64, P67, P69, P70 | Leitura pela data de mudança, cache por card, uma aba por vez, carteira passada de aba em aba. Hora marcada para tentar de novo quando falha, Parar que para de verdade, lista de reserva correta, card com dois compromissos sempre relido e menos gravações no navegador. | janela, abas, interface, unit, leitura | corrigida e mais rápida |
| Hoje | funcionava, com avisos atrasados | P12, P40, P56 | Passou a acompanhar o monitor de pagamentos. Clique duplo grava uma vez. A lista acompanha os botões do próprio CRM e a virada do dia. | interface, leitura | corrigida |
| Clientes: busca e filtros | funcionava | P20, P58, P65 | Etapas novas e renomeadas aparecem sozinhas. Funciona também com a lista de reserva, e a busca diz que ignora os filtros. | interface, filtrar, unit, leitura | corrigida |
| Cadência | funcionava, travando com muitos clientes | P02, P40, P57, P63, P68, P69 | Leitura guardada na memória enquanto nada muda. Clique duplo, escolha da tentativa, aviso automático do CRM e Sexta-feira Santa corrigidos. | interface, janela, atendimento, unit, leitura | corrigida e mais leve |
| Resultados | funcionava, com dois números errados | P14, P21, P60, P66 | Valor correto da fatura parcial; perdas de outra pessoa ficam fora. Hora e motivo da conferência à vista; quem saiu sozinho aparece; Visto tem volta. | interface, atendimento, unit, leitura | corrigida |
| Ajustes | funcionava bem | nenhum | nenhuma | interface | mantida |
| Marcar clientes e barra de ações | funcionava bem | nenhum | nenhuma | interface, abas | mantida |
| Registrar atendimento | funcionava, lento: 10 pedidos por atendimento | P03, P04, P09, P10, P17, P22, P33, P40, P42, P43, P45, P47, P49, P50 | Envio direto, com reserva; um registro por pedido; nada é enviado sem internet. Recusa clara termina na hora, CRM fora do ar espera, e a tela diz quando gravou só uma parte. | interface, janela, abas, trafego, unit, crm-doente | corrigido e 3 vezes mais rápido |
| Reagendar | funcionava, lento em lote | P01, P04, P09, P35, P41, P44, P45, P51, P68 | Leitura leve, prova pela resposta quando completa. Lote conferido em bloco, sem passar por cima de mudança recente nem da data que outra pessoa marcou. | interface, abas, lote, lote-janela, crm-doente | corrigido e 2 vezes mais rápido em lote |
| Pôr na cadência e ajustar a tentativa | funcionava, lento | P03, P57, P68 | Usa a gravação nova. A tentativa escolhida não muda sozinha. | interface, janela, leitura | corrigida e 3 vezes mais rápida |
| Tag, responsável e Assumir | funcionava, com recusa falsa se a etapa mudasse de nome | P20, P37, P42, P45, P46 | Etapas do CRM no lugar da lista fixa. Assumir que para no meio termina depois; recusa num card não prende os outros. | interface, saneamento, unit, crm-doente | corrigida |
| Mudar etapa | funcionava, com recusa falsa se a etapa mudasse de nome | P20, P35, P37, P41, P42, P45 | Etapas do CRM. Lote em bloco e recusa que não prende a fila. | interface, saneamento, lote-janela, crm-doente | corrigida e mais rápida em lote |
| Perdido | funcionava, com leituras repetidas | P04, P21, P24, P35, P41, P42, P45 | Prova pela resposta quando completa; chave fixa por pedido. Lote em bloco e recusa que não prende a fila. | interface, perdidos, abas, lote-janela, crm-doente | corrigido e mais rápido em lote |
| Atender um por um | funcionava | P40 | Herda a proteção contra clique duplo. | interface | mantido |
| Mensagens prontas | funcionava bem | nenhum | nenhuma | interface, usuario | mantidas |
| Botões dentro do card aberto | funcionavam, gastando processador parados | P11, P18, P26, P27, P40, P56 | Fim do redesenho constante e das teclas invisíveis. Clique duplo grava uma vez, e a janela sabe o que o botão do CRM gravou. | interface, atendimento, leitura | corrigidos e mais leves |
| Conferir ganho | funcionava | P04 | O card vem pela leitura leve. | atendimento, interface | mantido, com leitura mais leve |
| Preparar venda | funcionava bem | nenhum | nenhuma | atendimento, interface | mantida |
| Fila de gravação, Desfazer e Para conferir | funcionava, com risco de perder pedido entre abas | P09, P10, P17, P22, P23, P31, P33, P36, P39, P41, P42, P43, P47, P48, P49, P50, P51, P52, P53, P54 | Um registro por pedido, troca de aba, queda de internet, reenvio único com a mesma chave. Um cliente passa na frente do lote; CRM fora do ar espera; recusa fica no card; tentar e descartar em grupo; aviso ao fechar a página. | abas, interface, janela, unit, lote-janela, crm-doente | reescrita |
| Proteção de tráfego | atrapalhava: modo lento quase sempre ligado | P01, P06, P07, P08, P10, P47, P48, P53 | Limite de lentidão de 15 segundos, categoria própria para as consultas do CRM, sessão vencida por página, limite de tempo em tudo. Desvio para a entrada é reconhecido, e recusa de consulta do CRM não para as gravações. | trafego, crm-doente | corrigida |
| Várias abas | cada aba trabalhava sozinha | P15, P19, P22, P23, P30, P31, P54, P56, P64 | Troca de dados entre abas e travas separadas por assunto. A aba do clique avisa, mesmo se a outra gravou. | abas, monitor, leitura, crm-doente | reescrita |
| Usuário logado | funcionava bem | nenhum | nenhuma | usuario, unit | mantido |
| Dados guardados no navegador | funcionavam, com leitura pesada e disputa entre abas | P02, P19, P22, P59, P67, P70 | `storedOnce`, registros separados por card e por pedido. Gravações juntas durante a leitura, e texto estragado é descartado sem travar nada. | unit, atendimento, leitura | corrigidos |
| Histórico comercial | funcionava, com dois registros errados | P21, P25 | Data local e responsável da perda. | unit, atendimento, perdidos | corrigido |
| Monitor de pagamentos | funcionava, mas uma linha estranha derrubava tudo | P04, P06, P12, P13, P14, P15, P60, P61, P66 | Linha estranha fica de fora, valor parcial correto, uma aba só, busca de card com limite de tempo. Diz a hora, o motivo da falha e de quem é o card; acha venda em card novo. | monitor, unit, leitura | corrigido |
| Silenciar avisos do CRM e o som da agenda | funcionava bem | nenhum | nenhuma | atendimento | mantido |
| Painéis do card e Reagendar do CRM | funcionavam, redesenhando sem parar | P11 | Fim da reação às próprias mudanças. | atendimento | mantidos, mais leves |
| Contrato no card de renovação | funcionava | P04 | O card vem pela leitura leve. | atendimento, unit | mantido, com leitura mais leve |
| Telefone e WhatsApp do card | funcionava | P27 | Espera a gravação do mesmo card. | atendimento | corrigido |
| Diagnóstico, registro de falhas e Sentinela | funcionava, escondendo o código do erro | P16 | Código do erro preservado e abas somadas. | unit, atendimento | corrigido |
| Painel antigo | funcionava | nenhum | Só correções. | atendimento, lote, saneamento, perdidos, filtrar | mantido |
| Ler Kanban e Carregar carteira completa | funcionava bem | nenhum | nenhuma | lote, atendimento | mantidos |
| Meu dia | funcionava | P02, P12 | Leitura em memória. | atendimento, monitor | mantido, mais leve |
| Faixa do card e teclas | funcionava, com redesenho constante | P11, P26, P29 | Só redesenha quando o card muda; teclas só no painel antigo. | atendimento, interface | corrigida e mais leve |
| Cadência no painel antigo | funcionava, travando com muitos clientes | P02, P63, P68, P69, P70 | Leitura em memória. As mesmas regras corrigidas da interface nova. | atendimento, unit, leitura | corrigida |
| Reagendar em lote | funcionava, lento com as consultas do CRM | P01, P04, P45, P68 | Sai do modo lento falso. Leitura leve do card. Recusa clara termina na hora; Sexta-feira Santa é pulada. | lote, unit | corrigido |
| Reagendar no card | funcionava | nenhum | nenhuma | atendimento, unit | mantido |
| Agenda: sem compromisso para a fila | funcionava bem | nenhum | nenhuma | atendimento | mantida |
| Saneamento | funcionava, com recusa falsa de etapa | P20, P45 | Etapas do CRM. Recusa clara termina na hora. | saneamento, unit | corrigido |
| Perdidos em lote | funcionava, com perda de outra pessoa nos seus números | P04, P21, P32, P45 | Responsável guardado no registro; leitura leve do card. Recusa clara termina na hora. | perdidos, unit | corrigido |
| Filtrar e marcar | funcionava bem | nenhum | Leitura compartilhada com a interface nova. | filtrar, unit | mantido |
| Atender marcados | funcionava bem | nenhum | nenhuma | atendimento | mantido |
| Pendências | funcionava bem | nenhum | nenhuma | atendimento | mantidas |
| Análise de renovações | funcionava | P04 | Os cards vêm pela leitura leve. | atendimento | mantida, com leitura mais leve |
| Pagamentos e contratos | funcionava | P04 | Os cards vêm pela leitura leve. | atendimento | mantidos, com leitura mais leve |
| Motivos de perda | funcionava, com perda de outra pessoa nos seus números | P04, P06, P21 | Perda de outra pessoa fica fora. Lista com limite de tempo e leitura leve do card. | atendimento, unit, trafego | corrigido |
| Desempenho e funil | funcionava, com perda de outra pessoa nos seus números | P04, P06, P21 | Perda de outra pessoa fica fora. Lista com limite de tempo e leitura leve do card. | atendimento, unit, trafego | corrigido |
| Acompanhamento no card | funcionava bem | nenhum | nenhuma | atendimento | mantido |

## C. Registro de problemas

Os 17 críticos e altos. O registro completo, do P01 ao P70, está em [PROBLEMAS.md](PROBLEMAS.md).

| Nº | Componente | O que acontecia | Impacto | Causa raiz | Evidência | Solução | Validação | Situação |
|---|---|---|---|---|---|---|---|---|
| P40 | Listas e fichas | Clique duplo gravava também no cliente seguinte | Atendimento que não existiu no histórico de um cliente | A lista mudava de lugar entre um clique e outro | 4 de 8 na versão publicada (simulado) | O segundo clique é ignorado; a lista não anda com o botão apertado | `interface` | corrigido |
| P41 | Lote | Gravava por cima de mudança recente | Data nova trocada pela do lote | A conferência em bloco valia 60 segundos | Reproduzido na versão da 1ª auditoria | Vale 15 segundos, e qualquer mudança cancela | `lote-janela` | corrigido, com um limite (parte I) |
| P01 | Tráfego | Modo lento quase sempre ligado | 45 reagendados em 238 a 295 s em vez de 95 (simulado) | Limite de 2 s escolhido sem medir o CRM; quem esperava atrás da consulta dele passava disso | Consultas de 2,3 a 3,9 s (medido no CRM) | Limite de 15 s, sem contar as consultas do CRM | `trafego` | corrigido |
| P02 | Cadência guardada | Tela travava com carteira grande | 18,5 s de trabalho com 600 cards | Relia e conferia tudo a cada consulta | Medição de processador | Guarda na memória o que já conferiu | `medir-cpu` | corrigido |
| P03 | Gravação | 10 pedidos por atendimento | 6,9 s cada, e o CRM ocupado | Não se conhecia o pedido do botão Registrar | Contagem de pedidos | Envio direto; cópia escondida de reserva | `interface`, `janela` | corrigido, falta o CRM real |
| P05 | Leitura | Carteira inteira relida a cada abertura | F5 de 7,4 s | Não se sabia que a lista já traz a data da mudança | 157 de 157 cards iguais (medido no CRM) | Só relê quem mudou | `janela`, `abas` | corrigido |
| P06 | Perdas, Desempenho, lista de reserva e Pagamentos | Três leituras sem limite de tempo | Uma resposta perdida travava todas as abas | Pedidos feitos fora da rotina comum | Na publicada, a gravação de outra aba não saiu em meia hora (simulado) | Limite de até 25 s (leitura) e 60 s (gravação) em tudo | `trafego` | corrigido |
| P07 | Tráfego | Erro das consultas do CRM parava as gravações | Fila parada enquanto durasse | Dividiam a categoria com os botões do CRM | Na publicada, erro 500 repetido parou a fila (simulado) | Categoria própria | `trafego` | corrigido |
| P09 | Fila | Queda de internet mandava cards para conferir | Conferir um por um o que nunca saiu | Falta de rede contava como tentativa | Na publicada, 6 de 8 foram para conferir (simulado) | Espera e continua sozinha | `abas` | corrigido |
| P13 | Pagamentos | Uma linha estranha derrubava a lista | Nenhum pagamento à vista | Um erro valia para a leitura toda | O teste novo reprova a versão publicada | A linha fica de fora, com aviso | `monitor` | corrigido |
| P20 | Etapa, tag, responsável | Etapa nova ou renomeada era recusada | Erro falso em todo card dela | Nomes escritos no programa | Na publicada, o CRM gravou e a janela disse que não (simulado) | Etapas vêm do CRM | `interface` | corrigido |
| P22 | Fila | Duas abas podiam apagar pedidos uma da outra | Atendimento sumia sem aviso | Uma lista só para todas | 10 a 30 de 200 (simulado) | Um registro por pedido | `abas` | corrigido |
| P34 | Leitura | Falha na abertura só saía com um clique | Aba vazia até você tocar | Só relia sozinho quem já tinha lido uma vez | Na publicada, parada 2 minutos depois do erro (simulado) | Tenta sozinha, com a hora na tela | `interface` | corrigido |
| P35 | Lotes | Card por card, com leitura repetida | 20 reagendados em 47,5 s | A conferência jogava fora a leitura feita | Medição | Conferência em bloco | `lote-janela` | corrigido |
| P42 | Fila | Um card sem permissão prendia tudo | Uma recarga por card recusado | Recusa tratada como sessão vencida | Reproduzido na publicada | O card fica de lado e os outros seguem | `crm-doente` | corrigido |
| P43 | Fila | CRM fora do ar marcava o lote como não gravado | Conferir e refazer um por um | Não separava "este card" de "o CRM inteiro" | Reproduzido na publicada | A fila inteira espera | `crm-doente` | corrigido |
| P55 | Leitura | Releitura que falhava se repetia sem parar | 13 e 14 de 40 cliques perdidos | Sem hora marcada para tentar de novo | Reproduzido na publicada | Hora marcada; Parar vale 15 minutos | `leitura` | corrigido |

## D. Comparativo de desempenho

**Simulado**, 100 cards, 40 na cadência. Mediana de 5 amostras; 3 nas leituras; 1 nos lotes e nos 10 seguidos. Os lotes já contam os 6 segundos do Desfazer.

**Como no dia a dia: duas abas e as consultas que o CRM faz sozinho**

| Operação | Versão original | Primeira auditoria | Segunda auditoria | Melhoria final |
|---|---|---|---|---|
| Abrir pela primeira vez no navegador | 22,2 s | 20,2 s | 20,1 s | 9% |
| F5 sem nada mudado | 10,9 s | 4,3 s | 4,3 s | 61% |
| Abrir uma segunda aba | 11,0 s | 1,2 s | 1,2 s | 89% |
| Não respondeu, 1 cliente | 10,5 s | 2,0 s | 2,0 s | 81% |
| Não respondeu em 10 seguidos | 103,2 s | 21,4 s | 21,4 s | 79% |
| Pôr 1 cliente na cadência | 6,4 s | 1,4 s | 1,4 s | 78% |
| Reagendar 1 cliente | 2,1 s | 1,6 s | 1,5 s | 29% |
| Mudar a etapa de 1 cliente | 1,5 s | 1,6 s | 2,1 s | sem ganho; o menor valor é igual nas três |
| Reagendar 20 de uma vez | 116,5 s | 33,3 s | 34,3 s | 71% |
| Mudar a etapa de 20 de uma vez | 82,1 s | 23,4 s | 25,5 s | 69% |
| Perder 10 de uma vez | 41,3 s | 14,5 s | 14,5 s | 65% |

**Uma aba, CRM quieto**

| Operação | Versão original | Primeira auditoria | Segunda auditoria | Melhoria final |
|---|---|---|---|---|
| F5 sem nada mudado | 7,4 s, 7 pedidos | 4,3 s, 4 | 4,3 s, 4 | 42% |
| Não respondeu, 1 cliente | 6,9 s, 10 pedidos | 2,0 s, 3 | 2,0 s, 3 | 71% |
| Reagendar 20 de uma vez | 47,5 s, 100 pedidos | 23,4 s, 42 | 24,1 s, 43 | 49% |
| Mudar a etapa de 20 de uma vez | 35,3 s, 60 pedidos | 19,5 s, 22 | 22,0 s, 28 | 38% |
| Perder 10 de uma vez | 21,8 s, 30 pedidos | 14,5 s, 13 | 14,5 s, 13 | 33% |
| Primeira leitura de 600 cards, trabalho da página | 18,5 s | 13,3 s | 3,7 s | 80% |

**Medido no CRM real, só leitura:** ler um card caiu de 70 a 117 KB para 10 a 29 KB, no mesmo tempo (0,42 segundo). Todas as tabelas, com o que **não** melhorou, estão em [DESEMPENHO.md](DESEMPENHO.md).

## E. Impacto operacional

- **O que ficou mais rápido:** registrar atendimento, pôr na cadência, lotes, F5 e abrir outra aba do Kanban.
- **O que ficou mais simples:** nada mudou de lugar. Quando várias gravações ficam para conferir, um botão tenta ou descarta todas.
- **O que ficou mais confiável:** queda de internet, CRM fora do ar, várias abas, recusa num card e clique duplo.
- **O que deixou de acontecer:** atendimento no cliente errado por clique duplo; lote inteiro em Para conferir porque o CRM caiu; lista parada até alguém clicar; etapa nova recusada; pagamento some sem explicação.
- **Atendimento individual:** você já podia clicar no próximo sem esperar. Agora a fila esvazia quase junto com você: 10 clientes seguidos ficam gravados cerca de 10 segundos depois do último clique, e não 1 minuto.
- **Trabalho em lote:** pode deixar gravando e ir para outra aba. Um atendimento feito no meio passa na frente do lote.
- **Gestão da carteira:** a lista acompanha na hora o que você faz pelos botões do próprio CRM. Antes levava até 15 minutos.
- **Renovação:** a tentativa que você escolhe em Pôr na cadência não muda mais sozinha.
- **Rotina comercial:** cliente que recebeu aviso automático do CRM não sai da cadência por engano. Sexta-feira Santa não recebe mais retorno.
- **Economia de tempo (estimativa):** a cada 100 atendimentos, perto de 14 minutos a menos de CRM ocupado. Um lote de 20 reagendados, um de 20 etapas e um de 10 perdidos no mesmo dia: perto de 3 minutos a menos. Cada F5, 7 segundos; cada aba nova do Kanban, 10. Não é tempo seu parado: é tempo em que o CRM ficava lento para o resto. Conta feita com os números simulados.

## F. Arquitetura e qualidade técnica

- **Estrutura:** um arquivo só para o Tampermonkey, montado de 40 pedaços em `src/`. Descrição em [ARCHITECTURE.md](../ARCHITECTURE.md).
- **Decisões principais**
  - Todo pedido ao CRM sai de um lugar só, com limite de tempo.
  - Gravação direta com os mesmos campos e a mesma chave contra repetição do botão do CRM. O jeito antigo fica de reserva.
  - Um registro por gravação, e uma aba por vez trabalhando na fila.
  - Só é relido o card cuja data de mudança andou.
  - A resposta do CRM só vale como prova se trouxer o card, o número e a data certos. Na dúvida, relê.
- **Componentes modificados:** 30 dos 38 pedaços originais e 2 novos (`core/14-pedidos-ao-crm.js` e `janela/93-entre-abas.js`). Os que mais mudaram: `janela/91-gravacao.js`, `janela/90-leitura.js` e `interface/95-gravar.js`.
- **Manutenção:** testes que simulam o CRM doente, medição que se repete com um comando, histórico de versões fora do programa, documentos antigos arquivados.
- **O que continua complexo:** o painel antigo e suas três filas, montados por trás da interface nova; funções longas nele. O programa cresceu 2% (de 979 para 1.001 KB), mesmo sem os 27 KB de histórico que saíram.
- **Limitações:** sem servidor, tudo depende do Kanban aberto, e o histórico comercial mora num navegador só.
- **Capacidade de evoluir:** boa na interface nova. O melhor investimento de organização é aposentar o painel antigo ([ROADMAP.md](../ROADMAP.md), item 10).

## G. Testes

| | Quantidade |
|---|---|
| Existiam | 378 cenários em 10 suítes |
| Existem agora | 473 em 15 suítes |
| Criados | 96 |
| Trocados | 4 antigos viraram 3 |
| Realizados na rodada final | 469. Depois dela entraram mais 4, e as duas suítes que mudaram foram repetidas inteiras: 33 de 33 |
| Aprovados de primeira | 467 |
| Reprovados | 2, por defeito do próprio teste; acertados e aprovados ao repetir |
| Não executados | gravação no CRM real, login real do Paulo, atualização pelo Tampermonkey, celular |
| Validados no CRM real | só leituras: formatos, tempos e datas de mudança |
| Validados em simulação | todos os 473 |
| Dependem de validação posterior | a primeira gravação real de cada tipo |

Detalhes, inclusive as falhas do caminho, em [TESTES.md](TESTES.md).

## H. Segunda auditoria

- **Achados só nela:** 31 problemas (P40 a P70). 25 já estavam na versão publicada, e a primeira auditoria não viu. 6 foram criados por ela.
- **Decisões da primeira que mudei**
  - A conferência do lote valia 60 segundos. Vale 15, e qualquer mudança no card cancela.
  - Uma recusa desligava o envio direto. Agora precisa acontecer em 3 cards.
  - A fila esperava a internet voltar mesmo quando o problema era a sessão. Agora pergunta e descobre.
- **Regressões que eu tinha criado:** P41, P47, P50, P51, P54 e P64. Outras quatro (P29, P30, P31 e P37) já tinham sido acertadas na primeira. Nenhuma chegou a ser publicada.
- **Melhorias a mais:** a primeira leitura de 600 cards caiu de 13,3 para 3,7 segundos de trabalho; aviso ao fechar a página; tentar ou descartar várias de uma vez; hora da conferência nos pagamentos.
- **Preço:** o lote de 20 etapas ficou 2,5 segundos mais lento do que no fim da primeira, para não gravar por cima de mudança recente.
- **Validação final:** todas as suítes, as medições e os 27 roteiros dos revisores repetidos na versão corrigida.

Relatório próprio em [AUDITORIA-2.md](AUDITORIA-2.md).

## I. Pendências e limitações

Lista completa em [LIMITACOES.md](LIMITACOES.md).

- **Problemas técnicos que ainda existem:** uma mudança feita por outra pessoa, em outro computador, nos 15 segundos antes da gravação do lote não é percebida na hora. A ação seguinte naquele card avisa.
- **Do CRM:** atende um pedido por vez; as consultas dele a cada 30 segundos seguram a fila; não tem ação em massa.
- **Do navegador:** o programa só trabalha com o Kanban aberto, e os dados ficam neste navegador.
- **Do ambiente em que trabalhei:** sem gravação no CRM real e sem o login do Paulo.
- **Dependem de você:** autorizar o teste com gravação, publicar, e dizer se Carnaval e Corpus Christi contam como feriado.
- **Dívidas técnicas:** o painel antigo por trás da interface nova; nomes de atendentes e tags escritos no programa; histórico comercial sem cópia.
- **Evolução:** 13 propostas em [ROADMAP.md](../ROADMAP.md). Nenhuma foi começada.

## J. Entrega

| | |
|---|---|
| Versão final | 0.12.0.0 |
| Branch | `claude/project-thread-nw8n45` |
| Pedido de revisão | [PR 85](https://github.com/kazeeki-byte/Skdhsk/pull/85), em rascunho, esperando você |
| Commits | 14 até esta entrega ([lista](https://github.com/kazeeki-byte/Skdhsk/pull/85/commits)), cada um com o que mudou e por quê |
| Arquivos alterados | 75: 34 de código em `src/`, o programa montado, 19 de testes, 19 de documentação, o README e a conferência do GitHub ([lista](https://github.com/kazeeki-byte/Skdhsk/pull/85/files)) |
| Documentação | esta pasta, [ARCHITECTURE.md](../ARCHITECTURE.md), [HISTORICO-VERSOES.md](../HISTORICO-VERSOES.md), [ROADMAP.md](../ROADMAP.md), [tests/README.md](../../tests/README.md) e o [README](../../README.md) da entrada |
| Programa | `sphubs-gerenciador.user.js`, na raiz do repositório |
| Publicação | **não publicada.** A versão em uso continua a 0.11.1.1 |

### Como testar antes de publicar

Leva uns 10 minutos e usa atendimentos que você faria de qualquer jeito.

1. Espere as gravações terminarem e feche as outras abas do Kanban.
2. Abra o [arquivo desta versão](https://github.com/kazeeki-byte/Skdhsk/raw/claude/project-thread-nw8n45/sphubs-gerenciador.user.js). O Tampermonkey oferece atualizar. Confirme.
3. Recarregue o Kanban. Em Ajustes deve aparecer **Versão 0.12.0.0**.
4. Toque em **Não respondeu** num cliente da lista de hoje. Abra o card e confira: uma nota nova, um compromisso novo e o anterior concluído.
5. Reagende um cliente, mude a etapa de outro e ponha a tag em um terceiro. Confira os três.
6. Reagende 6 ou mais de uma vez.
7. Se algo sair diferente, pare e me mande o arquivo de Ajustes → **Baixar diagnóstico**.

**Para voltar:** espere as gravações terminarem e abra o [arquivo publicado](https://raw.githubusercontent.com/kazeeki-byte/Skdhsk/main/sphubs-gerenciador.user.js). O Tampermonkey pergunta se quer trocar por uma versão mais antiga. Os seus dados continuam no navegador.

### Como publicar

Com o seu "pode publicar", o pedido de revisão entra na `main`, e o Tampermonkey de cada computador se atualiza sozinho. Recarregar o Kanban garante a versão nova na aba aberta.

## Critérios de conclusão

| Critério pedido | Situação |
|---|---|
| Funções identificadas e áreas examinadas | 49 funções, 40 pedaços de código, testes, montagem e documentos |
| Caminhos críticos compreendidos | descritos em ARCHITECTURE.md |
| Causas das falhas investigadas | causa registrada nos 70 problemas |
| Problemas solucionáveis tratados | todos; o que ficou foi por decisão, em PROBLEMAS.md |
| Otimizações avaliadas e validadas | medidas nas três versões, inclusive o que não melhorou |
| Interação entre funções | várias abas, lote com atendimento no meio, botões do CRM |
| Testes revistos e falhas investigadas | TESTES.md |
| Segunda auditoria executada e tratada | 29 de 30 pontos corrigidos; 1 é decisão sua |
| Documentação igual ao programa | atualizada; textos antigos arquivados |
| Arquivo montado igual ao código | conferido por `montar.cjs --check` e pelo GitHub |
| Limites e dependências registrados | LIMITACOES.md |
| Validação no CRM real com gravação | **não feita.** Depende da sua autorização |
