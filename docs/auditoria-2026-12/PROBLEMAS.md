# Registro de problemas e correções

Auditoria de dezembro de 2026. Versão de origem: 0.11.1.1. Versão com as correções: 0.12.0.0 (não publicada).

Como ler: **medido no CRM** = visto no CRM real, só com leitura. **Simulado** = reproduzido contra o CRM fictício dos testes, com os tempos medidos no CRM real. **Pelo código** = confirmado lendo o código, sem reprodução. Nenhuma correção foi ainda usada com gravação no CRM real: isso depende da sua autorização.

## Resumo

70 problemas: 2 críticos, 15 altos, 35 médios e 18 baixos. 61 já existiam (um deles, o P28, nos testes) e 9 nasceram nas minhas próprias mudanças, corrigidos antes de qualquer publicação. Do P01 ao P39 são da primeira auditoria; do P40 ao P70, da segunda.

| Nº | Problema | Gravidade | Situação |
|---|---|---|---|
| P01 | O Gerenciador entrava em "modo lento" quase o tempo todo | alta | corrigido |
| P02 | Tela parada ao ler carteira grande | alta | corrigido |
| P03 | Cada atendimento abria uma cópia escondida do CRM e fazia 10 pedidos | alta | corrigido |
| P04 | A leitura do card trazia a tela inteira junto | média | corrigido |
| P05 | A carteira inteira era relida a cada abertura | alta | corrigido |
| P06 | Três leituras sem limite de tempo podiam travar todas as abas | alta | corrigido |
| P07 | Um erro das consultas do próprio CRM parava a fila de gravação | alta | corrigido |
| P08 | Aba esquecida aberta derrubava as abas novas | média | corrigido |
| P09 | Queda de internet no meio de um lote deixava cards em "conferir" | alta | corrigido |
| P10 | "Não gravou" quando o CRM só pediu para esperar | média | corrigido |
| P11 | Com um card aberto, a faixa se redesenhava 8 vezes por segundo | média | corrigido |
| P12 | Pagamento novo não aparecia em Hoje até outra coisa mudar | média | corrigido |
| P13 | Uma linha fora do padrão derrubava o monitor de pagamentos | alta | corrigido |
| P14 | Fatura paga em parte aparecia pelo valor cheio | média | corrigido |
| P15 | Cada aba baixava sozinha as listas de pagamentos | média | corrigido |
| P16 | O diagnóstico escondia o código do erro e uma aba apagava o registro da outra | média | corrigido |
| P17 | Card preso por 90 segundos quando o CRM recusava os campos | média | corrigido |
| P18 | Botões do card aberto remontavam a carteira inteira 2,5 vezes por segundo | média | corrigido |
| P19 | Uma aba apagava o que a outra tinha lido | média | corrigido |
| P20 | Etapa criada ou renomeada no CRM dava erro falso | alta | corrigido |
| P21 | Perda de card de outra pessoa entrava nos seus números depois do F5 | média | corrigido |
| P22 | Duas abas gravando ao mesmo tempo podiam perder pedidos | alta | corrigido |
| P23 | Fechar a aba que gravava parava a fila | média | corrigido |
| P24 | Lote de perdidos relia cada card duas vezes sem necessidade | média | corrigido |
| P25 | Data em horário de Londres num registro interno e histórico de versões dentro do programa | baixa | corrigido |
| P26 | Teclas 1 a 4 abriam uma prévia invisível | média | corrigido |
| P27 | WhatsApp do card não sabia da gravação em andamento por trás | média | corrigido |
| P28 | Quatro testes procuravam botões retirados há 14 versões | baixa | corrigido |
| P29 | (da própria 0.12) aviso da faixa do painel antigo deixou de aparecer | média | corrigido |
| P30 | (da própria 0.12) aba que esperava a outra relia o Kanban | baixa | corrigido |
| P31 | (da própria 0.12) aba escondida ganhava a vez de gravar | média | corrigido |
| P32 | "Conferir de novo" dos perdidos não funcionava logo depois do F5 | baixa | corrigido |
| P33 | Atendimento sem próximo contato esperava 11 segundos à toa | baixa | corrigido |
| P34 | Leitura que falhava só voltava com um clique | alta | corrigido |
| P35 | Os lotes da interface nova reliam card por card | alta | corrigido |
| P36 | Um cliente só esperava o lote inteiro terminar | média | corrigido |
| P37 | Mudar etapa ou tag fazia o histórico do card ser baixado de novo | baixa | corrigido |
| P38 | Card que entrava no meio da contagem derrubava a leitura | média | corrigido |
| P39 | O aviso "Gravado no CRM: N clientes" contava a menos com nomes iguais | baixa | corrigido |
| P40 | Clique duplo gravava também no cliente seguinte | crítica | corrigido |
| P41 | (da própria 0.12) o lote gravava por cima de uma mudança recente | crítica | corrigido |
| P42 | Um card sem permissão prendia a fila inteira | alta | corrigido |
| P43 | CRM fora do ar marcava o lote inteiro como não gravado | alta | corrigido |
| P44 | Reagendar passava por cima da data que outra pessoa mudou | média | corrigido |
| P45 | Recusa clara do CRM tratada como resposta perdida | média | corrigido |
| P46 | Assumir que parava no meio não terminava | média | corrigido |
| P47 | (da própria 0.12) sessão encerrada parecia falta de internet e a fila esperava sem fim | média | corrigido |
| P48 | Consulta automática recusada parava as gravações | média | corrigido |
| P49 | "Não gravou" com o atendimento já no CRM | média | corrigido |
| P50 | (da própria 0.12) uma recusa isolada desligava o envio direto | média | corrigido |
| P51 | (da própria 0.12) lote não via compromisso novo de outra pessoa | baixa | corrigido |
| P52 | Fechar a página com gravação esperando não avisava | baixa | corrigido |
| P53 | Relógio do computador acertado para trás prendia a gravação | baixa | corrigido |
| P54 | (da própria 0.12) a aba do clique não avisava quando a outra gravava | baixa | corrigido |
| P55 | Leitura que falhava se repetia sem parar e engolia cliques | alta | corrigido |
| P56 | A janela não sabia do que você fazia pelos botões do CRM | média | corrigido |
| P57 | A tentativa escolhida em Pôr na cadência era trocada sozinha | média | corrigido |
| P58 | Lista de reserva deixava Clientes vazia | média | corrigido |
| P59 | Card parado há uma semana era relido à toa | média | corrigido |
| P60 | Conferência de pagamentos falhava em silêncio | média | corrigido |
| P61 | Venda nova do mesmo cliente não era achada | média | corrigido |
| P62 | Card continuava bloqueado depois de resolvido | média | corrigido |
| P63 | Aviso automático do CRM tirava o card da cadência | média | corrigido |
| P64 | (da própria 0.12) mensagem errada enquanto outra aba lia | baixa | corrigido |
| P65 | Busca ignorava os filtros sem dizer | baixa | corrigido |
| P66 | Pagamento saía da lista sem rastro | baixa | corrigido |
| P67 | Dado guardado estragado impedia gravar | baixa | corrigido |
| P68 | Sexta-feira Santa contava como dia útil | baixa | corrigido |
| P69 | Cadência antiga podia voltar; histórico de outra venda bloqueava a leitura | baixa | corrigido |
| P70 | Gravações demais no navegador durante a leitura | baixa | corrigido |

## Detalhes

### P01. Modo lento quase permanente
- **Componente:** proteção de tráfego (`src/core/11-som-trafego-silencio.js`).
- **O que acontecia:** qualquer resposta acima de 2 segundos punha todas as abas em modo lento, com 1 segundo de intervalo entre um pedido e outro.
- **Impacto:** as consultas automáticas do próprio CRM levam de 2,3 a 3,9 segundos (medido no CRM) e se repetem a cada 30 segundos. Na prática, o modo lento quase nunca saía. Reagendar 45 cards levava de 238 a 295 segundos em vez de 95 (simulado).
- **Causa raiz:** o limite de 2 segundos foi escolhido sem medir quanto o CRM leva normalmente, e as consultas do CRM contavam como se fossem do Gerenciador.
- **Solução:** o limite passou a 15 segundos e as consultas automáticas do CRM não mudam o ritmo.
- **Validação:** `tests/trafego.cjs`.

### P02. Tela parada ao ler carteira grande
- **Componente:** cadência guardada no navegador (`src/core/12`, `src/comercial/80`).
- **O que acontecia:** cada card mostrado relia e conferia a cadência de todos os outros.
- **Impacto:** na primeira leitura, 1,0 segundo de trabalho da página com 100 cards, 5,4 com 300 e 18,5 com 600, em 186 travadas curtas, a maior de 0,16 segundo (simulado). Numa máquina mais lenta chegou a 43 segundos. O CRM trava junto, porque a tela é a mesma.
- **Causa raiz:** leitura do armazenamento e conferência completa a cada consulta, com custo que cresce com o quadrado do número de cards.
- **Solução:** o resultado conferido fica na memória enquanto o texto guardado e o dia não mudarem.
- **Resultado:** 0,4, 1,3 e 3,7 segundos na versão final, com 2 travadas em 600 cards. Parte do ganho veio depois, no P70.
- **Validação:** medição antes e depois em [DESEMPENHO.md](DESEMPENHO.md).

### P03. Dez pedidos para gravar um atendimento
- **Componente:** gravação por trás (`src/janela/91-gravacao.js`).
- **O que acontecia:** para registrar um atendimento, o Gerenciador abria uma cópia escondida da página do CRM, preenchia o formulário e clicava em Registrar.
- **Impacto:** 6,9 segundos e 10 pedidos por atendimento, 6 deles só para montar a cópia (simulado com os tempos do CRM). Como o CRM atende um pedido por vez, a sua tela esperava junto.
- **Causa raiz:** a cópia escondida foi adotada quando não se conhecia o pedido que o botão Registrar envia.
- **Solução:** o pedido vai direto, com os mesmos campos, na mesma ordem e com a mesma chave contra repetição do botão do CRM. São 3 pedidos: ler o card, registrar e concluir o compromisso anterior. A cópia escondida ficou de reserva: se o CRM recusar o envio direto, a gravação passa por ela e a versão segue só por ela.
- **Validação:** `tests/interface.cjs`, `tests/janela.cjs`. **Falta** uma gravação real autorizada.

### P04. Leitura pesada do card
- **Componente:** leitura do card (`src/core/14-pedidos-ao-crm.js`).
- **O que acontecia:** ler um card trazia o HTML da tela do CRM junto com os dados: 70 a 117 KB (medido no CRM).
- **Solução:** a rota `bootstrap` devolve os mesmos dados em 10 a 29 KB (medido no CRM, 6 de 6 cards iguais). Se ela deixar de existir, o Gerenciador volta sozinho para a antiga.
- **Impacto:** menos dados e uma leitura a menos por card, porque o histórico já vem junto. O tempo do pedido em si é parecido (0,42 segundo nas duas).
- **Validação:** `tests/trafego.cjs`.

### P05. Carteira relida inteira a cada abertura
- **Componente:** leitura da carteira (`src/janela/90-leitura.js`).
- **O que acontecia:** cada abertura, F5 ou aba nova pedia a lista de cards e depois a situação de todos eles, a rota mais lenta do CRM (2,3 a 3,9 segundos por 100 cards, medido).
- **Causa raiz:** não se sabia que a lista do Kanban já traz a data da última mudança de cada card.
- **Solução:** a lista do Kanban basta. Só é relido o histórico de quem mudou desde a última vez, e uma aba nova recebe a carteira pronta da outra.
- **Validação:** em 157 de 157 cards, a data de mudança da lista era igual à da rota lenta (medido no CRM). `tests/janela.cjs`, `tests/abas.cjs`.

### P06. Leituras sem limite de tempo
- **Componente:** contrato, renovações e financeiro.
- **O que acontecia:** três leituras de página não tinham limite. Uma resposta que nunca chegasse segurava a vez de todas as abas.
- **Solução:** todo pedido ao CRM sai de um arquivo só (`src/core/14`), com limite de 25 segundos para leitura e 60 para gravação.
- **Evidência e validação:** reproduzido em `tests/trafego.cjs`.

### P07. Erro das consultas do CRM parava a fila
- **Componente:** proteção de tráfego.
- **O que acontecia:** as consultas que o próprio CRM repete em cada aba (cards novos, situação, avisos) contavam como falha do Gerenciador. Um erro 500 a cada 30 segundos deixava a gravação parada enquanto durasse.
- **Solução:** essas consultas ganharam uma categoria própria e não param nada.
- **Validação:** `tests/trafego.cjs`.

### P08. Aba esquecida derrubava as novas
- **Componente:** proteção de tráfego.
- **O que acontecia:** uma aba aberta desde o dia anterior, já sem sessão, marcava "sessão vencida" para todas a cada 30 segundos.
- **Solução:** a marca vale para a página que recebeu o erro e para as mais antigas que ela.
- **Validação:** `tests/trafego.cjs`.

### P09. Internet caindo no meio do lote
- **Componente:** fila de gravação.
- **O que acontecia:** cada tentativa sem internet contava como falha do card. Depois de algumas, os cards que faltavam iam para "Para conferir", sem que nada tivesse saído do computador.
- **Solução:** sem internet nada é enviado; a fila mostra "sem internet, esperando voltar" e continua sozinha. Falha de rede não conta como tentativa. Pedido enviado sem resposta é conferido no CRM e só vai de novo uma vez, depois de 90 segundos, com a mesma chave.
- **Validação:** `tests/abas.cjs` (queda no meio de 8 cards: os 8 gravados uma vez cada).

### P10. "Não gravou" quando o CRM pediu para esperar
- **Componente:** fila de gravação.
- **O que acontecia:** resposta 429 (excesso de pedidos) na segunda metade da gravação aparecia como "não gravou", com o atendimento já registrado.
- **Solução:** o pedido volta para a fila e, ao retomar, confere o card antes de continuar.
- **Validação:** pelo código e `tests/trafego.cjs`.

### P11. Faixa redesenhada 8 vezes por segundo
- **Componente:** card aberto (`src/crm/22`, `src/comercial/80`).
- **O que acontecia:** cada redesenho da faixa mudava a página, e a mudança pedia outro redesenho.
- **Impacto:** com um card aberto e nada acontecendo, de 1,9% (100 cards) a 4,8% (600 cards) de um núcleo do processador, por aba, o tempo todo (simulado).
- **Causa raiz:** o Gerenciador reagia às próprias mudanças.
- **Solução:** a faixa só se redesenha quando algo do card muda. Uso parado: 0,3% a 0,6%.
- **Validação:** medição e os cenários da faixa em `tests/atendimento.cjs`.

### P12. Pagamento novo sem aparecer em Hoje
- **Componente:** interface nova e monitor. **Causa raiz:** o fim da conferência não avisava a janela. **Solução:** a janela acompanha o número da conferência. **Validação:** simulado.

### P13. Uma linha estranha derrubava o monitor
- **Componente:** monitor de pagamentos.
- **O que acontecia:** uma única linha fora do padrão na lista de faturas ("Data financeira inválida") impedia ver todos os pagamentos, e a leitura inteira se repetia a cada 5 minutos.
- **Solução:** a linha fica de fora, com aviso na tela, e o resto aparece.
- **Validação:** o cenário novo de `tests/monitor.cjs` falha na 0.11.1.1 e passa na 0.12.0.0.

### P14. Fatura paga em parte pelo valor cheio
- **Componente:** monitor de pagamentos. **Impacto:** a cobrança aparecia maior do que o cliente devia. **Solução:** entra só o que falta. **Validação:** `tests/monitor.cjs` e `tests/unit.cjs`.

### P15. Listas de pagamentos baixadas por todas as abas
- **Componente:** monitor de pagamentos.
- **O que acontecia:** cada aba visível baixava as duas listas a cada 15 minutos e conferia os mesmos clientes: 17 pedidos por aba na primeira rodada com 5 clientes novos (simulado).
- **Solução:** uma aba confere e passa o resultado para as outras.
- **Validação:** cenário de duas abas em `tests/monitor.cjs`.

### P16. Diagnóstico sem o que interessa
- **Componente:** registro de falhas (`src/core/10`).
- **O que acontecia:** todo número virava 0, então erro 403, 500 e 503 pareciam iguais; erros diferentes sem código eram somados num só; e a última aba a salvar apagava o registro das outras.
- **Solução:** o código do erro fica, os outros números continuam apagados, e as abas somam os registros.
- **Validação:** `tests/unit.cjs`.

### P17. Card preso por 90 segundos
- **Componente:** fila de gravação. **O que acontecia:** se o CRM recusasse os campos ou não chegasse a enviar, o card ficava 90 segundos esperando uma resposta que não viria, segurando os outros. **Solução:** recusa clara termina na hora, com o motivo que o CRM deu. **Validação:** `tests/interface.cjs`.

### P18. Botões do card remontavam a carteira
- **Componente:** interface nova. **O que acontecia:** com um card aberto, os botões montavam o retrato do funil inteiro 2,5 vezes por segundo para usar um card só. **Solução:** lê só o card. **Validação:** medição em `DESEMPENHO.md`.

### P19. Uma aba apagava o que a outra tinha lido
- **Componente:** leitura da carteira. **Impacto:** históricos pedidos de novo ao CRM sem necessidade. **Causa raiz:** cada aba tinha uma cópia inteira e a última a salvar vencia. **Solução:** cada aba grava só os cards em que mexeu. **Validação:** `tests/abas.cjs`.

### P20. Etapa nova ou renomeada dava erro falso
- **Componente:** mudança de etapa, tag e responsável (`src/crm/24`).
- **O que acontecia:** o nome da etapa era comparado com uma lista escrita no programa. Se alguém criasse ou renomeasse uma etapa do Comercial, todo card dela seria recusado.
- **Solução:** nomes e números das etapas vêm do CRM.
- **Validação:** `tests/interface.cjs` (etapa renomeada e etapa nova).

### P21. Perda de outra pessoa nos seus números
- **Componente:** lote de perdidos. **O que acontecia:** se a perda de um card de outro responsável ficasse sem confirmação e fosse conferida depois de um F5, ela entrava em Perdas e Desempenho como se o card fosse seu. **Causa raiz:** o registro guardado não dizia de quem era o card. **Solução:** agora diz. **Validação:** o cenário novo de `tests/perdidos.cjs` falha na 0.11.1.1 e passa na 0.12.0.0.

### P22. Pedidos perdidos entre duas abas
- **Componente:** fila de gravação.
- **O que acontecia:** todos os pedidos ficavam numa lista só. Duas abas escrevendo quase juntas podiam apagar o pedido uma da outra: 10 de 200 com 20 milissegundos entre escritas, 30 de 200 com 4 (simulado). No uso manual o intervalo é bem maior; o risco era real em lotes simultâneos.
- **Impacto:** um atendimento some da fila sem aviso.
- **Solução:** cada pedido tem o próprio registro.
- **Validação:** `tests/abas.cjs` (dois lotes de 12 ao mesmo tempo: 24 gravados, nenhum repetido).

### P23. Fila parada quando a aba fechava
- **Componente:** fila de gravação. **Solução:** as outras abas esperam a vez e continuam. **Validação:** `tests/abas.cjs` (aba fechada no meio de 20 cards).

### P24. Lote de perdidos com leituras repetidas
- **Componente:** interface nova, Perdido. **Solução:** uma leitura em bloco vale para o lote, e a resposta do CRM serve de prova quando vem completa. **Validação:** `tests/interface.cjs`, `tests/perdidos.cjs`.

### P25. Data e peso interno
- **Componente:** histórico comercial e arquivo do programa. **O que acontecia:** a data da última limpeza usava o horário de Londres (depois das 21h já era o dia seguinte), e 27,5 KB de histórico de versões iam junto no arquivo que o navegador carrega. **Solução:** data local; o histórico foi para `docs/HISTORICO-VERSOES.md`.

### P26. Teclas acionando a faixa escondida
- **Componente:** atalhos do painel antigo. **O que acontecia:** com a interface nova ligada, as teclas 1 a 4 e F abriam uma prévia que ninguém via e deixavam o card ocupado. **Solução:** os atalhos só valem no painel antigo. **Validação:** `tests/interface.cjs`.

### P27. WhatsApp sem saber da gravação
- **Componente:** WhatsApp do card. **O que acontecia:** o botão liberava enquanto a fila ainda gravava o mesmo card. **Solução:** espera a gravação daquele card. **Validação:** pelo código e suíte `atendimento`.

### P28. Testes velhos
- **Componente:** `tests/atendimento.cjs`. **O que acontecia:** 4 cenários de "vencidos" falhavam desde a 0.9.7.0 porque procuravam botões retirados. Não era defeito do programa. **Solução:** viraram 3 cenários da tela atual, com a mesma regra comercial.

### P29 a P31. Defeitos criados durante a própria correção
- **P29:** ao tirar o redesenho constante (P11), o aviso "A data precisa ser a partir de amanhã" sumiu no painel antigo. Achado pela suíte longa, que passou a ter esse valor: o aviso dependia do laço por acaso.
- **P30:** a aba que esperava a outra ler a carteira relia o Kanban, porque a resposta ainda estava a caminho.
- **P31:** uma aba em segundo plano podia ganhar a vez de gravar no lugar da aba onde você clicou.
- Os três foram corrigidos antes de qualquer publicação e têm teste.

### P32. "Conferir de novo" depois do F5
- **Componente:** lote de perdidos do painel antigo. **O que acontecia:** pedia "Leia o funil atual" antes de conferir, embora a conferência não dependa da lista. **Solução:** lê a tela sozinho. **Validação:** `tests/perdidos.cjs`.

### P33. Espera à toa quando o próximo contato não entra
- **Componente:** fila de gravação. **O que acontecia:** se o CRM gravasse a nota sem o próximo contato, o Gerenciador esperava 11 segundos por algo que não viria. **Solução:** segue na hora para marcar a data. **Validação:** `tests/interface.cjs` (de 16 para 2 segundos).

### P34. Leitura que falhava só voltava com um clique
- **Componente:** leitura da carteira na interface nova (`src/interface/98`, `src/janela/90`).
- **O que acontecia:** se a lista de cards falhasse na abertura (erro 500, demora, queda de internet), a tela ficava em "Leitura parou" até você tocar em Atualizar ou trocar de aba. Além disso, a primeira falha fazia o Gerenciador pedir a lista antiga do CRM, bem mais pesada, justo com o CRM em dificuldade; a segunda falha seguida ligava a pausa de 60 segundos.
- **Impacto:** aba que você deixou carregando enquanto fazia outra coisa continuava vazia quando você voltava.
- **Solução:** nova tentativa sozinha em 30 segundos, 1 minuto, 2 minutos e depois de 5 em 5, com a hora na tela. A lista antiga só entra se o Kanban mudar de formato ou falhar três vezes seguidas.
- **Validação:** `tests/interface.cjs`, "Leitura que falha na abertura volta sozinha".

### P35. Os lotes da interface nova reliam card por card
- **Componente:** fila de gravação (`src/janela/91`, `src/interface/95`).
- **Como achei:** a medição das duas versões mostrou que o lote não tinha melhorado: 20 reagendamentos em 47,5 segundos na 0.11.1.1 e 49,2 na primeira forma da 0.12.0.0, com 15 leituras em bloco para 20 cards.
- **Causa raiz:** duas. O painel antigo confere o lote inteiro de uma vez; a interface nova conferia um por um. E cada conferência jogava fora a leitura em bloco feita para o lote, porque a mesma rotina servia para "o CRM respondeu, falta ver" e para "a resposta se perdeu".
- **Solução:** uma leitura em bloco antes, os envios em sequência e uma leitura em bloco no fim. Quem não aparecer confirmado nela é relido sozinho, como antes, e nada é dado como gravado sem prova. Os 6 segundos do Desfazer passaram a adiantar a leitura dos cards que a janela ainda não conhece.
- **Resultado simulado (100 cards, já com os 6 segundos do Desfazer):** na versão final, reagendar 20 de 47,5 para 24,1 segundos; etapa de 20 de 35,3 para 22,0; perder 10 de 21,8 para 14,5. Pedidos: 100, 60 e 30 para 43, 28 e 13. No fim do primeiro ciclo os dois primeiros estavam um pouco mais rápidos (23,4 e 19,5); a diferença é o preço da correção do P41.
- **Validação:** `tests/lote-janela.cjs` (13 cenários, contando os do segundo ciclo, entre eles fechar a página no meio da conferência e o CRM responder que salvou sem ter salvo).

### P36. Um cliente só esperava o lote
- **Componente:** fila de gravação. **O que acontecia:** a fila seguia a ordem de chegada. Um "Não respondeu" dado durante um lote de 45 só era gravado depois dos 45. **Solução:** ação de um cliente só passa na frente do que falta do lote. **Validação:** `tests/lote-janela.cjs`.

### P37. Histórico baixado de novo depois de mudar etapa ou tag
- **Componente:** leitura da carteira. **O que acontecia:** a mudança feita aqui mexe na hora da última alteração do card, e a atualização seguinte tratava o card como alterado por fora. **Solução:** a hora nova entra no que já foi lido, desde que o contato e o compromisso sejam os mesmos. **Validação:** `tests/interface.cjs`.

### P38. Card novo no meio da contagem
- **Componente:** leitura do Kanban. **O que acontecia:** a leitura confere se o total de cada etapa fecha. Se um card entrasse ou saísse entre uma página e outra, ela parava com "A carteira mudou durante a contagem". **Solução:** conta de novo uma vez antes de avisar. **Validação:** pelo código.

### P39. Aviso contando a menos
- **Componente:** aviso do fim do lote. **O que acontecia:** o aviso contava textos diferentes; dois clientes com o mesmo nome valiam um. **Solução:** conta as gravações. **Validação:** `tests/lote-janela.cjs`.

## Segunda auditoria: P40 a P70

Achados por dois revisores independentes e pela minha própria segunda leitura, sobre a versão que saiu do primeiro ciclo. "Onde nasceu" diz se o defeito já estava na 0.11.1.1, a versão publicada, ou se foi criado pela própria 0.12. Os nascidos na 0.12 nunca chegaram a ser publicados: são 6 dos 31 (P41, P47, P50, P51, P54 e P64). Os outros 25 já estavam na versão em uso.

### P40. Clique duplo gravava também no cliente seguinte
- **Componente:** listas Hoje e Cadência e botões das fichas (`src/janela/92`, `src/interface/95`).
- **Onde nasceu:** já estava na 0.11.1.1. Repeti na versão publicada: 4 de 8 cliques duplos gravaram em dois clientes (simulado).
- **O que acontecia:** depois do clique, o cliente saía da lista na hora e o seguinte ocupava o lugar, com o botão embaixo do seu mouse. O segundo clique caía nele. Com o Enter segurado, um dos testes gravou em 11 clientes.
- **Impacto:** um atendimento que não existiu entra no histórico de um cliente de verdade, com a próxima data trocada.
- **Causa raiz:** a tela mudava entre um clique e outro, e nada separava um clique duplo de dois cliques.
- **Solução:** o segundo clique do clique duplo e a tecla segurada são ignorados. Enquanto o botão do mouse está apertado, a lista não muda de lugar.
- **Validação:** 0 de 8 na versão final, nas mesmas condições. Cenários em `tests/interface.cjs`.

### P41. O lote gravava por cima de uma mudança recente
- **Componente:** conferência em bloco dos lotes (`src/janela/91`).
- **Onde nasceu:** na 1ª auditoria. Foi o preço da conferência em bloco (P35): a leitura valia 60 segundos.
- **O que acontecia:** você marcava 20 clientes para reagendar e, nos segundos seguintes, atendia um deles em outra aba ou pelo botão do CRM. O lote não percebia e trocava a data que você tinha acabado de marcar.
- **Solução:** a conferência vale 15 segundos. Qualquer gravação sua, em qualquer aba ou pelos botões do CRM, cancela a conferência daquele card, e ele é relido antes de gravar.
- **Custo:** o lote de 20 etapas ficou 2,5 segundos mais lento do que no fim da 1ª auditoria. Continua 38% mais rápido que a 0.11.1.1.
- **Limite que sobra:** uma mudança feita por **outra pessoa**, em outro computador, nos 15 segundos antes da gravação daquele card, não é percebida na hora. Na próxima ação, o Gerenciador avisa que o card tem dois compromissos.
- **Validação:** 5 cenários em `tests/lote-janela.cjs`, que reprovam a versão da 1ª auditoria.

### P42. Um card sem permissão prendia a fila inteira
- **Componente:** fila de gravação. **Onde nasceu:** já estava na 0.11.1.1 (simulado na versão publicada).
- **O que acontecia:** quando o CRM recusava um card por permissão (403), o Gerenciador entendia que o problema era da sua sessão: parava tudo e pedia para recarregar a página. Num lote com vários recusados, pedia uma recarga por card.
- **Solução:** ele lê o card de novo. Se a leitura funciona, a recusa é só daquele card: ele fica de lado com o motivo e os outros seguem. Três recusas seguidas no mesmo lote param o lote e mostram uma tela só.
- **Validação:** `tests/crm-doente.cjs`.

### P43. CRM fora do ar marcava o lote inteiro como não gravado
- **Componente:** fila de gravação. **Onde nasceu:** já estava na 0.11.1.1 (simulado na versão publicada).
- **O que acontecia:** com o CRM fora do ar por um minuto e meio, cada card do lote esgotava as tentativas e ia para Para conferir, inclusive os que já tinham entrado. Tentar de novo era um por um.
- **Causa raiz:** o programa não separava "este card tem problema" de "o CRM inteiro não responde".
- **Solução:** se nada responde, a fila inteira espera e tenta de novo em intervalos de 2 segundos a 1 minuto. O card só leva a culpa quando o CRM responde a outras coisas e não a ele. Para conferir ganhou botões para tentar ou descartar todos de uma vez.
- **Validação:** 3 minutos fora do ar no meio de um lote de 8: os 8 gravados uma vez cada (`tests/crm-doente.cjs`).

### P44. Reagendar passava por cima da data que outra pessoa mudou
- **Componente:** fila de gravação. **Onde nasceu:** já estava na 0.11.1.1 (simulado na versão publicada). O lote pôs 04/01 por cima do 13/01 que outra pessoa tinha marcado.
- **O que acontecia:** a conferência olhava só o número do compromisso. Se alguém tivesse levado o mesmo compromisso para outra data, o número era igual e a data nova era trocada.
- **Solução:** confere também a data que você viu na tela.
- **Validação:** `tests/lote-janela.cjs`.

### P45. Recusa clara tratada como resposta perdida
- **Componente:** adiar, etapa, tag, responsável e perda. **Onde nasceu:** já estava na 0.11.1.1 (simulado na versão publicada).
- **O que acontecia:** quando o CRM dizia "campo inválido" ou "card mudou", o Gerenciador ficava 90 segundos relendo o card à espera de uma gravação que não viria.
- **Solução:** os códigos 400, 404, 405, 409 e 422 são recusa, e o motivo aparece na hora.
- **Validação:** `tests/unit.cjs` e `tests/crm-doente.cjs`.

### P46. Assumir que parava no meio não terminava
- **Componente:** Tag e responsável. **Onde nasceu:** já estava na 0.11.1.1 (simulado na versão publicada). Ao tentar de novo: "O card mudou de responsável no CRM. Descarte e refaça."
- **O que acontecia:** se o responsável mudasse e a tag falhasse, Tentar de novo recusava, porque o responsável já não era o de antes.
- **Solução:** o que já foi feito conta como feito, e só o que falta é gravado.
- **Validação:** 2 cenários em `tests/crm-doente.cjs`.

### P47. Sessão encerrada parecia falta de internet
- **Componente:** leitura e gravação. **Onde nasceu:** na 1ª auditoria. Na 0.11.1.1 a gravação ia para Para conferir com "Falha de rede ou sessão expirada", sem dizer qual das duas (simulado). Ao fazer a fila esperar a internet voltar (P09), criei uma espera sem fim para este caso.
- **O que acontecia:** se o CRM respondesse com um desvio para a tela de entrada, o navegador só informava "falha de rede". A fila esperava para sempre uma internet que não tinha caído.
- **Solução:** depois de uma falha dessas, um pedido curto descobre se há desvio e pede para recarregar.
- **Situação do CRM:** o desvio é o comportamento comum desse tipo de sistema, mas **não foi visto no CRM real**. Os códigos 401 e 419, vistos, já eram reconhecidos.
- **Validação:** `tests/crm-doente.cjs`.

### P48. Consulta automática recusada parava as gravações
- **Componente:** proteção de tráfego. **Onde nasceu:** já estava na 0.11.1.1 (simulado na versão publicada).
- **O que acontecia:** três recusas por permissão em um minuto pausam tudo. As consultas que o próprio CRM repete entravam nessa conta.
- **Solução:** só contam os pedidos do Gerenciador.
- **Validação:** `tests/crm-doente.cjs`.

### P49. "Não gravou" com o atendimento já no CRM
- **Componente:** fila de gravação. **Onde nasceu:** já estava na 0.11.1.1 (simulado na versão publicada).
- **O que acontecia:** o atendimento e o novo contato entravam, e o CRM recusava concluir o compromisso anterior. A tela dizia que nada tinha sido gravado. Quem tentasse de novo pela mão duplicava.
- **Solução:** a tela diz o que entrou e o que falta.
- **Validação:** `tests/crm-doente.cjs`.

### P50. Uma recusa isolada desligava o envio direto
- **Componente:** envio direto. **Onde nasceu:** na 1ª auditoria.
- **O que acontecia:** uma única recusa, por um motivo daquele card, fazia todas as gravações seguintes voltarem ao caminho lento até a versão seguinte.
- **Solução:** precisa acontecer em 3 cards diferentes. Uma gravação direta aceita zera a conta.
- **Validação:** `tests/crm-doente.cjs`.

### P51. Lote sobre compromisso de outra pessoa
- **Componente:** conferência em bloco. **Onde nasceu:** na 1ª auditoria. **O que acontecia:** o lote não percebia que outra pessoa tinha marcado mais um compromisso no card. **Solução:** o card fica de fora, com o motivo. **Validação:** `tests/lote-janela.cjs`.

### P52. Fechar a página com gravação esperando
- **Componente:** fila de gravação. **Onde nasceu:** já estava na 0.11.1.1, sempre que a fila esperava por algo (pelo código). **O que acontecia:** nada avisava, e o que faltava só era gravado quando você abrisse o Kanban de novo. **Solução:** o navegador pergunta antes de fechar, só se houver algo esperando. **Validação:** `tests/crm-doente.cjs`.

### P53. Relógio do computador acertado para trás
- **Componente:** fila de gravação e sessão. **Onde nasceu:** já estava na 0.11.1.1 (simulado na versão publicada). **O que acontecia:** se o relógio voltasse uma hora com uma resposta perdida, o pedido ficava parado essa hora; e a página nova podia nascer com "sessão expirada". **Solução:** marcas do futuro são descartadas. **Validação:** `tests/crm-doente.cjs`.

### P54. A aba do clique não avisava quando a outra gravava
- **Componente:** várias abas. **Onde nasceu:** na 1ª auditoria. **Solução:** o aviso aparece na aba em que você clicou. **Validação:** `tests/crm-doente.cjs`.

### P55. Leitura que falhava se repetia sem parar
- **Componente:** leitura da carteira (`src/interface/98`). **Onde nasceu:** já estava na 0.11.1.1 (simulado na versão publicada).
- **O que acontecia:** a releitura dos 15 minutos, quando falhava, recomeçava a cada 0,4 segundo. A proteção de tráfego segurava os pedidos, mas a lista era redesenhada duas vezes por segundo, e o botão sumia entre apertar e soltar o mouse. "Parar" não parava: a leitura recomeçava em seguida, do zero.
- **Impacto:** 13 e 14 de 40 cliques se perderam na versão publicada, em duas rodadas (simulado). Você clicava e nada acontecia, justo quando o CRM estava com problema.
- **Solução:** hora marcada para tentar de novo, escrita na tela. Parar vale por 15 minutos.
- **Validação:** 0 de 40 cliques perdidos e 2 redesenhos em 10 segundos, contra 22 (simulado, duas rodadas de cada). `tests/leitura.cjs`.

### P56. A janela não sabia do que você fazia pelos botões do CRM
- **Componente:** janela e card aberto. **Onde nasceu:** já estava na 0.11.1.1 (simulado na versão publicada).
- **O que acontecia:** você registrava um atendimento pelo formulário do próprio CRM, e a janela continuava mostrando aquele cliente como pendente por até 15 minutos.
- **Solução:** quando um botão do CRM grava num card, a janela relê só aquele card e avisa as outras abas.
- **Validação:** `tests/interface.cjs`.

### P57. Escolha da tentativa trocada sozinha
- **Componente:** ficha Pôr na cadência, em Renovações. **Onde nasceu:** já estava na 0.11.1.1 (simulado na versão publicada). **O que acontecia:** você escolhia "3ª tentativa", o histórico do card chegava um segundo depois e a escolha voltava para a sugerida. **Solução:** a sua escolha vale. **Validação:** `tests/leitura.cjs`.

### P58. Lista de reserva deixava Clientes vazia
- **Componente:** leitura da carteira. **Onde nasceu:** já estava na 0.11.1.1 (simulado na versão publicada). **O que acontecia:** quando o Kanban falhava e a lista antiga do CRM entrava no lugar, ela não dizia o responsável de cada card. Clientes aparecia vazia e um card sem dono podia entrar como seu. **Solução:** só entra card com responsável escrito, e a aba Clientes funciona. **Validação:** `tests/leitura.cjs`.

### P59. Card parado há uma semana sumia da memória
- **Componente:** histórico guardado. **Onde nasceu:** já estava na 0.11.1.1 (pelo código). **O que acontecia:** a validade de 7 dias contava da última leitura do histórico, e não do último uso. Cards sem mudança eram relidos à toa (9 de 10, simulado). **Solução:** card conferido como igual renova a validade. **Validação:** `tests/leitura.cjs`.

### P60. Pagamentos falhavam em silêncio
- **Componente:** monitor de pagamentos. **Onde nasceu:** já estava na 0.11.1.1 (pelo código). **O que acontecia:** se a conferência falhasse, a tela continuava com a lista velha, sem hora e sem aviso. **Solução:** as duas telas dizem a hora, o motivo da falha e quando foi a última conferência boa. **Validação:** `tests/leitura.cjs`.

### P61. Venda nova do mesmo cliente não era achada
- **Componente:** monitor de pagamentos. **Onde nasceu:** já estava na 0.11.1.1 (pelo código). **O que acontecia:** depois de achar um card do cliente, o monitor não procurava outro. Se a venda nova estivesse num card criado depois, ela não aparecia. **Solução:** sem card aberto conhecido, procura de novo uma vez por hora, ou na hora se você tocar em Conferir agora. **Validação:** `tests/leitura.cjs`.

### P62. Card continuava bloqueado depois de resolvido
- **Componente:** leitura da carteira. **Onde nasceu:** já estava na 0.11.1.1 (simulado na versão publicada). **O que acontecia:** card com dois compromissos fica bloqueado, o que está certo. Mas, resolvido o segundo, ele continuava bloqueado se a rotina da madrugada do CRM tivesse mexido no card. **Solução:** esses cards são sempre relidos. **Validação:** `tests/leitura.cjs`.

### P63. Aviso automático do CRM tirava o card da cadência
- **Componente:** regras da cadência. **Onde nasceu:** já estava na 0.11.1.1 (pelo código). **O que acontecia:** num navegador sem a cadência guardada, a nota automática "Tarefa alterada" era lida como atendimento seu. **Solução:** aviso do sistema não conta. **Validação:** `tests/unit.cjs`.

### P64. Mensagem errada enquanto outra aba lia
- **Componente:** leitura da carteira. **Onde nasceu:** na 1ª auditoria, quando uma aba só passou a ler por todas. **O que acontecia:** a aba dizia "Toque em Atualizar", o que não adiantava. **Solução:** diz que outra aba está lendo, e recebe a lista dela. **Validação:** `tests/leitura.cjs`.

### P65. Busca ignorava os filtros sem dizer
- **Componente:** aba Clientes. **Onde nasceu:** já estava na 0.11.1.1 (simulado na versão publicada). **Solução:** a busca diz que procura no funil inteiro e devolve os filtros quando você a apaga. **Validação:** `tests/leitura.cjs`.

### P66. Pagamento que saía da lista sem rastro
- **Componente:** monitor de pagamentos. **Onde nasceu:** já estava na 0.11.1.1 (pelo código). **Solução:** a tela diz quem saiu sozinho e por quê, e o Visto ganhou Desfazer. **Validação:** `tests/leitura.cjs`.

### P67. Dado guardado estragado impedia gravar
- **Componente:** histórico guardado. **Onde nasceu:** já estava na 0.11.1.1 (simulado na versão publicada). **O que acontecia:** se o texto guardado no navegador se corrompesse, nenhuma gravação saía até o F5. **Solução:** o texto estragado é descartado e o histórico volta do CRM. **Validação:** `tests/leitura.cjs`.

### P68. Sexta-feira Santa contava como dia útil
- **Componente:** datas da cadência e dos lotes. **Onde nasceu:** já estava na 0.11.1.1: a lista só tinha feriados de data fixa. **Impacto:** em 26/03/2027, retornos cairiam num feriado. **Solução:** a data é calculada para qualquer ano. Carnaval e Corpus Christi são ponto facultativo e continuam como dia útil: é uma decisão sua. **Validação:** 12 anos conferidos em `tests/unit.cjs`.

### P69. Cadência antiga podia voltar e histórico de outra venda bloqueava a leitura
- **Componente:** regras da cadência e histórico. **Onde nasceu:** já estava na 0.11.1.1 (pelo código). **O que acontecia:** num navegador novo, uma nota de tentativa com mais de 90 dias punha o card de volta na cadência; e um item de outra oportunidade no histórico impedia ler o card. **Solução:** nota velha não vale; o item de fora é ignorado. **Validação:** `tests/unit.cjs`.

### P70. Gravações demais no navegador durante a leitura
- **Componente:** cadência e histórico guardados. **Onde nasceu:** já estava na 0.11.1.1 (cadência). **O que acontecia:** a primeira leitura de 600 cards seus escrevia 620 vezes a cadência (18 MB) e 135 vezes o histórico (14 MB). **Solução:** as mudanças da mesma leitura vão juntas: 134 vezes (4 MB) e 7 vezes (0,8 MB). **Validação:** `tests/leitura.cjs` e a medição de processador em [DESEMPENHO.md](DESEMPENHO.md).

## Pontos levantados que não mudei

| Ponto | Por quê |
|---|---|
| Fazer outra ação durante os 6 segundos encerra o Desfazer do lote | É a regra atual. Mudar é decisão sua. |
| A permissão de mudar etapa é conferida no primeiro card e vale para o lote | O CRM recusa um a um os que não puderem, e agora isso não prende mais a fila (P42). |
| Carnaval e Corpus Christi como dia útil | São ponto facultativo. Depende de você. |

## O que os revisores tentaram quebrar e não conseguiram

- Cerca de 7.500 gravações simuladas em 32 rodadas, com três abas, F5, aba fechada, internet caindo, resposta perdida e o CRM devolvendo 500, 502, 503, 409, 429, 401 e 419. Sem ninguém mexendo no mesmo card por fora, nenhuma foi perdida, repetida ou dada como gravada sem estar.
- Com a tela atrasada, nada foi gravado em card que tinha mudado no CRM.
- 42 gravações de cadência em duas abas ao mesmo tempo, sem perda.
- Dias úteis e virada de ano certos.
