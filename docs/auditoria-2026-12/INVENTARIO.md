# Inventário das funções

Auditoria de dezembro de 2026, versão 0.12.0.0 (não publicada), atualizado depois do ensaio no CRM real. 49 funções, com as mesmas 14 respostas para cada uma.

Como ler: "simulado" é o CRM fictício dos testes, com os tempos medidos no CRM real. Os números P01 a P74 estão em [PROBLEMAS.md](PROBLEMAS.md). Tempos em [DESEMPENHO.md](DESEMPENHO.md).

## Interface nova

| Função | Antes | Agora |
|---|---|---|
| [Janela: abrir, recolher e mover](#janela-abrir-recolher-e-mover) | funcionava bem | mantida |
| [Leitura da carteira](#leitura-da-carteira) | funcionava, mas relia tudo e pesava com carteira grande | corrigida e mais rápida |
| [Hoje](#hoje) | funcionava, com avisos atrasados | corrigida |
| [Clientes: busca e filtros](#clientes-busca-e-filtros) | funcionava | corrigida |
| [Cadência](#cadência) | funcionava, travando com muitos clientes | corrigida e mais leve |
| [Resultados](#resultados) | funcionava, com dois números errados | corrigida |
| [Ajustes](#ajustes) | funcionava bem | mantida |
| [Marcar clientes e barra de ações](#marcar-clientes-e-barra-de-ações) | funcionava bem | mantida |
| [Registrar atendimento](#registrar-atendimento) | funcionava, lento: 10 pedidos por atendimento | corrigido e 3 vezes mais rápido |
| [Reagendar](#reagendar) | funcionava, lento em lote | corrigido e 2 vezes mais rápido em lote |
| [Pôr na cadência e ajustar a tentativa](#pôr-na-cadência-e-ajustar-a-tentativa) | funcionava, lento | corrigida e 3 vezes mais rápida |
| [Tag, responsável e Assumir](#tag-responsável-e-assumir) | funcionava, com recusa falsa se a etapa mudasse de nome | corrigida |
| [Mudar etapa](#mudar-etapa) | funcionava, com recusa falsa se a etapa mudasse de nome | corrigida e mais rápida em lote |
| [Perdido](#perdido) | funcionava, com leituras repetidas | corrigido e mais rápido em lote |
| [Atender um por um](#atender-um-por-um) | funcionava | mantido |
| [Mensagens prontas](#mensagens-prontas) | funcionava bem | mantidas |
| [Botões dentro do card aberto](#botões-dentro-do-card-aberto) | funcionavam, gastando processador parados | corrigidos e mais leves |
| [Conferir ganho](#conferir-ganho) | funcionava | mantido, com leitura mais leve |
| [Preparar venda](#preparar-venda) | funcionava bem | mantida |
| [Fila de gravação, Desfazer e Para conferir](#fila-de-gravação-desfazer-e-para-conferir) | funcionava, com risco de perder pedido entre abas | reescrita |

### Janela: abrir, recolher e mover

1. **Para que serve:** Deixar o Gerenciador à mão sem cobrir o trabalho no CRM.
2. **Como funciona:** Janela flutuante com quatro abas. O botão Mover troca de lado com um clique e fica onde for solta ao arrastar. Recolhida, vira uma barrinha. Com um card aberto por baixo, recolhe sozinha e volta quando ele fecha.
3. **Dados que usa:** Posição e altura, guardadas neste navegador.
4. **Componentes:** `src/interface/96-app.js`, `98-janela-e-card.js`. Regras de posição puras em `ifPlace` (`<pure:interface>`).
5. **Conversa com o CRM:** Nenhuma.
6. **Interação:** Clique, arraste e teclado. O que se digita nela não chega ao CRM.
7. **Problemas encontrados:** P73: trocar de funil no instante em que a página abria era desfeito. A janela era conferida 2,5 vezes por segundo mesmo parada.
8. **Riscos:** O CRM mudar a posição dos próprios botões e a janela cobrir algo.
9. **Oportunidade de otimização:** Parar a conferência com a aba escondida (já era assim).
10. **Desempenho:** 22 ms de processador em 15 segundos parada, sem card aberto (simulado, 100 cards).
11. **Testes:** `interface.cjs` (mover, arrastar, abrir e recolher nunca saem da tela), `unit.cjs`, `leitura.cjs`.
12. **O que mudou nesta auditoria:** A troca de funil logo ao abrir vale. Nada na aparência nem no jeito de usar.
13. **Como foi validado:** Navegador real, contra o CRM fictício. As quatro abas também abriram no CRM real.
14. **Resultado:** Mantida como estava.

### Leitura da carteira

1. **Para que serve:** Saber, sem você pedir, quais são os seus clientes, em que tentativa estão e quando é o próximo contato.
2. **Como funciona:** Pede ao CRM a lista do Kanban, com os seus cards e depois os de todos. O funil da tela vem primeiro e aparece assim que chega. Compara a data da última mudança de cada card com o que já conhece e só relê o histórico de quem mudou. Uma aba lê; as outras recebem pronto.
3. **Dados que usa:** Número do card, tentativas e datas ficam no navegador. Nome, valor e etapa ficam só na memória da aba.
4. **Componentes:** `src/janela/90-leitura.js`, `93-entre-abas.js`, `src/crm/25` (páginas do quadro).
5. **Conversa com o CRM:** `GET kanban/data`, `GET kanban/stage_cards`, `GET opportunity_center/timeline/ID` só de quem mudou. Deixou de usar `cards-status`, a rota mais lenta.
6. **Interação:** Automática ao abrir; botão Atualizar para pedir na hora.
7. **Problemas encontrados:** P02, P05, P19 e P30: relia tudo a cada abertura, travava a tela com carteira grande e uma aba apagava o que a outra tinha lido. A lista de reserva não tinha limite de tempo (P06). Depois: P34, P37 e P38. Na 2ª auditoria: P55, P58, P59, P62, P64, P67, P69 e P70. No ensaio com o CRM real: P71.
8. **Riscos:** Etapa com mais de 100 cards pede mais de um pedido ao CRM e demora mais. Se o CRM parar de informar a data da última mudança, o card volta a ser relido por inteiro (mais lento, nunca errado).
9. **Oportunidade de otimização:** Feita. Possível no futuro: guardar o dia do último contato para o lote de cadência.
10. **Desempenho:** No CRM real, com 318 cards: lista do dia depois do F5 de 14,4 para 2,1 segundos no Comercial e de 15 para 9,6 em Renovações; leitura inteira de 24,9 para 13,8; segunda aba na hora, em vez de 22,4.
11. **Testes:** `janela.cjs`, `abas.cjs`, `interface.cjs`, `unit.cjs` (`<pure:janela>`), `leitura.cjs`.
12. **O que mudou nesta auditoria:** Funil da tela primeiro. Leitura pela data de mudança, cache por card, uma aba por vez, carteira passada de aba em aba. Hora marcada para tentar de novo quando falha, Parar que para de verdade, lista de reserva correta, card com dois compromissos sempre relido e menos gravações no navegador.
13. **Como foi validado:** No CRM real, só leitura: a igualdade da data de mudança em 157 de 157 cards e a leitura inteira nos dois funis. As falhas, no CRM fictício.
14. **Resultado:** Lista do dia em 2 segundos no Comercial, menos pedidos, segunda aba pronta na hora e nenhuma repetição sem parar quando o CRM falha.

### Hoje

1. **Para que serve:** Dizer com quem falar agora e o que está fora do lugar.
2. **Como funciona:** Mostra o próximo cliente da cadência, as renovações para começar e as listas para resolver: atrasados, sem compromisso, sem a sua tag, sem retorno, de quem saiu, pagamentos novos e gravações para conferir. Tocar numa lista marca os clientes e abre a ação certa.
3. **Dados que usa:** A carteira lida, o monitor de pagamentos e a fila de gravação.
4. **Componentes:** `src/interface/96-app.js` (`ifHoje`).
5. **Conversa com o CRM:** Nenhuma própria; usa o que já foi lido. O vencimento dos contratos só é lido quando você pede.
6. **Interação:** Um toque por tarefa.
7. **Problemas encontrados:** P12: pagamento novo não aparecia até outra coisa mudar. Na 2ª auditoria: P40 e P56. No ensaio com o CRM real: P71.
8. **Riscos:** Os clientes que mudaram desde a última vez e os cards de quem saiu entram um pouco depois da lista. Enquanto a leitura não termina, os números podem crescer.
9. **Oportunidade de otimização:** Redesenhar só quando algo muda (já era assim).
10. **Desempenho:** Na primeira leitura de 600 cards, a maior parada da tela é de 0,1 segundo (simulado).
11. **Testes:** `interface.cjs`, `leitura.cjs`.
12. **O que mudou nesta auditoria:** A lista aparece sem esperar o outro funil. Passou a acompanhar o monitor de pagamentos. Clique duplo grava uma vez. A lista acompanha os botões do próprio CRM e a virada do dia.
13. **Como foi validado:** CRM fictício e, só leitura, CRM real.
14. **Resultado:** A lista diz a verdade na hora, e um clique vale um cliente.

### Clientes: busca e filtros

1. **Para que serve:** Achar um cliente ou separar um grupo para agir.
2. **Como funciona:** Busca por nome ou número e filtros por responsável, tag, tempo, etapa e compromisso. Os filtros mudam a lista na hora; o de tempo pergunta ao CRM.
3. **Dados que usa:** Carteira na memória. Tags e etapas vêm do CRM.
4. **Componentes:** `src/interface/96-app.js` (`ifClientes`, `ifMatch`), `97-fichas.js`, `src/crm/25`.
5. **Conversa com o CRM:** `GET kanban/data` só no filtro de tempo.
6. **Interação:** Digitar e tocar nos filtros.
7. **Problemas encontrados:** P20: nome de etapa fixo no programa. Na 2ª auditoria: P58 e P65.
8. **Riscos:** Tempo no funil e na etapa dependem do filtro do CRM.
9. **Oportunidade de otimização:** Nenhuma necessária.
10. **Desempenho:** Filtro na memória, sem espera.
11. **Testes:** `interface.cjs`, `filtrar.cjs`, `unit.cjs` (`<pure:filtrar>`), `leitura.cjs`.
12. **O que mudou nesta auditoria:** Etapas novas e renomeadas aparecem sozinhas. Funciona também com a lista de reserva, e a busca diz que ignora os filtros.
13. **Como foi validado:** CRM fictício.
14. **Resultado:** Sem erro falso de etapa.

### Cadência

1. **Para que serve:** Acompanhar as tentativas de contato de cada cliente.
2. **Como funciona:** Separa em Para hoje, Próximos, Em conversa, Terminaram e Fora da cadência. A tentativa vem das notas "Retomada N/M" que o Gerenciador grava no CRM, então aparece igual em outro computador.
3. **Dados que usa:** Notas do histórico e compromisso do CRM; cópia no navegador.
4. **Componentes:** `src/interface/96-app.js` (`ifCadencia`), `src/comercial/80-cadencia.js`.
5. **Conversa com o CRM:** Nenhuma própria.
6. **Interação:** Não respondeu e Respondeu em cada linha.
7. **Problemas encontrados:** P02: tela parada com muitos clientes na cadência. Na 2ª auditoria: P40, P57, P63, P68 e P69.
8. **Riscos:** Nota apagada ou editada no CRM muda a tentativa que o Gerenciador entende.
9. **Oportunidade de otimização:** Feita (P02).
10. **Desempenho:** Primeira leitura de 600 cards: de 18,5 para 3,7 segundos de trabalho da página (simulado).
11. **Testes:** `interface.cjs`, `janela.cjs`, `atendimento.cjs`, `unit.cjs`, `leitura.cjs`.
12. **O que mudou nesta auditoria:** Leitura guardada na memória enquanto nada muda. Clique duplo, escolha da tentativa, aviso automático do CRM e Sexta-feira Santa corrigidos.
13. **Como foi validado:** Medição antes e depois e CRM fictício.
14. **Resultado:** Tela sem parada e regras de data corretas.

### Resultados

1. **Para que serve:** Mostrar pagamentos, o caminho do contato até a venda e por que você perdeu.
2. **Como funciona:** Soma o histórico comercial guardado neste navegador e os pagamentos lidos pelo monitor. "Trazer vendas e perdas do CRM" lê o que falta.
3. **Dados que usa:** Histórico comercial (IndexedDB) e monitor.
4. **Componentes:** `src/interface/96-app.js` (`ifResultados`), `src/comercial/82` e `83`, `src/financeiro/62`.
5. **Conversa com o CRM:** Lista de oportunidades e cards fechados, só quando você pede.
6. **Interação:** Três períodos: mês, 30 e 90 dias.
7. **Problemas encontrados:** P14 (fatura parcial) e P21 (perda de outra pessoa nos seus números). Na 2ª auditoria: P60 e P66.
8. **Riscos:** Tentativas e respostas só existem desde que o Gerenciador começou a registrar, e só neste navegador.
9. **Oportunidade de otimização:** Nenhuma aplicada.
10. **Desempenho:** Soma sob demanda, no máximo uma vez por minuto.
11. **Testes:** `interface.cjs`, `atendimento.cjs`, `unit.cjs` (`perdas`, `desempenho`, `monitor`), `leitura.cjs`.
12. **O que mudou nesta auditoria:** Valor correto da fatura parcial; perdas de outra pessoa ficam fora. Hora e motivo da conferência à vista; quem saiu sozinho aparece; Visto tem volta.
13. **Como foi validado:** Testes que falham na versão antiga e passam na nova.
14. **Resultado:** Números corretos e conferência que não falha calada.

### Ajustes

1. **Para que serve:** Reunir o que se configura uma vez.
2. **Como funciona:** Para conferir, dias da cadência, data e hora do retorno, quando sugerir perdido, silenciar avisos, conferir pagamentos sozinho, baixar diagnóstico e voltar ao painel antigo.
3. **Dados que usa:** Preferências guardadas neste navegador.
4. **Componentes:** `src/interface/96-app.js` (`ifAjustes`), `97-fichas.js`.
5. **Conversa com o CRM:** Nenhuma.
6. **Interação:** Um toque por item.
7. **Problemas encontrados:** Nenhum.
8. **Riscos:** As preferências não acompanham você em outro computador.
9. **Oportunidade de otimização:** Nenhuma.
10. **Desempenho:** Imediato.
11. **Testes:** `interface.cjs`.
12. **O que mudou nesta auditoria:** Nada.
13. **Como foi validado:** CRM fictício.
14. **Resultado:** Mantidos.

### Marcar clientes e barra de ações

1. **Para que serve:** Agir em vários clientes de uma vez.
2. **Como funciona:** Marque na lista ou no Kanban; dá no mesmo. A barra mostra seis ações e diz quantos podem receber cada uma. Quem fica de fora aparece com o motivo antes de gravar.
3. **Dados que usa:** Números dos cards marcados, só nesta aba.
4. **Componentes:** `src/interface/98-janela-e-card.js` (`ifBar`), `96-app.js` (`ifSplit`), `src/ui/50-painel.js` (caixas do Kanban).
5. **Conversa com o CRM:** Nenhuma.
6. **Interação:** Caixas no Kanban, "Marcar todos" na lista.
7. **Problemas encontrados:** Nenhum defeito.
8. **Riscos:** O CRM redesenha os cards; as caixas são recolocadas a cada redesenho.
9. **Oportunidade de otimização:** Medido o custo com 100 marcados: pequeno, sem mudança.
10. **Desempenho:** Recolocar as caixas: 2 ms com 100 cards, 12 ms com 600 (simulado).
11. **Testes:** `interface.cjs`, `abas.cjs`.
12. **O que mudou nesta auditoria:** Nada.
13. **Como foi validado:** CRM fictício e medição.
14. **Resultado:** Mantida.

### Registrar atendimento

1. **Para que serve:** Guardar no CRM o que aconteceu no contato e o próximo passo, com um clique.
2. **Como funciona:** Na cadência, um clique grava a nota da tentativa e agenda a próxima. Fora dela, a data e a hora do retorno abrem para você conferir. O pedido entra numa fila e grava por trás: lê o card, registra e conclui o compromisso anterior. A resposta do CRM é a prova.
3. **Dados que usa:** Card, compromisso aberto e tentativa. Sem histórico do cliente em disco.
4. **Componentes:** `src/janela/91-gravacao.js`, `92-janela.js` (regras das ações), `src/core/14`, `src/agenda/30` (`writeReply`).
5. **Conversa com o CRM:** `GET bootstrap/ID`, `POST save_interaction/ID`, `POST complete_activity/ID`.
6. **Interação:** Botões na lista, em Hoje, na ficha e dentro do card.
7. **Problemas encontrados:** P03, P04, P09, P10, P17, P22, P33. Na 2ª auditoria: P40, P42, P43, P45, P47, P49 e P50.
8. **Riscos:** O CRM mudar os campos do formulário: nesse caso o envio direto é recusado e a gravação passa pelo formulário do próprio CRM.
9. **Oportunidade de otimização:** Feita. Era a maior espera do dia a dia.
10. **Desempenho:** 6,9 para 2,0 segundos e de 10 para 3 pedidos (simulado com os tempos do CRM).
11. **Testes:** `interface.cjs`, `janela.cjs`, `abas.cjs`, `trafego.cjs`, `unit.cjs` (`respostaGravacao`, `janela`), `crm-doente.cjs`.
12. **O que mudou nesta auditoria:** Envio direto, com reserva; um registro por pedido; nada é enviado sem internet. Recusa clara termina na hora, CRM fora do ar espera, e a tela diz quando gravou só uma parte.
13. **Como foi validado:** CRM fictício com recusa, demora, resposta perdida e queda. **Falta** gravação real autorizada.
14. **Resultado:** Três vezes mais rápido, com a mesma conferência e sem prender a fila.

### Reagendar

1. **Para que serve:** Trocar a data do próximo contato de um ou de muitos.
2. **Como funciona:** Para um cliente fora da cadência, escolhe data e hora. Para vários, um dia só; cada um mantém a própria hora. Fim de semana e feriado são pulados. Quem não tem compromisso recebe um.
3. **Dados que usa:** Compromisso aberto do card.
4. **Componentes:** `src/interface/97-fichas.js` (`reagendar`), `src/janela/91` (`jnPostpone`), `src/agenda/32` (`rbPost`).
5. **Conversa com o CRM:** `GET bootstrap/ID`, `POST postpone_activity/ID`; no lote, uma leitura em bloco no lugar das individuais.
6. **Interação:** Um botão que diz para que dia vai.
7. **Problemas encontrados:** P01 (modo lento), P04 e P09. Depois: P35. Na 2ª auditoria: P41, P44, P45, P51 e P68.
8. **Riscos:** A resposta completa do CRM neste pedido não foi vista por nós: se vier incompleta, o card é relido.
9. **Oportunidade de otimização:** Feita: menos leituras e sem o modo lento.
10. **Desempenho:** 20 de uma vez: de 47,5 para 24,1 segundos; com duas abas, de 116,5 para 34,3 (simulado).
11. **Testes:** `interface.cjs`, `abas.cjs`, `lote.cjs`, `lote-janela.cjs`, `crm-doente.cjs`.
12. **O que mudou nesta auditoria:** Leitura leve, prova pela resposta quando completa. Lote conferido em bloco, sem passar por cima de mudança recente nem da data que outra pessoa marcou.
13. **Como foi validado:** CRM fictício.
14. **Resultado:** Lote de 20 na metade do tempo, e na terça parte com duas abas abertas.

### Pôr na cadência e ajustar a tentativa

1. **Para que serve:** Começar ou corrigir a sequência de contatos de um cliente.
2. **Como funciona:** Escolhe a cadência (contato novo, renovação ou proposta) e a última tentativa feita. Em vários, a data vem do último contato de cada um. Grava uma nota e o próximo compromisso.
3. **Dados que usa:** Histórico do card.
4. **Componentes:** `src/interface/96-app.js` (`ifStart`, `ifInclude`), `src/janela/92`.
5. **Conversa com o CRM:** `GET timeline/ID` e a mesma gravação do atendimento.
6. **Interação:** Ficha com prévia da próxima data.
7. **Problemas encontrados:** Nenhum defeito próprio; herdava P03. Na 2ª auditoria: P57 e P68.
8. **Riscos:** Renovação com contato antigo entra com a abertura já feita (regra sua de 23/12).
9. **Oportunidade de otimização:** Aproveitar o último contato já lido (deixado para depois: ganho pequeno).
10. **Desempenho:** De 4,9 para 1,4 segundo (simulado).
11. **Testes:** `interface.cjs`, `janela.cjs`, `leitura.cjs`.
12. **O que mudou nesta auditoria:** Usa a gravação nova. A tentativa escolhida não muda sozinha.
13. **Como foi validado:** CRM fictício.
14. **Resultado:** Mais rápida.

### Tag, responsável e Assumir

1. **Para que serve:** Deixar o card no nome e com a tag certa.
2. **Como funciona:** Troca o responsável, a tag ou os dois, na ordem que o CRM permite. Só as tags de responsável mudam; as comerciais ficam.
3. **Dados que usa:** Formulário do card, tags e etapas do CRM.
4. **Componentes:** `src/interface/95-gravar.js` (`ifSteps`, `ifChange`), `src/crm/24`.
5. **Conversa com o CRM:** `GET load/ID`, `POST update_opportunity`, `POST sync_tags`.
6. **Interação:** Ficha com "Igual ao responsável".
7. **Problemas encontrados:** P20. Depois: P37. Na 2ª auditoria: P42, P45 e P46.
8. **Riscos:** O CRM recusa mexer em card de outra pessoa: o Gerenciador assume primeiro, quando é para você.
9. **Oportunidade de otimização:** Prova pela resposta do CRM quando ela vem completa.
10. **Desempenho:** Um cliente: igual, 1,4 segundo (simulado).
11. **Testes:** `interface.cjs`, `saneamento.cjs`, `unit.cjs` (`sanDireto`), `crm-doente.cjs`.
12. **O que mudou nesta auditoria:** Etapas do CRM no lugar da lista fixa. Assumir que para no meio termina depois; recusa num card não prende os outros.
13. **Como foi validado:** CRM fictício com etapa nova e renomeada.
14. **Resultado:** Sem recusa falsa e sem ficar pela metade.

### Mudar etapa

1. **Para que serve:** Mover um ou vários cards no funil.
2. **Como funciona:** Escolhe a etapa e grava. Quem já está nela fica de fora.
3. **Dados que usa:** Etapas do funil, lidas do CRM.
4. **Componentes:** `src/interface/95-gravar.js`, `97-fichas.js`.
5. **Conversa com o CRM:** `GET load/ID`, `POST move_stage`.
6. **Interação:** Ficha com as etapas do funil.
7. **Problemas encontrados:** P20. Depois: P35 e P37. Na 2ª auditoria: P41, P42 e P45.
8. **Riscos:** Etapas de Ganho e Perdido não entram: têm formulário próprio.
9. **Oportunidade de otimização:** A mesma da tag.
10. **Desempenho:** 20 de uma vez: de 35,3 para 22,0 segundos (simulado). Um só: igual.
11. **Testes:** `interface.cjs`, `saneamento.cjs`, `lote-janela.cjs`, `crm-doente.cjs`.
12. **O que mudou nesta auditoria:** Etapas do CRM. Lote em bloco e recusa que não prende a fila.
13. **Como foi validado:** CRM fictício.
14. **Resultado:** Funciona com etapa criada ou renomeada, e o lote de 20 leva 38% menos.

### Perdido

1. **Para que serve:** Encerrar quem não vai comprar, com o motivo.
2. **Como funciona:** Mostra a lista, pede o motivo e grava. Os compromissos abertos são encerrados. Aceita cards de outras pessoas, sem assumir.
3. **Dados que usa:** Card, permissão e lista de motivos do CRM.
4. **Componentes:** `src/interface/95-gravar.js` (`ifLose`), `src/comercial/84`.
5. **Conversa com o CRM:** `GET bootstrap/ID` ou leitura em bloco, `POST mark_lost/ID`.
6. **Interação:** Ficha com motivo e "Tirar" em cada linha.
7. **Problemas encontrados:** P04, P21 e P24. Depois: P35. Na 2ª auditoria: P41, P42 e P45.
8. **Riscos:** Não tem desfazer no CRM: só reabrindo um por um. Por isso nunca é reenviado sem conferir.
9. **Oportunidade de otimização:** Feita: uma leitura vale para o lote.
10. **Desempenho:** 10 de uma vez: de 21,8 para 14,5 segundos (simulado). Um só: igual.
11. **Testes:** `interface.cjs`, `perdidos.cjs`, `abas.cjs`, `lote-janela.cjs`, `crm-doente.cjs`.
12. **O que mudou nesta auditoria:** Prova pela resposta quando completa; chave fixa por pedido. Lote em bloco e recusa que não prende a fila.
13. **Como foi validado:** CRM fictício. O lote já foi usado por você no CRM real em 23/12 (68 cards), na versão anterior.
14. **Resultado:** Menos leituras, mesma segurança.

### Atender um por um

1. **Para que serve:** Passar pelos marcados sem voltar à lista.
2. **Como funciona:** Abre a ficha de cada cliente marcado, na ordem, com Próximo e Sair.
3. **Dados que usa:** Marcados desta aba.
4. **Componentes:** `src/interface/96-app.js`, `98`.
5. **Conversa com o CRM:** Nenhuma própria.
6. **Interação:** Barra no rodapé.
7. **Problemas encontrados:** Nenhum na 1ª auditoria. Na 2ª auditoria: herdava P40.
8. **Riscos:** Nenhum relevante.
9. **Oportunidade de otimização:** Nenhuma.
10. **Desempenho:** Imediato.
11. **Testes:** `interface.cjs`.
12. **O que mudou nesta auditoria:** Herda a proteção contra clique duplo.
13. **Como foi validado:** CRM fictício.
14. **Resultado:** Mantido.

### Mensagens prontas

1. **Para que serve:** Poupar digitação sem automatizar o contato.
2. **Como funciona:** Escolhe o texto que combina com o momento e copia. Nada é enviado sozinho.
3. **Dados que usa:** Textos no programa, com a sua apresentação.
4. **Componentes:** `src/interface/97-fichas.js` (`msg`), `src/atendimento/70`.
5. **Conversa com o CRM:** Nenhuma.
6. **Interação:** Copiar e colar no WhatsApp.
7. **Problemas encontrados:** Nenhum.
8. **Riscos:** O texto ficar velho quando o serviço mudar.
9. **Oportunidade de otimização:** Nenhuma.
10. **Desempenho:** Imediato.
11. **Testes:** `interface.cjs`, `usuario.cjs`.
12. **O que mudou nesta auditoria:** Nada.
13. **Como foi validado:** CRM fictício.
14. **Resultado:** Mantidas.

### Botões dentro do card aberto

1. **Para que serve:** Registrar sem sair do card.
2. **Como funciona:** As mesmas ações da ficha, no topo do card do CRM. Num link aberto em outra aba, usa os dados do próprio card enquanto a carteira é lida.
3. **Dados que usa:** Dados que o CRM já carregou no card.
4. **Componentes:** `src/interface/98-janela-e-card.js` (`ifCardDraw`), `95-gravar.js` (`ifLoose`).
5. **Conversa com o CRM:** `GET timeline/ID` só quando o card tem mais de 15 registros.
6. **Interação:** Botões e atalhos do card.
7. **Problemas encontrados:** P11, P18, P26 e P27. Na 2ª auditoria: P40 e P56.
8. **Riscos:** O CRM redesenha o card inteiro e os botões são recolocados.
9. **Oportunidade de otimização:** Feita: lê só o card aberto e só redesenha quando muda.
10. **Desempenho:** Card aberto e parado, 600 cards: de 4,8% para 0,6% do tempo da página (simulado).
11. **Testes:** `interface.cjs`, `atendimento.cjs`, `leitura.cjs`.
12. **O que mudou nesta auditoria:** Fim do redesenho constante e das teclas invisíveis. Clique duplo grava uma vez, e a janela sabe o que o botão do CRM gravou.
13. **Como foi validado:** Medição e CRM fictício.
14. **Resultado:** Card aberto sem gastar processador.

### Conferir ganho

1. **Para que serve:** Só dar Ganho com contrato assinado e fatura paga.
2. **Como funciona:** Lê contratos e faturas do cliente, diz o que falta e abre o Ganho do CRM com o valor do contrato. O Salvar é seu.
3. **Dados que usa:** Contratos e faturas do CRM.
4. **Componentes:** `src/financeiro/61-pagamentos-e-ganho.js`.
5. **Conversa com o CRM:** Listas de contratos e de faturas.
6. **Interação:** Botão no topo do card.
7. **Problemas encontrados:** P04: leitura pesada do card.
8. **Riscos:** Contrato com valor diferente do card pede conferência manual.
9. **Oportunidade de otimização:** Feita: leitura mais leve.
10. **Desempenho:** Duas leituras; não medido no CRM.
11. **Testes:** `atendimento.cjs`, `interface.cjs`.
12. **O que mudou nesta auditoria:** O card vem pela leitura leve, quando ela traz tudo o que a tela usa.
13. **Como foi validado:** Simulação.
14. **Resultado:** O mesmo resultado, com menos dados baixados.

### Preparar venda

1. **Para que serve:** Montar os dados da venda sem redigitar.
2. **Como funciona:** Abre um formulário com serviços, preços e dados do cliente, e gera o texto para copiar.
3. **Dados que usa:** Tabela de preços guardada no navegador; dados do cliente só na memória.
4. **Componentes:** `src/atendimento/71-resultado-e-fila.js` (`openSale`).
5. **Conversa com o CRM:** Nenhuma gravação.
6. **Interação:** Janela sobre o card.
7. **Problemas encontrados:** Nenhum.
8. **Riscos:** A tabela de preços vive só neste navegador.
9. **Oportunidade de otimização:** Função longa (16 mil caracteres): candidata a separar.
10. **Desempenho:** Imediato.
11. **Testes:** `atendimento.cjs`, `interface.cjs`.
12. **O que mudou nesta auditoria:** Nada.
13. **Como foi validado:** Simulação.
14. **Resultado:** Mantida.

### Fila de gravação, Desfazer e Para conferir

1. **Para que serve:** Gravar por trás enquanto você segue trabalhando, sem perder nem repetir.
2. **Como funciona:** Cada pedido fica guardado no navegador até o CRM confirmar. Em lote há 6 segundos para desfazer; um cliente só grava na hora. O que não for confirmado aparece em Para conferir, com Tentar de novo e Descartar.
3. **Dados que usa:** Pedido com número do card, texto da nota e data.
4. **Componentes:** `src/janela/91-gravacao.js`.
5. **Conversa com o CRM:** A do pedido. Sempre confere antes de repetir.
6. **Interação:** Rodapé da janela mostra o passo; aviso ao sair da página com gravação andando.
7. **Problemas encontrados:** P09, P10, P17, P22, P23, P31, P33. Depois: P36 e P39. Na 2ª auditoria: P41 a P43, P47 a P54.
8. **Riscos:** Computador desligado no meio: o pedido continua na próxima vez que o CRM for aberto.
9. **Oportunidade de otimização:** Feita.
10. **Desempenho:** 10 atendimentos seguidos: de 68,0 para 19,2 segundos (simulado).
11. **Testes:** `abas.cjs`, `interface.cjs`, `janela.cjs`, `unit.cjs`, `lote-janela.cjs`, `crm-doente.cjs`.
12. **O que mudou nesta auditoria:** Um registro por pedido, troca de aba, queda de internet, reenvio único com a mesma chave. Um cliente passa na frente do lote; CRM fora do ar espera; recusa fica no card; tentar e descartar em grupo; aviso ao fechar a página.
13. **Como foi validado:** CRM fictício com várias abas.
14. **Resultado:** Nenhum pedido perdido ou repetido em cerca de 7.500 gravações simuladas com falhas.

## Por trás das telas

| Função | Antes | Agora |
|---|---|---|
| [Proteção de tráfego](#proteção-de-tráfego) | atrapalhava: modo lento quase sempre ligado | corrigida |
| [Várias abas](#várias-abas) | cada aba trabalhava sozinha | reescrita |
| [Usuário logado](#usuário-logado) | funcionava bem | mantido |
| [Dados guardados no navegador](#dados-guardados-no-navegador) | funcionavam, com leitura pesada e disputa entre abas | corrigidos |
| [Histórico comercial](#histórico-comercial) | funcionava, com dois registros errados | corrigido |
| [Monitor de pagamentos](#monitor-de-pagamentos) | funcionava, mas uma linha estranha derrubava tudo | corrigido |
| [Silenciar avisos do CRM e o som da agenda](#silenciar-avisos-do-crm-e-o-som-da-agenda) | funcionava bem | mantido |
| [Painéis do card e Reagendar do CRM](#painéis-do-card-e-reagendar-do-crm) | funcionavam, redesenhando sem parar | mantidos, mais leves |
| [Contrato no card de renovação](#contrato-no-card-de-renovação) | funcionava | mantido, com leitura mais leve |
| [Telefone e WhatsApp do card](#telefone-e-whatsapp-do-card) | funcionava | corrigido |
| [Diagnóstico, registro de falhas e Sentinela](#diagnóstico-registro-de-falhas-e-sentinela) | funcionava, escondendo o código do erro | corrigido |

### Proteção de tráfego

1. **Para que serve:** Não sobrecarregar o CRM nem brigar com a sua tela.
2. **Como funciona:** Uma fila única para todas as abas: um pedido por vez, com 125 milissegundos de intervalo. Se o CRM recusar ou parar de responder, espera e tenta depois. Gravação passa na frente de leitura.
3. **Dados que usa:** Contadores e pausas no navegador, sem dados de cliente.
4. **Componentes:** `src/core/11-som-trafego-silencio.js`, `src/core/14-pedidos-ao-crm.js`.
5. **Conversa com o CRM:** Observa os pedidos do Gerenciador e os do próprio CRM.
6. **Interação:** Nenhuma. O estado aparece em Diagnóstico.
7. **Problemas encontrados:** P01, P06, P07, P08, P10. Na 2ª auditoria: P47, P48 e P53.
8. **Riscos:** Ritmo rápido demais poderia incomodar o servidor: o intervalo e o limite de um pedido por vez foram mantidos.
9. **Oportunidade de otimização:** Feita.
10. **Desempenho:** Reagendar 45 cards com as consultas do CRM ligadas: de 238 a 295 segundos para 107 a 141 (simulado).
11. **Testes:** `trafego.cjs` (16 testes, com relógio simulado). `crm-doente.cjs`.
12. **O que mudou nesta auditoria:** Limite de lentidão de 15 segundos, categoria própria para as consultas do CRM, sessão vencida por página, limite de tempo em tudo. Desvio para a entrada é reconhecido, e recusa de consulta do CRM não para as gravações.
13. **Como foi validado:** Simulação com o código real.
14. **Resultado:** A pausa só entra quando há motivo.

### Várias abas

1. **Para que serve:** Trabalhar com mais de uma aba sem uma atrapalhar a outra.
2. **Como funciona:** O que uma aba lê ou grava aparece nas outras pela memória do navegador. Só uma aba lê, só uma grava, só uma confere pagamentos.
3. **Dados que usa:** Carteira, card gravado e pagamentos, só em memória.
4. **Componentes:** `src/janela/93-entre-abas.js` e as travas do navegador (Web Locks).
5. **Conversa com o CRM:** Nenhuma própria: serve para pedir menos.
6. **Interação:** Nenhuma.
7. **Problemas encontrados:** P15, P19, P22, P23, P30, P31. Na 2ª auditoria: P54, P56 e P64.
8. **Riscos:** Navegador muito antigo sem esses recursos: cada aba volta a ler por conta própria.
9. **Oportunidade de otimização:** Feita.
10. **Desempenho:** Abrir a segunda aba: de 7,5 para 1,2 segundo (simulado, 100 cards).
11. **Testes:** `abas.cjs` (7 cenários), `monitor.cjs`, `leitura.cjs`, `crm-doente.cjs`.
12. **O que mudou nesta auditoria:** Troca de dados entre abas e travas separadas por assunto. A aba do clique avisa, mesmo se a outra gravou.
13. **Como foi validado:** CRM fictício com 2 e 3 abas.
14. **Resultado:** Sem leitura repetida nem pedido perdido.

### Usuário logado

1. **Para que serve:** Funcionar no login de quem está usando, com nome, tag e cards certos.
2. **Como funciona:** Lê o número do usuário em três lugares da página, que precisam concordar. Só liga para quem está na lista (hoje, você e o Paulo).
3. **Dados que usa:** Número do usuário. Os dados de cada um ficam separados no navegador.
4. **Componentes:** `src/core/09-usuario.js`.
5. **Conversa com o CRM:** Nenhuma.
6. **Interação:** Nenhuma.
7. **Problemas encontrados:** Nenhum.
8. **Riscos:** É trava de uso, não de segurança: as permissões são as do CRM.
9. **Oportunidade de otimização:** Nenhuma.
10. **Desempenho:** Imediato.
11. **Testes:** `usuario.cjs`, `unit.cjs` (`<pure:usuario>`).
12. **O que mudou nesta auditoria:** Nada.
13. **Como foi validado:** CRM fictício. O login real do Paulo ainda não foi usado.
14. **Resultado:** Mantido.

### Dados guardados no navegador

1. **Para que serve:** Lembrar cadência, fila, preferências e registros entre uma visita e outra.
2. **Como funciona:** Cada assunto tem a própria chave. Toda gravação é relida para conferir; se o navegador estiver cheio, o Gerenciador avisa e para de gravar.
3. **Dados que usa:** Números, datas e estados. Nenhum telefone, documento ou conversa.
4. **Componentes:** `src/core/12-armazenamento-e-travas.js`, `09-usuario.js`.
5. **Conversa com o CRM:** Nenhuma.
6. **Interação:** Nenhuma.
7. **Problemas encontrados:** P02, P19, P22. Na 2ª auditoria: P59, P67 e P70.
8. **Riscos:** Limpar os dados do Chrome apaga cadência local e histórico comercial; a tentativa volta pelas notas do CRM, o histórico não.
9. **Oportunidade de otimização:** Feita: leitura conferida fica na memória.
10. **Desempenho:** Leitura da cadência: de 2 para 0,04 milissegundo com 600 cards (simulado).
11. **Testes:** `unit.cjs`, `atendimento.cjs`, `leitura.cjs`.
12. **O que mudou nesta auditoria:** `storedOnce`, registros separados por card e por pedido. Gravações juntas durante a leitura, e texto estragado é descartado sem travar nada.
13. **Como foi validado:** Medição e testes.
14. **Resultado:** Cinco vezes menos gravações na primeira leitura de uma carteira grande.

### Histórico comercial

1. **Para que serve:** Ter base para Resultados, Perdas e Desempenho.
2. **Como funciona:** Guarda cada passo confirmado: tentativa, resposta, proposta, mudança de etapa, ganho e perda. O mesmo fato não entra duas vezes.
3. **Dados que usa:** Banco no navegador (IndexedDB), sem nomes nem textos.
4. **Componentes:** `src/core/13-eventos-comerciais.js`.
5. **Conversa com o CRM:** Nenhuma própria.
6. **Interação:** "Conferir histórico comercial" em Diagnóstico.
7. **Problemas encontrados:** P21, P25.
8. **Riscos:** Fica só neste navegador e não tem cópia.
9. **Oportunidade de otimização:** Nenhuma.
10. **Desempenho:** Grava em segundo plano.
11. **Testes:** `unit.cjs` (`eventos`), `atendimento.cjs`, `perdidos.cjs`.
12. **O que mudou nesta auditoria:** Data local e responsável da perda.
13. **Como foi validado:** Testes.
14. **Resultado:** Registros corretos.

### Monitor de pagamentos

1. **Para que serve:** Avisar quem pagou e quem está devendo.
2. **Como funciona:** A cada 15 minutos lê pagamentos e faturas, junta por cliente e confere o card e o contrato de cada pagamento novo. O que já está em Ganho com contrato assinado sai sozinho.
3. **Dados que usa:** Números de pagamentos já vistos. Nomes e valores só na memória.
4. **Componentes:** `src/financeiro/62-monitor-pagamentos.js`, `61`.
5. **Conversa com o CRM:** `POST payments/table`, `POST invoices/table`, busca de cards e página do contrato.
6. **Interação:** Visto, Cobrar e Abrir card.
7. **Problemas encontrados:** P04, P06 (busca de card sem limite de tempo), P12, P13, P14 e P15. Na 2ª auditoria: P60, P61 e P66. No ensaio com o CRM real: P72.
8. **Riscos:** Muitos clientes novos juntos: a primeira conferência leva perto de 2 minutos (22 pagamentos, medido por você no CRM).
9. **Oportunidade de otimização:** Feita: uma aba confere por todas.
10. **Desempenho:** Com 2 abas, metade dos pedidos (simulado). Conferir 12 pagamentos leva cerca de 40 segundos, com pausas (CRM real).
11. **Testes:** `monitor.cjs` (9 cenários), `unit.cjs`, `leitura.cjs`.
12. **O que mudou nesta auditoria:** Espera a leitura dos clientes. Linha estranha fica de fora, valor parcial correto, uma aba só, busca de card com limite de tempo. Diz a hora, o motivo da falha e de quem é o card; acha venda em card novo.
13. **Como foi validado:** CRM fictício; dois cenários falham na versão antiga. A ordem com a leitura, também no CRM real.
14. **Resultado:** Uma linha ruim não esconde mais os pagamentos, e falha não fica calada.

### Silenciar avisos do CRM e o som da agenda

1. **Para que serve:** Tirar da frente os avisos que interrompem.
2. **Como funciona:** Adia ou fecha os avisos do próprio CRM pelos botões deles e abafa o som repetido.
3. **Dados que usa:** Preferência ligada ou desligada.
4. **Componentes:** `src/core/11-som-trafego-silencio.js`.
5. **Conversa com o CRM:** Usa os botões do CRM.
6. **Interação:** Chave em Ajustes.
7. **Problemas encontrados:** Nenhum.
8. **Riscos:** O CRM mudar a janela de aviso.
9. **Oportunidade de otimização:** Nenhuma.
10. **Desempenho:** Sem custo quando não há aviso.
11. **Testes:** `atendimento.cjs`.
12. **O que mudou nesta auditoria:** Nada.
13. **Como foi validado:** Simulação.
14. **Resultado:** Mantido.

### Painéis do card e Reagendar do CRM

1. **Para que serve:** Deixar o card como você está acostumado.
2. **Como funciona:** Recolhe o painel de WhatsApp e o Assistente ao abrir o card, destrava o Reagendar do CRM e acerta a data que ele abre errada.
3. **Dados que usa:** Nenhum dado.
4. **Componentes:** `src/crm/22-paineis-e-reagendar-nativo.js`.
5. **Conversa com o CRM:** Só clica nos botões do CRM.
6. **Interação:** Automática.
7. **Problemas encontrados:** P11 e P74.
8. **Riscos:** O CRM mudar esses botões: a Sentinela avisa.
9. **Oportunidade de otimização:** Feita junto com P11.
10. **Desempenho:** Conferência a cada 0,75 segundo com card aberto.
11. **Testes:** `atendimento.cjs`.
12. **O que mudou nesta auditoria:** Fim da reação às próprias mudanças. O Assistente aberto à mão não fecha mais sozinho.
13. **Como foi validado:** Suíte longa e um cenário novo com o computador ocupado.
14. **Resultado:** Mantido, mais leve.

### Contrato no card de renovação

1. **Para que serve:** Ver se o contrato está assinado sem sair do card.
2. **Como funciona:** Lê o contrato vinculado e mostra assinado ou não, com a hora da leitura. "Copiar dados do atendimento" junta o que se usa no fechamento.
3. **Dados que usa:** Dados do contrato só na memória, por até 15 minutos.
4. **Componentes:** `src/financeiro/60-contrato.js`.
5. **Conversa com o CRM:** Página do contrato e visualização.
6. **Interação:** Selo no card, botão de reler e copiar.
7. **Problemas encontrados:** P04: leitura pesada do card.
8. **Riscos:** O CRM mudar o texto do contrato.
9. **Oportunidade de otimização:** Feita: leitura mais leve.
10. **Desempenho:** Uma ou duas leituras por card; não medido de novo.
11. **Testes:** `atendimento.cjs`, `unit.cjs` (`ctrAge`).
12. **O que mudou nesta auditoria:** O card vem pela leitura leve, quando ela traz tudo o que a tela usa.
13. **Como foi validado:** Simulação.
14. **Resultado:** O mesmo resultado, com menos dados baixados.

### Telefone e WhatsApp do card

1. **Para que serve:** Copiar o telefone e abrir a conversa com um clique.
2. **Como funciona:** Põe um botão ao lado do telefone e libera o WhatsApp quando não há gravação em andamento.
3. **Dados que usa:** Telefone só na tela.
4. **Componentes:** `src/comercial/81-renovacoes.js` (telefone), `src/atendimento/70` e `71` (WhatsApp).
5. **Conversa com o CRM:** Nenhuma.
6. **Interação:** Botão no card.
7. **Problemas encontrados:** P27.
8. **Riscos:** Telefone em formato fora do comum não ganha botão.
9. **Oportunidade de otimização:** Nenhuma.
10. **Desempenho:** Imediato.
11. **Testes:** `atendimento.cjs`.
12. **O que mudou nesta auditoria:** Espera a gravação do mesmo card.
13. **Como foi validado:** Simulação.
14. **Resultado:** Sem ação no meio de uma gravação.

### Diagnóstico, registro de falhas e Sentinela

1. **Para que serve:** Descobrir a causa quando algo dá errado, sem expor cliente.
2. **Como funciona:** Junta falhas, tempos e situação num arquivo que você baixa. A Sentinela confere, só olhando, se o CRM mudou algo de que o Gerenciador depende.
3. **Dados que usa:** Códigos, horários e contagens. Sem nomes, telefones ou textos.
4. **Componentes:** `src/core/10`, `src/diagnostico/40` e `41`.
5. **Conversa com o CRM:** Nenhuma.
6. **Interação:** Um botão em Ajustes.
7. **Problemas encontrados:** P16.
8. **Riscos:** O arquivo só ajuda se for baixado logo depois do problema.
9. **Oportunidade de otimização:** Nenhuma.
10. **Desempenho:** Conferência a cada 4 segundos, menos de 1 milissegundo.
11. **Testes:** `unit.cjs` (`falhas`, `sentinel`), `atendimento.cjs`.
12. **O que mudou nesta auditoria:** Código do erro preservado e abas somadas.
13. **Como foi validado:** Testes.
14. **Resultado:** Diagnóstico mais útil.

## Painel antigo

| Função | Antes | Agora |
|---|---|---|
| [Painel antigo](#painel-antigo) | funcionava | mantido |
| [Ler Kanban e Carregar carteira completa](#ler-kanban-e-carregar-carteira-completa) | funcionava bem | mantidos |
| [Meu dia](#meu-dia) | funcionava | mantido, mais leve |
| [Faixa do card e teclas](#faixa-do-card-e-teclas) | funcionava, com redesenho constante | corrigida e mais leve |
| [Cadência no painel antigo](#cadência-no-painel-antigo) | funcionava, travando com muitos clientes | corrigida |
| [Reagendar em lote](#reagendar-em-lote) | funcionava, lento com as consultas do CRM | corrigido |
| [Reagendar no card](#reagendar-no-card) | funcionava | mantido |
| [Agenda: sem compromisso para a fila](#agenda-sem-compromisso-para-a-fila) | funcionava bem | mantida |
| [Saneamento](#saneamento) | funcionava, com recusa falsa de etapa | corrigido |
| [Perdidos em lote](#perdidos-em-lote) | funcionava, com perda de outra pessoa nos seus números | corrigido |
| [Filtrar e marcar](#filtrar-e-marcar) | funcionava bem | mantido |
| [Atender marcados](#atender-marcados) | funcionava bem | mantido |
| [Pendências](#pendências) | funcionava bem | mantidas |
| [Análise de renovações](#análise-de-renovações) | funcionava | mantida, com leitura mais leve |
| [Pagamentos e contratos](#pagamentos-e-contratos) | funcionava | mantidos, com leitura mais leve |
| [Motivos de perda](#motivos-de-perda) | funcionava, com perda de outra pessoa nos seus números | corrigido |
| [Desempenho e funil](#desempenho-e-funil) | funcionava, com perda de outra pessoa nos seus números | corrigido |
| [Acompanhamento no card](#acompanhamento-no-card) | funcionava bem | mantido |

### Painel antigo

1. **Para que serve:** Continuar disponível para quem preferir e para o que a interface nova ainda não tem.
2. **Como funciona:** Fica montado e escondido. Volta em Ajustes. Áreas: Meu dia, Cadência, Carteira, Lote, Perdas, Desempenho e Ajustes.
3. **Dados que usa:** Os mesmos dados da interface nova.
4. **Componentes:** `src/ui/50-painel.js` e os arquivos de cada área.
5. **Conversa com o CRM:** A de cada área.
6. **Interação:** Abas e botões.
7. **Problemas encontrados:** Abrir Lote não relê o Kanban até você clicar no botão (observado, sem efeito no uso normal).
8. **Riscos:** Duas interfaces para manter. Ver a proposta no roadmap.
9. **Oportunidade de otimização:** Retirar o que a interface nova já substitui, depois que você confirmar que não usa.
10. **Desempenho:** 12 ms de processador em 15 segundos, escondido (simulado).
11. **Testes:** `atendimento.cjs`, `lote.cjs`, `saneamento.cjs`, `perdidos.cjs`, `filtrar.cjs`.
12. **O que mudou nesta auditoria:** Só correções.
13. **Como foi validado:** Suíte longa.
14. **Resultado:** Funciona como antes.

### Ler Kanban e Carregar carteira completa

1. **Para que serve:** Dar ao painel antigo a lista de cards da tela.
2. **Como funciona:** Lê os cards que o Kanban mostra ou manda o CRM carregar todos.
3. **Dados que usa:** Cards da tela.
4. **Componentes:** `src/crm/20-leitura-do-crm.js`.
5. **Conversa com o CRM:** Botões "Carregar mais" do CRM.
6. **Interação:** Dois botões no topo.
7. **Problemas encontrados:** Nenhum.
8. **Riscos:** Filtro ligado no CRM limita o que é lido.
9. **Oportunidade de otimização:** Dispensada na interface nova, que lê sozinha.
10. **Desempenho:** 8 ms com 100 cards, 36 com 600 (simulado).
11. **Testes:** `lote.cjs`, `atendimento.cjs`.
12. **O que mudou nesta auditoria:** Nada.
13. **Como foi validado:** Medição.
14. **Resultado:** Mantido.

### Meu dia

1. **Para que serve:** Resumo do dia no painel antigo.
2. **Como funciona:** Retomadas de hoje, resultados, pagamentos e contratos.
3. **Dados que usa:** Resultados do dia e cadência.
4. **Componentes:** `src/ui/51-meu-dia.js`, `src/atendimento/71`.
5. **Conversa com o CRM:** Nenhuma própria.
6. **Interação:** Botões por linha.
7. **Problemas encontrados:** P02, P12.
8. **Riscos:** Nenhum relevante.
9. **Oportunidade de otimização:** Nenhuma.
10. **Desempenho:** Desenho sob demanda.
11. **Testes:** `atendimento.cjs`, `monitor.cjs`.
12. **O que mudou nesta auditoria:** Leitura em memória.
13. **Como foi validado:** Suíte longa.
14. **Resultado:** Mantido.

### Faixa do card e teclas

1. **Para que serve:** Resultado do atendimento dentro do card, no painel antigo.
2. **Como funciona:** Mostra os resultados, a prévia e Confirmar. Teclas 1 a 4 e F.
3. **Dados que usa:** Card aberto.
4. **Componentes:** `src/atendimento/71`, `src/comercial/80`, `src/ui/52`.
5. **Conversa com o CRM:** O formulário do próprio CRM.
6. **Interação:** Botões e teclas.
7. **Problemas encontrados:** P11, P26, P29.
8. **Riscos:** O CRM redesenhar o card no meio da prévia: a gravação é recusada e nada muda.
9. **Oportunidade de otimização:** Feita.
10. **Desempenho:** Fim do redesenho constante.
11. **Testes:** `atendimento.cjs`, `interface.cjs`.
12. **O que mudou nesta auditoria:** Só redesenha quando o card muda; teclas só no painel antigo.
13. **Como foi validado:** Suíte longa.
14. **Resultado:** Mantida, mais leve.

### Cadência no painel antigo

1. **Para que serve:** As mesmas tentativas, na faixa do card e numa lista.
2. **Como funciona:** Linha de etapas, Sem retorno com um clique, Adiar, incluir e acompanhar resultados por tentativa.
3. **Dados que usa:** Cadência no navegador e notas do CRM.
4. **Componentes:** `src/comercial/80-cadencia.js`.
5. **Conversa com o CRM:** O formulário do próprio CRM.
6. **Interação:** Botões na faixa.
7. **Problemas encontrados:** P02. Na 2ª auditoria: P63, P68, P69 e P70.
8. **Riscos:** As mesmas da aba Cadência.
9. **Oportunidade de otimização:** Feita.
10. **Desempenho:** Ver P02.
11. **Testes:** `atendimento.cjs`, `unit.cjs` (`cadencia`), `leitura.cjs`.
12. **O que mudou nesta auditoria:** Leitura em memória. As mesmas regras corrigidas da interface nova.
13. **Como foi validado:** Suíte longa.
14. **Resultado:** Mantida.

### Reagendar em lote

1. **Para que serve:** Levar todos os atrasados para um dia, no painel antigo.
2. **Como funciona:** Um botão, uma confirmação. Cada card é conferido antes e depois. Se o CRM recusar, recarrega e continua de onde parou.
3. **Dados que usa:** Fila guardada no navegador.
4. **Componentes:** `src/agenda/32-lote.js`, `src/crm/23`.
5. **Conversa com o CRM:** Leitura em bloco e `POST postpone_activity/ID`.
6. **Interação:** Pausar, Parar e Retomar.
7. **Problemas encontrados:** P01 e P04. Na 2ª auditoria: P45 e P68.
8. **Riscos:** Sessão vencida no meio: recarrega sozinho e retoma.
9. **Oportunidade de otimização:** Feita (modo lento).
10. **Desempenho:** No CRM real, 1,4 segundo por card (23/12).
11. **Testes:** `lote.cjs` (19 cenários), `unit.cjs`.
12. **O que mudou nesta auditoria:** Sai do modo lento falso. Leitura leve do card. Recusa clara termina na hora; Sexta-feira Santa é pulada.
13. **Como foi validado:** CRM fictício.
14. **Resultado:** Ritmo estável.

### Reagendar no card

1. **Para que serve:** Trocar a data de um compromisso dentro do card, com prova.
2. **Como funciona:** Usa a janela Reagendar do próprio CRM e confere no histórico.
3. **Dados que usa:** Card aberto.
4. **Componentes:** `src/agenda/31-reagendar.js`.
5. **Conversa com o CRM:** A janela do CRM.
6. **Interação:** Botão na faixa.
7. **Problemas encontrados:** Nenhum novo.
8. **Riscos:** Vários compromissos no mesmo card: só a próxima ação é tocada.
9. **Oportunidade de otimização:** Substituído pela interface nova.
10. **Desempenho:** Não medido de novo.
11. **Testes:** `atendimento.cjs`, `unit.cjs` (`activityProof`).
12. **O que mudou nesta auditoria:** Nada.
13. **Como foi validado:** Suíte longa.
14. **Resultado:** Mantido.

### Agenda: sem compromisso para a fila

1. **Para que serve:** Agendar em série quem ficou sem compromisso.
2. **Como funciona:** Junta os cards, mostra a prévia, pede uma aprovação e grava um a um pelo formulário do CRM.
3. **Dados que usa:** Fila no navegador.
4. **Componentes:** `src/agenda/30-fila-e-provas.js`.
5. **Conversa com o CRM:** O formulário do CRM.
6. **Interação:** Prévia e aprovação.
7. **Problemas encontrados:** Nenhum novo.
8. **Riscos:** Mais lento que a interface nova, porque abre cada card.
9. **Oportunidade de otimização:** Substituída por "Pôr na cadência" e "Reagendar".
10. **Desempenho:** Não medido de novo.
11. **Testes:** `atendimento.cjs`.
12. **O que mudou nesta auditoria:** Nada.
13. **Como foi validado:** Suíte longa.
14. **Resultado:** Mantida.

### Saneamento

1. **Para que serve:** Acertar tag, responsável e etapa de muitos cards.
2. **Como funciona:** Confere no servidor, mostra o que vai mudar, pede aprovação e grava sem abrir os cards.
3. **Dados que usa:** Formulário, tags e etapas do CRM.
4. **Componentes:** `src/crm/21` e `24`.
5. **Conversa com o CRM:** `load`, `update_opportunity`, `sync_tags`, `move_stage`, leitura em bloco.
6. **Interação:** Prévia e aprovação.
7. **Problemas encontrados:** P20. Na 2ª auditoria: P45.
8. **Riscos:** Card que muda no meio é pulado com o motivo.
9. **Oportunidade de otimização:** Prova pela resposta quando completa.
10. **Desempenho:** Não medido no CRM.
11. **Testes:** `saneamento.cjs` (13 cenários), `unit.cjs`.
12. **O que mudou nesta auditoria:** Etapas do CRM. Recusa clara termina na hora.
13. **Como foi validado:** CRM fictício.
14. **Resultado:** Sem recusa falsa.

### Perdidos em lote

1. **Para que serve:** O mesmo Perdido, no painel antigo, com relatório.
2. **Como funciona:** Confere em bloco, grava um a um e confere tudo no fim.
3. **Dados que usa:** Motivos do CRM.
4. **Componentes:** `src/comercial/84-perdidos-lote.js`.
5. **Conversa com o CRM:** Leitura em bloco, `mark_lost`.
6. **Interação:** Motivo do lote, com troca por card.
7. **Problemas encontrados:** P04, P21 e P32. Na 2ª auditoria: P45.
8. **Riscos:** Compromisso vencido continua aberto no CRM (limite do CRM; você decidiu deixar assim).
9. **Oportunidade de otimização:** Nenhuma.
10. **Desempenho:** 55 cards em 1 minuto e 7 segundos no CRM real (23/12).
11. **Testes:** `perdidos.cjs` (18 cenários), `unit.cjs`.
12. **O que mudou nesta auditoria:** Responsável guardado no registro; leitura leve do card. Recusa clara termina na hora.
13. **Como foi validado:** Teste que falha na versão antiga.
14. **Resultado:** Números corretos.

### Filtrar e marcar

1. **Para que serve:** Contar e marcar cards por atendente, tag, tempo e etapa.
2. **Como funciona:** Conta no CRM, aplica o filtro no Kanban e marca só os que vieram na contagem.
3. **Dados que usa:** Filtro do CRM.
4. **Componentes:** `src/crm/25-filtrar-e-marcar.js`.
5. **Conversa com o CRM:** `GET kanban/data` e `stage_cards`.
6. **Interação:** Caixa com os filtros.
7. **Problemas encontrados:** Nenhum.
8. **Riscos:** Altera o filtro da tela do CRM; "Voltar ao filtro de antes" devolve.
9. **Oportunidade de otimização:** A interface nova filtra sem mexer na tela do CRM.
10. **Desempenho:** 74 marcados em menos de 1 minuto no CRM real (23/12).
11. **Testes:** `filtrar.cjs` (15 cenários), `unit.cjs`.
12. **O que mudou nesta auditoria:** Leitura compartilhada com a interface nova.
13. **Como foi validado:** CRM fictício.
14. **Resultado:** Mantido.

### Atender marcados

1. **Para que serve:** Abrir os marcados em sequência, no painel antigo.
2. **Como funciona:** Abre um card por vez e lembra onde parou.
3. **Dados que usa:** Posição da fila, só números.
4. **Componentes:** `src/atendimento/71-resultado-e-fila.js`.
5. **Conversa com o CRM:** Nenhuma própria.
6. **Interação:** Próximo, Pular e Recomeçar.
7. **Problemas encontrados:** Nenhum.
8. **Riscos:** Nenhum relevante.
9. **Oportunidade de otimização:** Substituído por "Atender um por um".
10. **Desempenho:** Não medido.
11. **Testes:** `atendimento.cjs`.
12. **O que mudou nesta auditoria:** Nada.
13. **Como foi validado:** Suíte longa.
14. **Resultado:** Mantido.

### Pendências

1. **Para que serve:** Não perder uma gravação que o CRM não confirmou.
2. **Como funciona:** Bloqueia novas ações no card até você conferir.
3. **Dados que usa:** Registro no navegador.
4. **Componentes:** `src/core/12`, `src/agenda/30`.
5. **Conversa com o CRM:** Releitura do card, só consulta.
6. **Interação:** Conferir e resolver.
7. **Problemas encontrados:** Nenhum novo.
8. **Riscos:** Pendência antiga esquecida mantém o card bloqueado: aparece em Para conferir.
9. **Oportunidade de otimização:** Nenhuma.
10. **Desempenho:** Imediato.
11. **Testes:** `atendimento.cjs`.
12. **O que mudou nesta auditoria:** Nada.
13. **Como foi validado:** Suíte longa.
14. **Resultado:** Mantido.

### Análise de renovações

1. **Para que serve:** Saber qual contrato vence e em que ordem atender.
2. **Como funciona:** Lê os cards de Renovação, os contratos e a carta de renovação, e ordena por vencimento.
3. **Dados que usa:** Contratos do CRM, em memória e no navegador (datas).
4. **Componentes:** `src/comercial/81-renovacoes.js`.
5. **Conversa com o CRM:** Lista de contratos, card e página do contrato.
6. **Interação:** Analisar, Parar e Retomar.
7. **Problemas encontrados:** P04: leitura pesada do card.
8. **Riscos:** Contrato sem data clara vai para revisão.
9. **Oportunidade de otimização:** Feita: leitura mais leve.
10. **Desempenho:** Não medido no CRM.
11. **Testes:** `atendimento.cjs`.
12. **O que mudou nesta auditoria:** Os cards vêm pela leitura leve, quando ela traz tudo o que a tela usa.
13. **Como foi validado:** Simulação.
14. **Resultado:** O mesmo resultado, com menos dados baixados.

### Pagamentos e contratos

1. **Para que serve:** Ver, no painel antigo, quem pagou e assinou.
2. **Como funciona:** Compara os cards em Ag. Ass./Pag. com contratos e faturas.
3. **Dados que usa:** Financeiro do CRM, só em memória.
4. **Componentes:** `src/financeiro/61-pagamentos-e-ganho.js`.
5. **Conversa com o CRM:** Listas de contratos e faturas.
6. **Interação:** Atualizar.
7. **Problemas encontrados:** P04: leitura pesada do card.
8. **Riscos:** Valor diferente do card pede conferência.
9. **Oportunidade de otimização:** Feita: leitura mais leve.
10. **Desempenho:** Não medido no CRM.
11. **Testes:** `atendimento.cjs`.
12. **O que mudou nesta auditoria:** Os cards vêm pela leitura leve, quando ela traz tudo o que a tela usa.
13. **Como foi validado:** Simulação.
14. **Resultado:** O mesmo resultado, com menos dados baixados.

### Motivos de perda

1. **Para que serve:** Entender por que as vendas se perdem.
2. **Como funciona:** Lê o motivo do CRM, agrupa e compara períodos.
3. **Dados que usa:** Histórico comercial.
4. **Componentes:** `src/comercial/82-perdas.js`.
5. **Conversa com o CRM:** Lista de perdidos e cards, quando você importa.
6. **Interação:** Períodos e importação.
7. **Problemas encontrados:** P04, P06 (lista de perdidos sem limite de tempo) e P21.
8. **Riscos:** Motivo "Outro" depende do texto digitado.
9. **Oportunidade de otimização:** Nenhuma.
10. **Desempenho:** Soma sob demanda.
11. **Testes:** `atendimento.cjs`, `unit.cjs` (`perdas`).
12. **O que mudou nesta auditoria:** Perda de outra pessoa fica fora. A lista tem limite de tempo, e os cards vêm pela leitura leve.
13. **Como foi validado:** Testes.
14. **Resultado:** Números corretos, e uma lista sem resposta não trava mais as abas.

### Desempenho e funil

1. **Para que serve:** Medir conversão, tempo em cada etapa e resultado da cadência.
2. **Como funciona:** Lê o histórico de etapas do CRM e soma por período.
3. **Dados que usa:** Histórico comercial e etapas.
4. **Componentes:** `src/comercial/83-desempenho.js`.
5. **Conversa com o CRM:** Lista de oportunidades e históricos, quando você pede.
6. **Interação:** Períodos.
7. **Problemas encontrados:** P04, P06 (lista de oportunidades sem limite de tempo) e P21.
8. **Riscos:** A primeira leitura é longa; pode ser retomada.
9. **Oportunidade de otimização:** Nenhuma.
10. **Desempenho:** Uma leitura por card novo ou mudado.
11. **Testes:** `atendimento.cjs`, `unit.cjs` (`desempenho`).
12. **O que mudou nesta auditoria:** Perda de outra pessoa fica fora. A lista tem limite de tempo, e os cards vêm pela leitura leve.
13. **Como foi validado:** Suíte longa, `trafego.cjs` e `perdidos.cjs`.
14. **Resultado:** Números corretos, e uma lista sem resposta não trava mais as abas.

### Acompanhamento no card

1. **Para que serve:** Registrar uma nota com retorno, com rascunho e modelo, no painel antigo.
2. **Como funciona:** Preenche o formulário do CRM, salva e confere no histórico.
3. **Dados que usa:** Modelos sem dados de cliente.
4. **Componentes:** `src/atendimento/70-acompanhamento.js`.
5. **Conversa com o CRM:** O formulário do CRM.
6. **Interação:** Bloco no card.
7. **Problemas encontrados:** Nenhum novo.
8. **Riscos:** Rascunho aberto no CRM bloqueia a gravação, de propósito.
9. **Oportunidade de otimização:** Substituído pelos botões do card.
10. **Desempenho:** Não medido de novo.
11. **Testes:** `atendimento.cjs`.
12. **O que mudou nesta auditoria:** Nada.
13. **Como foi validado:** Suíte longa.
14. **Resultado:** Mantido.

## Inventário técnico

O inventário por arquivo, com temporizadores, armazenamento, rotas do CRM e travas, está em [ARCHITECTURE.md](../ARCHITECTURE.md).
