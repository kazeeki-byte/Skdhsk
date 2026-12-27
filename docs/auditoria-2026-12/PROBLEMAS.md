# Registro de problemas e correções

Auditoria de dezembro de 2026. Versão de origem: 0.11.1.1. Versão com as correções: 0.12.0.0, publicada em 27/12/2026. "Versão publicada" e "na publicada", nesta página, querem dizer a 0.11.1.1, que estava em uso durante a auditoria.

Como ler as evidências: **medido no CRM** = visto no CRM real, só com leitura. **Ensaio no CRM real** = a 0.12 rodando no CRM real com o envio de gravações desligado. **Simulado** = reproduzido contra o CRM fictício dos testes, com os tempos medidos no CRM real. **Pelo código** = confirmado lendo o código, sem reprodução. Nenhuma correção foi ainda usada com gravação no CRM real: isso depende da sua autorização. "Corrigido", aqui, quer dizer corrigido no código e conferido como a linha Validação diz.

## Resumo

74 problemas: 2 críticos, 16 altos, 37 médios e 19 baixos. 64 já existiam (um deles, o P28, nos testes) e 10 nasceram nas minhas próprias mudanças, corrigidos antes de qualquer publicação. Do P01 ao P39 são da primeira auditoria; do P40 ao P70, da segunda; do P71 ao P74, do ensaio no CRM real e da repetição dos testes, no fim.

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
| P32 | "Conferir de novo" dos perdidos podia não funcionar depois do F5 | baixa | corrigido |
| P33 | Atendimento gravado sem o próximo contato ia para Para conferir | média | corrigido |
| P34 | Leitura que falhava só voltava com um clique | alta | corrigido |
| P35 | Os lotes da interface nova reliam card por card | alta | corrigido |
| P36 | Um cliente só esperava o lote inteiro terminar | média | corrigido |
| P37 | (da própria 0.12) mudar etapa ou responsável fazia o histórico do card ser baixado de novo | baixa | corrigido |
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
| P71 | A lista do dia só aparecia depois dos dois funis lidos | alta | corrigido |
| P72 | A conferência de pagamentos disputava a vez com a leitura dos clientes | média | corrigido |
| P73 | Trocar de funil logo ao abrir era desfeito | baixa | corrigido |
| P74 | Assistente Comercial aberto à mão às vezes fechava na hora | baixa | corrigido |

## Primeira auditoria: P01 a P39

Os que nasceram na própria 0.12 dizem isso no Impacto (P29, P30, P31 e P37). Os outros já estavam na 0.11.1.1.

### P01. Modo lento quase permanente
- **Componente:** proteção de tráfego (`src/core/11-som-trafego-silencio.js`).
- **O que acontecia:** um pedido do Gerenciador que passasse de 2 segundos ligava o modo lento por 1 minuto, com 1 segundo de intervalo entre um pedido e outro.
- **Impacto:** reagendar 45 cards levava de 238 a 295 segundos em vez de 95 (simulado).
- **Causa raiz:** o limite de 2 segundos foi escolhido sem medir o CRM. Ele atende um pedido por vez, e a consulta que repete sozinho a cada 30 segundos leva de 2,3 a 3,9. Quem esperava atrás dela passava do limite sem haver problema nenhum.
- **Evidência:** tempos medidos no CRM. Na versão publicada, uma leitura de 0,4 segundo que esperou atrás de uma consulta de 3 levou 3,3 e ligou o modo lento. Com a consulta a cada 30 segundos, ele não desligou mais (simulado).
- **Solução:** o limite passou a 15 segundos, e as consultas automáticas do CRM não mudam mais o ritmo.
- **Validação:** `tests/trafego.cjs`.
- **Situação:** corrigido.

### P02. Tela parada ao ler carteira grande
- **Componente:** cadência guardada no navegador (`src/core/12-armazenamento-e-travas.js`, `src/comercial/80-cadencia.js`).
- **O que acontecia:** cada card mostrado relia e conferia a cadência de todos os outros.
- **Impacto:** na primeira leitura, 1,0 segundo de trabalho da página com 100 cards, 5,4 com 300 e 18,5 com 600, em 186 travadas curtas, a maior de 0,16 segundo. Numa máquina mais lenta chegou a 43 segundos. O CRM trava junto, porque a tela é a mesma.
- **Causa raiz:** a cada consulta o programa lia o texto guardado no navegador e conferia tudo de novo. O custo crescia com o quadrado do número de cards.
- **Evidência:** medição de processador na versão publicada, com 100, 300 e 600 cards (simulado).
- **Solução:** o resultado conferido fica na memória enquanto o texto guardado e o dia não mudarem. Na versão final são 0,4, 1,3 e 3,7 segundos, com 2 travadas em 600 cards. Parte do ganho veio do P70.
- **Validação:** medição antes e depois, em [DESEMPENHO.md](DESEMPENHO.md).
- **Situação:** corrigido.

### P03. Dez pedidos para gravar um atendimento
- **Componente:** gravação por trás (`src/janela/91-gravacao.js`).
- **O que acontecia:** para registrar um atendimento, o Gerenciador abria uma cópia escondida da página do CRM, preenchia o formulário e clicava em Registrar.
- **Impacto:** 6,9 segundos e 10 pedidos por atendimento, 6 deles só para montar a cópia (simulado com os tempos do CRM). Como o CRM atende um pedido por vez, a sua tela esperava junto.
- **Causa raiz:** a cópia escondida foi adotada quando não se conhecia o pedido que o botão Registrar envia.
- **Evidência:** contagem dos pedidos na versão publicada (simulado). Os campos do pedido foram lidos no código das telas do CRM.
- **Solução:** o pedido vai direto, com os mesmos campos, na mesma ordem e com a mesma chave contra repetição do botão do CRM. São 3 pedidos: ler o card, registrar e concluir o compromisso anterior. A cópia escondida ficou de reserva: se o CRM recusar o envio direto em 3 cards, a versão segue só por ela.
- **Validação:** `tests/interface.cjs` e `tests/janela.cjs`. **Falta** uma gravação real autorizada.
- **Situação:** corrigido em simulação. Falta uma gravação real autorizada.

### P04. Leitura pesada do card
- **Componente:** leitura do card (`src/core/14-pedidos-ao-crm.js`).
- **O que acontecia:** ler um card trazia o HTML da tela do CRM junto com os dados, e o histórico era pedido à parte.
- **Impacto:** de 70 a 117 KB por card e um pedido a mais, em toda gravação e conferência.
- **Causa raiz:** só se conhecia a rota que o CRM usa para montar a tela (`load`).
- **Evidência:** medido no CRM: a rota `bootstrap` traz os mesmos dados em 10 a 29 KB, iguais em 6 de 6 cards. O tempo do pedido em si é parecido: 0,42 segundo nas duas.
- **Solução:** a leitura usa a rota leve, que já traz o histórico. Se ela deixar de existir, o Gerenciador volta sozinho para a antiga.
- **Validação:** `tests/trafego.cjs`.
- **Situação:** corrigido.

### P05. Carteira relida inteira a cada abertura
- **Componente:** leitura da carteira (`src/janela/90-leitura.js`).
- **O que acontecia:** cada abertura, F5 ou aba nova pedia a lista de cards e depois a situação de todos eles, a rota mais lenta do CRM.
- **Impacto:** 7 pedidos e 7,4 segundos a cada F5, mesmo sem nada mudado, e o mesmo em cada aba nova (simulado).
- **Causa raiz:** não se sabia que a lista do Kanban já traz a data da última mudança de cada card.
- **Evidência:** em 157 de 157 cards, a data da lista era igual à da rota lenta, que leva de 2,3 a 3,9 segundos por 100 cards (medido no CRM).
- **Solução:** a lista do Kanban basta. Só é relido o histórico de quem mudou desde a última vez, e uma aba nova recebe a carteira pronta da outra.
- **Validação:** `tests/janela.cjs`, `tests/abas.cjs`.
- **Situação:** corrigido.

### P06. Três leituras sem limite de tempo
- **Componente:** lista de perdidos (Motivos de perda), lista de oportunidades (Desempenho e lista de reserva da carteira) e busca de card do monitor de pagamentos.
- **O que acontecia:** as três páginas eram pedidas sem limite. Uma resposta que nunca chegasse segurava a vez de falar com o CRM.
- **Impacto:** nenhuma aba lia nem gravava mais nada, até fechar a aba que esperava.
- **Causa raiz:** cada uma fazia o próprio pedido, fora da rotina comum, que já tinha limite.
- **Evidência:** na versão publicada, com uma dessas listas sem resposta, uma gravação pedida em outra aba não tinha saído meia hora depois (simulado).
- **Solução:** todo pedido ao CRM sai de um arquivo só (`src/core/14-pedidos-ao-crm.js`), com limite de até 25 segundos para leitura e 60 para gravação.
- **Validação:** `tests/trafego.cjs`.
- **Situação:** corrigido.

### P07. Erro das consultas do CRM parava a fila
- **Componente:** proteção de tráfego e fila de gravação.
- **O que acontecia:** as consultas que o próprio CRM repete em cada aba (cards novos, situação, avisos) contavam como falha do Kanban. Duas falhas em um minuto paravam a fila.
- **Impacto:** nada era gravado enquanto o erro durasse, mesmo com o resto do CRM funcionando.
- **Causa raiz:** essas consultas e os botões do CRM dividiam a mesma categoria, e a fila espera quando ela entra em pausa.
- **Evidência:** na versão publicada, um erro 500 a cada 30 segundos manteve a categoria em pausa (simulado).
- **Solução:** essas consultas ganharam uma categoria própria, que não para nada.
- **Validação:** `tests/trafego.cjs`.
- **Situação:** corrigido.

### P08. Aba esquecida derrubava as novas
- **Componente:** proteção de tráfego.
- **O que acontecia:** uma aba aberta desde o dia anterior, já sem sessão, marcava "sessão vencida" para todas a cada 30 segundos.
- **Impacto:** a aba recém-aberta pedia para recarregar e não gravava, sem haver problema com ela.
- **Causa raiz:** a marca guardava só a hora do erro. Toda aba aberta antes dessa hora se achava vencida, inclusive as novas.
- **Evidência:** na versão publicada, a aba velha recebeu a recusa e a nova passou a responder "Sessão do CRM expirou" (simulado).
- **Solução:** a marca vale para a página que recebeu o erro e para as mais antigas que ela.
- **Validação:** `tests/trafego.cjs`.
- **Situação:** corrigido.

### P09. Internet caindo no meio do lote
- **Componente:** fila de gravação.
- **O que acontecia:** cada tentativa sem internet contava como falha do card. Na terceira, ele ia para "Para conferir", sem que nada tivesse saído do computador.
- **Impacto:** conferir um por um cards que nunca tinham sido enviados.
- **Causa raiz:** falta de conexão e problema no card eram tratados do mesmo jeito.
- **Evidência:** na versão publicada, com a internet caindo no meio de 8 cards, 6 foram para "Para conferir" (simulado).
- **Solução:** sem internet nada é enviado. A fila mostra "sem internet, esperando voltar" e continua sozinha, e a queda não conta como tentativa. Pedido enviado sem resposta é conferido no CRM e só vai de novo uma vez, depois de 90 segundos, com a mesma chave.
- **Validação:** `tests/abas.cjs`: queda no meio de 8 cards, os 8 gravados uma vez cada.
- **Situação:** corrigido.

### P10. "Não gravou" quando o CRM pediu para esperar
- **Componente:** fila de gravação.
- **O que acontecia:** se o CRM respondesse "espere" (429) com o atendimento já registrado, a fila não esperava. Conforme o pedido que levava a resposta, o card aparecia como "não gravou" ou a fila inteira parava pedindo para recarregar a página.
- **Impacto:** o atendimento já estava no CRM. Quem refizesse pela mão duplicava, e os outros cards ficavam parados até a recarga.
- **Causa raiz:** "espere um pouco" era tratado como recusa: na resposta da gravação, igual a sessão vencida; na leitura seguinte, como um erro comum do card.
- **Evidência:** na versão publicada, os dois casos (simulado): "não gravou. Proteção ativa · CRM · HTTP 429", com o atendimento e a conclusão já no CRM, e "Recarregar e continuar", com a fila parada por mais de 9 minutos.
- **Solução:** o pedido volta para a fila, espera o prazo da proteção de tráfego e, ao retomar, confere o card antes de continuar.
- **Validação:** 2 cenários em `tests/crm-doente.cjs`, que reprovam a versão publicada.
- **Situação:** corrigido.

### P11. Faixa do card redesenhada 8 vezes por segundo
- **Componente:** card aberto (`src/crm/22-paineis-e-reagendar-nativo.js`, `src/atendimento/71-resultado-e-fila.js`).
- **O que acontecia:** cada redesenho da faixa mudava a página, e a mudança pedia outro redesenho.
- **Impacto:** com um card aberto e nada acontecendo, de 1,9% (100 cards) a 4,8% (600 cards) de um núcleo do processador, por aba, o tempo todo.
- **Causa raiz:** o programa retirava de um botão uma marca que já não estava lá. Para o navegador isso é uma mudança, e o Gerenciador reagia a ela.
- **Evidência:** medição de processador na versão publicada, com o card aberto e parado (simulado).
- **Solução:** a faixa só se redesenha quando algo do card muda. Uso parado na versão final: de 0,3% a 0,6%.
- **Validação:** medição, em [DESEMPENHO.md](DESEMPENHO.md), e os cenários da faixa em `tests/atendimento.cjs`.
- **Situação:** corrigido.

### P12. Pagamento novo sem aparecer em Hoje
- **Componente:** interface nova (`src/interface/98-janela-e-card.js`).
- **O que acontecia:** um pagamento achado pela conferência automática só aparecia em Hoje quando outra coisa redesenhasse a tela.
- **Impacto:** o aviso chegava atrasado, sem hora certa.
- **Causa raiz:** a janela só acompanhava a conferência com a aba Resultados à vista.
- **Evidência:** o cenário novo reprova a versão publicada: o pagamento foi achado e Hoje não mudou (simulado).
- **Solução:** a janela acompanha a conferência também em Hoje.
- **Validação:** `tests/leitura.cjs`.
- **Situação:** corrigido.

### P13. Uma linha estranha derrubava o monitor
- **Componente:** monitor de pagamentos (`src/financeiro/62-monitor-pagamentos.js`).
- **O que acontecia:** uma única linha fora do padrão nas listas de pagamentos ou de faturas impedia ver todas as outras.
- **Impacto:** nenhum pagamento à vista, e as duas listas baixadas de novo a cada 5 minutos.
- **Causa raiz:** as linhas eram lidas em conjunto: a primeira que o programa não entendesse interrompia tudo.
- **Evidência:** na versão publicada, com uma linha estranha, a tela mostrou só "Não conferido. Data financeira inválida. Confira no CRM." (simulado).
- **Solução:** a linha fica de fora, com aviso na tela, e o resto aparece.
- **Validação:** `tests/monitor.cjs`.
- **Situação:** corrigido.

### P14. Fatura paga em parte pelo valor cheio
- **Componente:** monitor de pagamentos.
- **O que acontecia:** a fatura paga em parte entrava na lista de cobrança pelo valor total.
- **Impacto:** a cobrança aparecia maior do que o cliente devia.
- **Causa raiz:** a conta usava o valor da fatura e não descontava os pagamentos já recebidos.
- **Evidência:** na regra da versão publicada, uma fatura de R$ 300 com R$ 150,50 pagos aparece como R$ 300. Na nova, R$ 149,50.
- **Solução:** entra só o que falta.
- **Validação:** `tests/monitor.cjs` e `tests/unit.cjs`.
- **Situação:** corrigido.

### P15. Listas de pagamentos baixadas por todas as abas
- **Componente:** monitor de pagamentos.
- **O que acontecia:** cada aba visível baixava as duas listas a cada 15 minutos e conferia os mesmos clientes.
- **Impacto:** 17 pedidos por aba na primeira rodada com 5 clientes novos.
- **Causa raiz:** as abas não combinavam nada entre si.
- **Evidência:** com duas abas, a versão publicada baixou as listas 4 vezes, e a nova, 2 (simulado).
- **Solução:** uma aba confere e passa o resultado para as outras.
- **Validação:** cenário de duas abas em `tests/monitor.cjs`.
- **Situação:** corrigido.

### P16. Diagnóstico sem o que interessa
- **Componente:** registro de falhas (`src/core/10-configuracao-e-falhas.js`).
- **O que acontecia:** erros 403, 500 e 503 apareciam iguais; erros diferentes sem classificação eram somados num só; e a última aba a salvar apagava o registro das outras.
- **Impacto:** com o diagnóstico na mão, não dava para saber se o CRM tinha recusado ou caído.
- **Causa raiz:** para não guardar número de cliente, todo número virava 0, inclusive o código do erro. E cada aba gravava a lista inteira por cima.
- **Evidência:** na regra da versão publicada, "Código 403" e "Código 500" viram "Código 0".
- **Solução:** o código do erro fica, os outros números continuam apagados, e as abas somam os registros.
- **Validação:** `tests/unit.cjs`.
- **Situação:** corrigido.

### P17. Card preso por 90 segundos
- **Componente:** fila de gravação.
- **O que acontecia:** se o CRM recusasse os campos (resposta 422), o card ficava 90 segundos relendo o CRM à espera de uma gravação que não viria. O mesmo quando o clique em Registrar não gerava pedido nenhum.
- **Impacto:** os outros cards da fila esperavam junto.
- **Causa raiz:** um código de erro na resposta era lido como "a resposta se perdeu", e o programa não via quando nenhum pedido tinha saído.
- **Evidência:** na versão publicada, 93 segundos até o card sair da frente, com "O CRM não mostra esta gravação". Na nova, 1,7 segundo, com "O CRM não aceitou a gravação: Campo inválido" (simulado).
- **Solução:** recusa clara termina na hora, com o motivo que o CRM deu. Se em 5 segundos nada saiu, o card fica de lado.
- **Validação:** `tests/interface.cjs`.
- **Situação:** corrigido.

### P18. Botões do card remontavam a carteira
- **Componente:** interface nova (`src/interface/98-janela-e-card.js`).
- **O que acontecia:** com um card aberto, os botões montavam o retrato do funil inteiro 2,5 vezes por segundo.
- **Impacto:** trabalho constante da página, somado ao P11: em 15 segundos parados com 600 cards, 718 milésimos de segundo.
- **Causa raiz:** para achar um card só, o programa montava a lista de todos.
- **Evidência:** pelo código e pela medição de processador da versão publicada (simulado).
- **Solução:** lê só o card aberto. Os mesmos 15 segundos passaram a 89 milésimos.
- **Validação:** medição, em [DESEMPENHO.md](DESEMPENHO.md).
- **Situação:** corrigido.

### P19. Uma aba apagava o que a outra tinha lido
- **Componente:** leitura da carteira.
- **O que acontecia:** o histórico lido por uma aba sumia quando a outra salvava o dela.
- **Impacto:** históricos pedidos de novo ao CRM sem necessidade.
- **Causa raiz:** cada aba tinha uma cópia inteira, e a última a salvar vencia.
- **Evidência:** pelo código da versão publicada.
- **Solução:** cada aba grava só os cards em que mexeu.
- **Validação:** `tests/abas.cjs`.
- **Situação:** corrigido.

### P20. Etapa nova ou renomeada dava erro falso
- **Componente:** mudança de etapa, tag e responsável (`src/crm/24-saneamento-direto.js`).
- **O que acontecia:** se alguém criasse ou renomeasse uma etapa do Comercial, o Gerenciador não a reconhecia.
- **Impacto:** nos cards dessa etapa não dava para mudar etapa, tag nem responsável. Ao mover um card para ela, o CRM gravava e a janela dizia que não.
- **Causa raiz:** o nome da etapa era comparado com uma lista escrita no programa.
- **Evidência:** na versão publicada, mover para uma etapa nova: o pedido foi aceito pelo CRM e o card ficou em Para conferir com "Etapa não confirmada entre os dados e a lista" (simulado).
- **Solução:** nomes e números das etapas vêm do CRM.
- **Validação:** `tests/interface.cjs`: etapa renomeada e etapa nova.
- **Situação:** corrigido.

### P21. Perda de outra pessoa nos seus números
- **Componente:** lote de perdidos (`src/comercial/84-perdidos-lote.js`).
- **O que acontecia:** se a perda de um card de outro responsável ficasse sem confirmação e fosse conferida depois de um F5, ela entrava como se o card fosse seu.
- **Impacto:** Motivos de perda e Desempenho contavam uma perda que não era sua.
- **Causa raiz:** ao salvar o registro, o campo que dizia de quem era o card ficava fora da lista de campos permitidos.
- **Evidência:** o cenário novo de `perdidos` reprova a versão publicada: a perda de outro responsável entrou nos números de quem usa (simulado).
- **Solução:** o registro guarda de quem é o card.
- **Validação:** `tests/perdidos.cjs`.
- **Situação:** corrigido.

### P22. Pedidos perdidos entre duas abas
- **Componente:** fila de gravação.
- **O que acontecia:** duas abas escrevendo na fila quase juntas podiam apagar o pedido uma da outra.
- **Impacto:** um atendimento sumia da fila sem aviso.
- **Causa raiz:** todos os pedidos ficavam numa lista só. Cada aba lia a lista, mexia e gravava de volta inteira.
- **Evidência:** duas abas escrevendo ao mesmo tempo perderam 10 de 200 pedidos com 20 milésimos de segundo entre escritas e 30 de 200 com 4 (simulado). No uso manual o intervalo é bem maior: o risco era real em lotes simultâneos. Com dois lotes de 12, a versão publicada também não perdeu nenhum.
- **Solução:** cada pedido tem o próprio registro.
- **Validação:** `tests/abas.cjs`: dois lotes de 12 ao mesmo tempo, 24 gravados e nenhum repetido.
- **Situação:** corrigido.

### P23. Fila parada quando a aba fechava
- **Componente:** fila de gravação.
- **O que acontecia:** com duas abas abertas, se a que gravava fosse fechada no meio do lote, a outra não continuava.
- **Impacto:** o resto do lote ficava parado até você gravar outra coisa ou abrir o Kanban de novo.
- **Causa raiz:** a aba que encontrasse outra gravando desistia, em vez de esperar a vez.
- **Evidência:** na versão publicada, a aba foi fechada com 5 de 20 gravados, e 90 segundos depois a outra continuava em "16 gravações na fila" (simulado).
- **Solução:** as outras abas esperam a vez e continuam.
- **Validação:** `tests/abas.cjs`: aba fechada no meio de 20 cards.
- **Situação:** corrigido.

### P24. Lote de perdidos com leituras repetidas
- **Componente:** interface nova, Perdido (`src/interface/95-gravar.js`).
- **O que acontecia:** cada card era lido antes e relido depois, mesmo quando a resposta do CRM já o trazia perdido.
- **Impacto:** 30 pedidos para perder 10 cards.
- **Causa raiz:** a resposta do CRM não era usada como prova, e o lote lia card por card.
- **Evidência:** contagem dos pedidos na versão publicada (simulado).
- **Solução:** uma leitura em bloco vale para o lote, e a resposta do CRM serve de prova quando vem completa. São 13 pedidos.
- **Validação:** `tests/interface.cjs`, `tests/perdidos.cjs` e `tests/lote-janela.cjs`.
- **Situação:** corrigido.

### P25. Data trocada num registro interno e peso à toa
- **Componente:** histórico comercial (`src/core/13-eventos-comerciais.js`) e arquivo do programa.
- **O que acontecia:** um controle interno do histórico anotava o dia pelo horário de Londres, e o histórico de versões ia dentro do programa.
- **Impacto:** depois das 21h, o controle marcava o dia seguinte. E 27,5 KB a mais eram carregados em cada página.
- **Causa raiz:** a data era tirada do horário universal. O histórico de versões era guardado como comentário no código.
- **Evidência:** pelo código da versão publicada.
- **Solução:** data local. O histórico foi para [HISTORICO-VERSOES.md](../HISTORICO-VERSOES.md).
- **Validação:** pelo código e pelo tamanho do arquivo. Não tem teste próprio.
- **Situação:** corrigido.

### P26. Teclas acionando a faixa escondida
- **Componente:** atalhos do painel antigo (`src/comercial/80-cadencia.js`).
- **O que acontecia:** com a interface nova ligada, as teclas 1 a 4 e F abriam uma prévia que ninguém via.
- **Impacto:** o card ficava ocupado sem motivo aparente.
- **Causa raiz:** os atalhos continuavam ligados com a faixa antiga escondida.
- **Evidência:** o cenário novo reprova a versão publicada: a prévia invisível abriu (simulado).
- **Solução:** os atalhos só valem no que está à vista.
- **Validação:** `tests/interface.cjs`.
- **Situação:** corrigido.

### P27. WhatsApp sem saber da gravação
- **Componente:** WhatsApp do card (`src/atendimento/70-acompanhamento.js`).
- **O que acontecia:** o botão liberava enquanto a fila ainda gravava.
- **Impacto:** o painel de WhatsApp do CRM segura a sessão por cerca de 20 segundos (medido no CRM em versão anterior), e a gravação esperava atrás dele.
- **Causa raiz:** o botão só conhecia as gravações do painel antigo.
- **Evidência:** pelo código da versão publicada.
- **Solução:** espera a gravação em andamento.
- **Validação:** pelo código, e a suíte `atendimento`.
- **Situação:** corrigido.

### P28. Testes velhos
- **Componente:** `tests/atendimento.cjs`.
- **O que acontecia:** 4 cenários de "vencidos" falhavam desde a 0.9.7.0.
- **Impacto:** uma falha verdadeira podia passar despercebida no meio das de sempre. Não era defeito do programa.
- **Causa raiz:** procuravam botões retirados.
- **Evidência:** na suíte longa da versão publicada, os 4 reprovam.
- **Solução:** viraram 3 cenários da tela atual, com a mesma regra comercial.
- **Validação:** a própria suíte.
- **Situação:** corrigido.

### P29. Aviso da faixa antiga deixou de aparecer
- **Componente:** faixa do painel antigo.
- **O que acontecia:** ao tirar o redesenho constante (P11), o aviso "A data precisa ser a partir de amanhã" sumiu.
- **Impacto:** quem usasse o painel antigo clicaria e não veria o motivo. Não chegou a ser publicado.
- **Causa raiz:** o aviso só aparecia porque o laço redesenhava a faixa. Ninguém tinha notado essa dependência.
- **Evidência:** um cenário de `atendimento` acusou na primeira rodada depois da mudança.
- **Solução:** a faixa é redesenhada quando há um aviso.
- **Validação:** `tests/atendimento.cjs`.
- **Situação:** corrigido.

### P30. Aba que esperava a outra relia o Kanban
- **Componente:** leitura entre abas (`src/janela/93-entre-abas.js`).
- **O que acontecia:** com duas abas abertas juntas, a segunda esperava a primeira ler e mesmo assim pedia a lista ao CRM.
- **Impacto:** pedidos repetidos. Não chegou a ser publicado.
- **Causa raiz:** a segunda decidia antes de a resposta da primeira chegar a ela.
- **Evidência:** contagem dos pedidos no cenário de duas abas (simulado).
- **Solução:** ela espera a lista chegar antes de decidir.
- **Validação:** `tests/abas.cjs`.
- **Situação:** corrigido.

### P31. Aba escondida ganhava a vez de gravar
- **Componente:** fila de gravação entre abas.
- **O que acontecia:** uma aba em segundo plano podia gravar no lugar da aba onde você clicou.
- **Impacto:** o navegador deixa a aba escondida mais lenta, e o aviso aparecia na aba errada. Não chegou a ser publicado.
- **Causa raiz:** todas pediam a vez ao mesmo tempo quando um pedido entrava na fila.
- **Evidência:** visto ao montar os cenários de duas abas (simulado).
- **Solução:** a aba do clique grava. As outras entram na espera 1,5 segundo depois e só assumem se ela fechar.
- **Validação:** `tests/abas.cjs`.
- **Situação:** corrigido.

### P32. "Conferir de novo" podia não funcionar depois do F5
- **Componente:** lote de perdidos do painel antigo.
- **O que acontecia:** o botão respondia "Leia o funil atual antes do saneamento" se o Kanban ainda não tivesse sido lido.
- **Impacto:** pequeno. No caminho normal, a tela Reagendar lote, que abre antes, já lê o Kanban. O aviso só aparecia se o quadro ainda estivesse carregando nessa hora.
- **Causa raiz:** a conferência exigia o Kanban lido, embora não dependesse dele.
- **Evidência:** na versão publicada, clicando no botão com o Kanban ainda não lido (simulado).
- **Solução:** lê a tela sozinho.
- **Validação:** o mesmo clique, na versão nova, conferiu (simulado). O cenário de `tests/perdidos.cjs` cobre o caminho normal, pelo menu.
- **Situação:** corrigido.

### P33. Atendimento gravado sem o próximo contato ia para Para conferir
- **Componente:** fila de gravação.
- **O que acontecia:** se o CRM gravasse a nota sem marcar o próximo contato, o card ia para "Para conferir" com "O compromisso do card mudou no CRM. Descarte e refaça."
- **Impacto:** o atendimento já estava no CRM. Quem descartasse e refizesse, como a tela mandava, duplicava. E o cliente ficava com a data velha.
- **Causa raiz:** o Gerenciador só sabia continuar se o próximo contato tivesse entrado. Sem ele, relia o card 6 vezes e depois entendia que outra pessoa tinha mexido.
- **Evidência:** na versão publicada, 10 segundos até o erro, com a nota gravada e a data antiga (simulado).
- **Solução:** o compromisso aberto é levado para a data nova, na hora, sem repetir a nota. São 0,7 segundo.
- **Validação:** `tests/interface.cjs`.
- **Situação:** corrigido.

### P34. Leitura que falhava só voltava com um clique
- **Componente:** leitura da carteira na interface nova (`src/interface/98-janela-e-card.js`, `src/janela/90-leitura.js`).
- **O que acontecia:** se a lista de cards falhasse na abertura, a tela ficava em "Leitura parou" até você tocar em Atualizar. Na mesma hora, o Gerenciador pedia a lista antiga do CRM, bem mais pesada, justo com ele em dificuldade.
- **Impacto:** a aba que você deixou carregando continuava vazia quando você voltava.
- **Causa raiz:** a releitura automática só existia para quem já tinha lido uma vez.
- **Evidência:** na versão publicada, 2 minutos depois da falha a tela continuava em "Leitura parou" (simulado).
- **Solução:** nova tentativa sozinha em 30 segundos, 1 minuto, 2 e depois de 5 em 5, com a hora na tela. A lista antiga só entra se o Kanban mudar de formato ou falhar três vezes seguidas.
- **Validação:** `tests/interface.cjs` e `tests/leitura.cjs`.
- **Situação:** corrigido.

### P35. Os lotes da interface nova reliam card por card
- **Componente:** fila de gravação (`src/janela/91-gravacao.js`, `src/interface/95-gravar.js`).
- **O que acontecia:** a interface nova conferia um card por vez, antes e depois de gravar.
- **Impacto:** 20 reagendados em 47,5 segundos e 100 pedidos.
- **Causa raiz:** o painel antigo confere o lote inteiro de uma vez; a interface nova não herdou isso. E cada conferência jogava fora a leitura em bloco, porque a mesma rotina servia para "falta ver" e para "a resposta se perdeu".
- **Evidência:** medição das duas versões: a primeira forma da 0.12 não tinha melhorado o lote (49,2 segundos), o que levou à causa.
- **Solução:** uma leitura em bloco antes, os envios em sequência e uma leitura em bloco no fim. Quem não aparecer confirmado é relido sozinho, e nada é dado como gravado sem prova. Os 6 segundos do Desfazer adiantam a leitura. Na versão final: reagendar 20 em 24,1 segundos, etapa de 20 de 35,3 para 22,0 e perder 10 de 21,8 para 14,5.
- **Validação:** `tests/lote-janela.cjs`, inclusive fechar a página no meio da conferência e o CRM dizer que salvou sem ter salvo.
- **Situação:** corrigido.

### P36. Um cliente só esperava o lote
- **Componente:** fila de gravação.
- **O que acontecia:** um "Não respondeu" dado durante um lote de 45 só era gravado depois dos 45.
- **Impacto:** o atendimento que você acabou de fazer ficava minutos na fila.
- **Causa raiz:** a fila seguia só a ordem de chegada.
- **Evidência:** na versão publicada, com um lote de 10, o cliente entrou depois dos 10 (simulado).
- **Solução:** ação de um cliente só passa na frente do que falta do lote.
- **Validação:** `tests/lote-janela.cjs`.
- **Situação:** corrigido.

### P37. Histórico baixado de novo depois de mudar etapa ou responsável
- **Componente:** leitura da carteira.
- **O que acontecia:** depois de mudar a etapa ou o responsável pela janela, a atualização seguinte baixava o histórico do card outra vez.
- **Impacto:** um pedido a mais por card alterado. Não chegou a ser publicado.
- **Causa raiz:** a mudança feita aqui mexe na hora da última alteração do card, e a leitura seguinte o tratava como alterado por fora.
- **Evidência:** a versão publicada passa no cenário deste problema: ela não olhava a hora da última alteração. O defeito nasceu quando passei a usar essa hora para saber quem mudou (P05).
- **Solução:** a hora nova entra no que já foi lido, desde que o contato e o compromisso sejam os mesmos.
- **Validação:** `tests/interface.cjs`.
- **Situação:** corrigido.

### P38. Card novo no meio da contagem
- **Componente:** leitura do Kanban (`src/crm/25-filtrar-e-marcar.js`).
- **O que acontecia:** a leitura confere se o total de cada etapa fecha. Se um card entrasse ou saísse entre uma página e outra, ela parava com "A carteira mudou durante a contagem".
- **Impacto:** a carteira caía na lista de reserva, mais pesada e incompleta (P58). Em Filtrar e marcar, era preciso contar de novo.
- **Causa raiz:** a conferência do total não previa mudança no meio.
- **Evidência:** na versão publicada, uma etapa mudada no meio da leitura levou à lista de reserva (simulado).
- **Solução:** conta de novo uma vez antes de avisar.
- **Validação:** `tests/leitura.cjs`.
- **Situação:** corrigido.

### P39. Aviso contando a menos
- **Componente:** aviso do fim do lote (`src/interface/96-app.js`).
- **O que acontecia:** o aviso "Gravado no CRM: N clientes" contava menos do que o gravado.
- **Impacto:** parecia que faltava alguém, sem faltar.
- **Causa raiz:** o aviso contava textos diferentes. Dois clientes seguidos com o mesmo nome valiam um.
- **Evidência:** pelo código da versão publicada.
- **Solução:** conta as gravações.
- **Validação:** `tests/lote-janela.cjs`.
- **Situação:** corrigido.

## Segunda auditoria: P40 a P70

Achados por dois revisores independentes e pela minha própria segunda leitura, sobre a versão que saiu do primeiro ciclo. "Onde nasceu" diz se o defeito já estava na 0.11.1.1, a versão publicada, ou se foi criado pela própria 0.12. Os nascidos na 0.12 nunca chegaram a ser publicados: são 6 dos 31 (P41, P47, P50, P51, P54 e P64). Os outros 25 já estavam na versão em uso.

### P40. Clique duplo gravava também no cliente seguinte
- **Componente:** listas Hoje e Cadência e botões das fichas (`src/janela/92-tela.js`, `src/interface/95-gravar.js`).
- **Onde nasceu:** já estava na 0.11.1.1.
- **O que acontecia:** depois do clique, o cliente saía da lista na hora e o seguinte ocupava o lugar, com o botão embaixo do seu mouse. O segundo clique caía nele.
- **Impacto:** um atendimento que não existiu entra no histórico de um cliente de verdade, com a próxima data trocada.
- **Causa raiz:** a tela mudava entre um clique e outro, e nada separava um clique duplo de dois cliques.
- **Evidência:** na versão publicada, 4 de 8 cliques duplos gravaram em dois clientes, e o Enter segurado gravou nos 6 da lista. Num dos testes da revisão foram 11 (simulado).
- **Solução:** o segundo clique do clique duplo e a tecla segurada são ignorados. Enquanto o botão do mouse está apertado, a lista não muda de lugar.
- **Validação:** 0 de 8 na versão final, nas mesmas condições. `tests/interface.cjs`.
- **Situação:** corrigido.

### P41. O lote gravava por cima de uma mudança recente
- **Componente:** conferência em bloco dos lotes (`src/janela/91-gravacao.js`).
- **Onde nasceu:** na primeira auditoria, com a conferência em bloco (P35).
- **O que acontecia:** você marcava 20 clientes para reagendar e, nos segundos seguintes, atendia um deles em outra aba ou pelo botão do CRM. O lote não percebia.
- **Impacto:** a data que você tinha acabado de marcar era trocada pela do lote.
- **Causa raiz:** a leitura feita para o lote valia 60 segundos, e nada a cancelava quando o card mudava.
- **Evidência:** reproduzido por um dos revisores e por mim, na versão do primeiro ciclo (simulado).
- **Solução:** a conferência vale 15 segundos. Qualquer gravação sua, em qualquer aba ou pelos botões do CRM, cancela a conferência daquele card, e ele é relido antes de gravar. O lote de 20 etapas ficou 2,5 segundos mais lento do que no fim do primeiro ciclo. Continua 38% mais rápido que a 0.11.1.1.
- **Validação:** 5 cenários em `tests/lote-janela.cjs`, que reprovam a versão do primeiro ciclo.
- **Limite que sobra:** uma mudança feita por **outra pessoa**, em outro computador, nos 15 segundos antes da gravação daquele card, não é percebida na hora. Na próxima ação, o Gerenciador avisa que o card tem dois compromissos.
- **Situação:** corrigido, com o limite acima.

### P42. Um card sem permissão prendia a fila inteira
- **Componente:** fila de gravação.
- **Onde nasceu:** já estava na 0.11.1.1.
- **O que acontecia:** quando o CRM recusava um card por permissão (403), o Gerenciador parava tudo e pedia para recarregar a página. Num lote com vários recusados, pedia uma recarga por card.
- **Impacto:** os outros clientes esperavam por um card que nunca seria aceito.
- **Causa raiz:** a recusa por permissão era tratada junto com a sessão vencida, como se o problema fosse da sua conta.
- **Evidência:** na versão publicada, num lote de 9 recusado por permissão, a fila parou no primeiro com "Recarregar e continuar" (simulado).
- **Solução:** ele lê o card de novo. Se a leitura funciona, a recusa é só daquele card: ele fica de lado com o motivo e os outros seguem. Três recusas seguidas no mesmo lote param o lote e mostram uma tela só.
- **Validação:** `tests/crm-doente.cjs` e `tests/interface.cjs`.
- **Situação:** corrigido.

### P43. CRM fora do ar marcava o lote inteiro como não gravado
- **Componente:** fila de gravação.
- **Onde nasceu:** já estava na 0.11.1.1.
- **O que acontecia:** com o CRM fora do ar por um minuto e meio, cada card do lote esgotava as tentativas e ia para Para conferir, inclusive os que já tinham entrado.
- **Impacto:** conferir e tentar de novo um por um, sem saber quais tinham entrado.
- **Causa raiz:** cada card tinha três tentativas, e o programa não separava "este card tem problema" de "o CRM inteiro não responde".
- **Evidência:** na versão publicada, num lote de 8 com o CRM fora do ar, os 7 que faltavam foram para Para conferir em menos de 3 minutos (simulado).
- **Solução:** se nada responde, a fila inteira espera e tenta de novo em intervalos de 2 segundos a 1 minuto. O card só leva a culpa quando o CRM responde a outras coisas e não a ele. Para conferir ganhou botões para tentar ou descartar todos de uma vez.
- **Validação:** 3 minutos fora do ar no meio de um lote de 8: os 8 gravados uma vez cada (`tests/crm-doente.cjs`).
- **Situação:** corrigido.

### P44. Reagendar passava por cima da data que outra pessoa mudou
- **Componente:** fila de gravação.
- **Onde nasceu:** já estava na 0.11.1.1.
- **O que acontecia:** se alguém tivesse levado o mesmo compromisso para outra data, o Reagendar não percebia.
- **Impacto:** a data combinada por outra pessoa com o cliente sumia.
- **Causa raiz:** a conferência olhava só o número do compromisso, que continua igual quando a data muda.
- **Evidência:** na versão publicada, o lote pôs 04/01 por cima do 13/01 que outra pessoa tinha marcado (simulado).
- **Solução:** confere também a data que você viu na tela.
- **Validação:** `tests/lote-janela.cjs`.
- **Situação:** corrigido.

### P45. Recusa clara tratada como resposta perdida
- **Componente:** adiar, etapa, tag, responsável e perda.
- **Onde nasceu:** já estava na 0.11.1.1.
- **O que acontecia:** quando o CRM dizia "campo inválido" ou "card mudou", o Gerenciador ficava 90 segundos relendo o card à espera de uma gravação que não viria.
- **Impacto:** os outros cards esperavam junto, e o motivo não aparecia.
- **Causa raiz:** todo código fora dos de sucesso era lido como "a resposta se perdeu".
- **Evidência:** na regra da versão publicada, os códigos 400, 404, 409 e 422 dão "resposta perdida". Na nova, recusa.
- **Solução:** os códigos 400, 404, 405, 409 e 422 são recusa, e o motivo aparece na hora.
- **Validação:** `tests/unit.cjs` e `tests/crm-doente.cjs`.
- **Situação:** corrigido.

### P46. Assumir que parava no meio não terminava
- **Componente:** Tag e responsável.
- **Onde nasceu:** já estava na 0.11.1.1.
- **O que acontecia:** se o responsável mudasse e a tag falhasse, Tentar de novo recusava.
- **Impacto:** o card ficava com você, sem a sua tag, e só dava para acertar pelo CRM.
- **Causa raiz:** a nova tentativa exigia o responsável de antes, que já tinha sido trocado pela primeira.
- **Evidência:** na versão publicada, Tentar de novo respondeu "O card mudou de responsável no CRM. Descarte e refaça." (simulado).
- **Solução:** o que já foi feito conta como feito, e só o que falta é gravado.
- **Validação:** 2 cenários em `tests/crm-doente.cjs`.
- **Situação:** corrigido.

### P47. Sessão encerrada parecia falta de internet
- **Componente:** leitura e gravação.
- **Onde nasceu:** na primeira auditoria. Na 0.11.1.1 a gravação ia para Para conferir com "Falha de rede ou sessão expirada", sem dizer qual das duas (simulado).
- **O que acontecia:** se o CRM respondesse com um desvio para a tela de entrada, a fila esperava para sempre uma internet que não tinha caído.
- **Impacto:** nada era gravado até você recarregar a página por conta própria.
- **Causa raiz:** nesse desvio, o navegador só informa "falha de rede". Ao fazer a fila esperar a internet voltar (P09), criei uma espera sem fim para este caso.
- **Evidência:** reproduzido por um dos revisores (simulado). O desvio é o comportamento comum desse tipo de sistema, mas **não foi visto no CRM real**. Os códigos 401 e 419, vistos, já eram reconhecidos.
- **Solução:** depois de uma falha dessas, um pedido curto descobre se há desvio e pede para recarregar.
- **Validação:** `tests/crm-doente.cjs`.
- **Situação:** corrigido em simulação. O desvio ainda não foi visto no CRM real.

### P48. Consulta automática recusada parava as gravações
- **Componente:** proteção de tráfego.
- **Onde nasceu:** já estava na 0.11.1.1.
- **O que acontecia:** se o CRM recusasse três vezes em um minuto as consultas que ele mesmo repete, o Gerenciador pausava tudo.
- **Impacto:** as suas gravações paravam por uma recusa que não tinha a ver com elas.
- **Causa raiz:** três recusas por permissão pausam tudo, e a conta incluía os pedidos do próprio CRM.
- **Evidência:** na versão publicada, três recusas dessas consultas fizeram a gravação seguinte ser recusada (simulado).
- **Solução:** só contam os pedidos do Gerenciador.
- **Validação:** `tests/crm-doente.cjs`.
- **Situação:** corrigido.

### P49. "Não gravou" com o atendimento já no CRM
- **Componente:** fila de gravação.
- **Onde nasceu:** já estava na 0.11.1.1.
- **O que acontecia:** o atendimento e o novo contato entravam, e o CRM recusava concluir o compromisso anterior. A tela dizia que nada tinha sido gravado.
- **Impacto:** quem refizesse pela mão duplicava o atendimento.
- **Causa raiz:** a recusa na conclusão usava a mesma mensagem da recusa do atendimento.
- **Evidência:** na versão publicada, com o atendimento já no CRM, a tela disse "O CRM não aceitou a gravação." (simulado).
- **Solução:** a tela diz o que entrou e o que falta.
- **Validação:** `tests/crm-doente.cjs`.
- **Situação:** corrigido.

### P50. Uma recusa isolada desligava o envio direto
- **Componente:** envio direto.
- **Onde nasceu:** na primeira auditoria.
- **O que acontecia:** uma única recusa, por um motivo daquele card, fazia todas as gravações seguintes voltarem ao caminho lento até a versão seguinte.
- **Impacto:** o ganho da gravação direta se perdia por causa de um card só.
- **Causa raiz:** escolhi o sinal errado: uma recusa não prova que a rota do CRM mudou.
- **Evidência:** reproduzido por um dos revisores (simulado).
- **Solução:** precisa acontecer em 3 cards diferentes. Uma gravação direta aceita zera a conta.
- **Validação:** `tests/crm-doente.cjs`.
- **Situação:** corrigido.

### P51. Lote sobre compromisso de outra pessoa
- **Componente:** conferência em bloco.
- **Onde nasceu:** na primeira auditoria.
- **O que acontecia:** o lote não percebia que outra pessoa tinha marcado mais um compromisso no card.
- **Impacto:** o card ficava com dois compromissos, e o seu era mudado sem você saber do outro.
- **Causa raiz:** a leitura em bloco do CRM só mostra o primeiro compromisso de cada card. A leitura de um card só mostra todos.
- **Evidência:** reproduzido por um dos revisores (simulado).
- **Solução:** se a data de mudança do card não é a mesma da última leitura completa, ele é relido antes de gravar e fica de fora, com o motivo.
- **Validação:** `tests/lote-janela.cjs`.
- **Situação:** corrigido.

### P52. Fechar a página com gravação esperando não avisava
- **Componente:** fila de gravação.
- **Onde nasceu:** já estava na 0.11.1.1, sempre que a fila esperava por algo.
- **O que acontecia:** com a fila esperando o CRM voltar, fechar ou trocar de página não avisava nada.
- **Impacto:** o que faltava só era gravado quando você abrisse o Kanban de novo.
- **Causa raiz:** o aviso só aparecia se um card estivesse sendo gravado naquele instante.
- **Evidência:** pelo código da versão publicada.
- **Solução:** o navegador pergunta antes de fechar, só se houver algo esperando.
- **Validação:** `tests/crm-doente.cjs`.
- **Situação:** corrigido.

### P53. Relógio do computador acertado para trás
- **Componente:** fila de gravação e sessão.
- **Onde nasceu:** já estava na 0.11.1.1.
- **O que acontecia:** se o relógio voltasse uma hora com uma resposta perdida, o pedido ficava parado essa hora. E a página nova podia nascer com "sessão expirada".
- **Impacto:** a gravação ficava presa sem explicação.
- **Causa raiz:** as esperas são contas com a hora do computador. Uma marca feita antes do acerto passava a estar no futuro.
- **Evidência:** na versão publicada, 95 segundos depois do acerto o pedido ainda não tinha ido de novo (simulado).
- **Solução:** marcas do futuro são descartadas.
- **Validação:** `tests/crm-doente.cjs`.
- **Situação:** corrigido.

### P54. A aba do clique não avisava quando a outra gravava
- **Componente:** várias abas.
- **Onde nasceu:** na primeira auditoria.
- **O que acontecia:** você clicava numa aba, a gravação era feita pela outra e só a outra dizia "gravado".
- **Impacto:** parecia que o clique não tinha funcionado.
- **Causa raiz:** o aviso saía só na aba que gravava.
- **Evidência:** reproduzido por um dos revisores (simulado).
- **Solução:** o aviso aparece na aba em que você clicou.
- **Validação:** `tests/crm-doente.cjs`.
- **Situação:** corrigido.

### P55. Leitura que falhava se repetia sem parar
- **Componente:** leitura da carteira (`src/interface/98-janela-e-card.js`).
- **Onde nasceu:** já estava na 0.11.1.1.
- **O que acontecia:** a releitura dos 15 minutos, quando falhava, recomeçava a cada 0,4 segundo. A lista era redesenhada duas vezes por segundo, e o botão sumia entre apertar e soltar o mouse. "Parar" não parava: a leitura recomeçava em seguida, do zero.
- **Impacto:** você clicava e nada acontecia, justo quando o CRM estava com problema.
- **Causa raiz:** depois da falha, a hora da última leitura continuava velha, e a conferência que roda a cada 0,4 segundo entendia que era hora de ler de novo. O mesmo valia para o Parar.
- **Evidência:** 13 e 14 de 40 cliques se perderam na versão publicada, em duas rodadas, com 22 redesenhos em 10 segundos (simulado).
- **Solução:** hora marcada para tentar de novo, escrita na tela. Parar vale por 15 minutos.
- **Validação:** 0 de 40 cliques perdidos e 2 redesenhos em 10 segundos, em duas rodadas. `tests/leitura.cjs`.
- **Situação:** corrigido.

### P56. A janela não sabia do que você fazia pelos botões do CRM
- **Componente:** janela e card aberto.
- **Onde nasceu:** já estava na 0.11.1.1.
- **O que acontecia:** você registrava um atendimento pelo formulário do próprio CRM, e a janela continuava mostrando aquele cliente como pendente por até 15 minutos.
- **Impacto:** risco de atender duas vezes o mesmo cliente.
- **Causa raiz:** a janela só sabia das próprias gravações.
- **Evidência:** na versão publicada, 6 segundos depois de registrar pelo CRM o cliente continuava como atrasado. Saiu da lista na releitura dos 15 minutos (simulado).
- **Solução:** quando um botão do CRM grava num card, a janela relê só aquele card e avisa as outras abas.
- **Validação:** `tests/interface.cjs`.
- **Situação:** corrigido.

### P57. Escolha da tentativa trocada sozinha
- **Componente:** ficha Pôr na cadência, em Renovações.
- **Onde nasceu:** já estava na 0.11.1.1.
- **O que acontecia:** você escolhia "3ª tentativa", o histórico do card chegava um segundo depois e a escolha voltava para a sugerida.
- **Impacto:** o cliente entrava na cadência na tentativa errada, com a próxima data errada.
- **Causa raiz:** ao chegar, o histórico preenchia a tentativa sem ver que você já tinha escolhido.
- **Evidência:** na versão publicada, com a 3ª escolhida, foi gravada a 1ª (simulado).
- **Solução:** a sua escolha vale. A sugestão só entra se você não tiver escolhido.
- **Validação:** `tests/leitura.cjs`.
- **Situação:** corrigido.

### P58. Lista de reserva deixava Clientes vazia
- **Componente:** leitura da carteira.
- **Onde nasceu:** já estava na 0.11.1.1.
- **O que acontecia:** quando o Kanban falhava e a lista antiga do CRM entrava no lugar, a aba Clientes aparecia vazia. Um card sem dono podia entrar como seu.
- **Impacto:** sem lista para trabalhar, justo com o CRM em dificuldade.
- **Causa raiz:** as linhas da lista antiga chegavam sem o responsável, a tag e a etapa, que os filtros de Clientes usam.
- **Evidência:** na versão publicada, com o Kanban falhando, Clientes mostrou "0 clientes" (simulado).
- **Solução:** só entra card com responsável escrito, e a aba Clientes funciona com o que a lista antiga traz.
- **Validação:** `tests/leitura.cjs`.
- **Situação:** corrigido.

### P59. Card parado há uma semana era relido à toa
- **Componente:** histórico guardado.
- **Onde nasceu:** já estava na 0.11.1.1.
- **O que acontecia:** o histórico guardado de um card sem mudança era jogado fora depois de 7 dias.
- **Impacto:** leituras repetidas no CRM.
- **Causa raiz:** a validade contava da última leitura do histórico, e não do último uso.
- **Evidência:** pelo código da versão publicada. No fim do primeiro ciclo, 9 de 10 cards parados foram relidos (simulado).
- **Solução:** card conferido como igual renova a validade.
- **Validação:** `tests/leitura.cjs`.
- **Situação:** corrigido.

### P60. Pagamentos falhavam em silêncio
- **Componente:** monitor de pagamentos.
- **Onde nasceu:** já estava na 0.11.1.1.
- **O que acontecia:** se a conferência falhasse, a tela continuava com a lista velha, sem hora e sem aviso.
- **Impacto:** você confiaria numa lista que podia ser de horas atrás.
- **Causa raiz:** o erro só era escrito quando a lista estava vazia, e a hora da conferência nunca era.
- **Evidência:** pelo código da versão publicada.
- **Solução:** as duas telas dizem a hora, o motivo da falha e quando foi a última conferência boa.
- **Validação:** `tests/leitura.cjs`.
- **Situação:** corrigido.

### P61. Venda nova do mesmo cliente não era achada
- **Componente:** monitor de pagamentos.
- **Onde nasceu:** já estava na 0.11.1.1.
- **O que acontecia:** depois de achar um card do cliente, o monitor não procurava outro. Se a venda nova estivesse num card criado depois, ela não aparecia.
- **Impacto:** um pagamento podia ficar sem o aviso de marcar Ganho.
- **Causa raiz:** com um card conhecido, a busca nunca era repetida.
- **Evidência:** pelo código da versão publicada.
- **Solução:** sem card aberto conhecido, procura de novo uma vez por hora, ou na hora se você tocar em Conferir agora.
- **Validação:** `tests/leitura.cjs`.
- **Situação:** corrigido.

### P62. Card continuava bloqueado depois de resolvido
- **Componente:** leitura da carteira.
- **Onde nasceu:** já estava na 0.11.1.1.
- **O que acontecia:** card com dois compromissos fica bloqueado na janela, o que está certo. Resolvido o segundo, ele podia continuar bloqueado.
- **Impacto:** o cliente não podia ser atendido pela janela até o card mudar de outro jeito.
- **Causa raiz:** a leitura em bloco do CRM só mostra o primeiro compromisso. Resolver o segundo não aparecia nela, e o card era dado como igual.
- **Evidência:** na versão publicada, o card não foi liberado depois de resolver o segundo compromisso e atualizar (simulado).
- **Solução:** os cards bloqueados são sempre relidos um a um.
- **Validação:** `tests/leitura.cjs`.
- **Situação:** corrigido.

### P63. Aviso automático do CRM tirava o card da cadência
- **Componente:** regras da cadência.
- **Onde nasceu:** já estava na 0.11.1.1.
- **O que acontecia:** num navegador sem a cadência guardada, a nota automática "Tarefa alterada" era lida como atendimento seu.
- **Impacto:** o cliente saía da cadência sem ninguém ter falado com ele.
- **Causa raiz:** qualquer contato mais novo que não fosse da própria cadência contava como atendimento.
- **Evidência:** na regra da versão publicada, o aviso automático encerra a cadência. Na nova, não.
- **Solução:** aviso do sistema não conta.
- **Validação:** `tests/unit.cjs`.
- **Situação:** corrigido.

### P64. Mensagem errada enquanto outra aba lia
- **Componente:** leitura da carteira.
- **Onde nasceu:** na primeira auditoria, quando uma aba só passou a ler por todas.
- **O que acontecia:** a aba que esperava dizia "Toque em Atualizar", o que não adiantava.
- **Impacto:** parecia que a leitura estava parada.
- **Causa raiz:** a tela só conhecia dois estados, lendo e parada. Faltava "outra aba está lendo".
- **Evidência:** reproduzido por um dos revisores (simulado).
- **Solução:** diz que outra aba está lendo, e recebe a lista dela.
- **Validação:** `tests/leitura.cjs`.
- **Situação:** corrigido.

### P65. Busca ignorava os filtros sem dizer
- **Componente:** aba Clientes.
- **Onde nasceu:** já estava na 0.11.1.1.
- **O que acontecia:** com um filtro ligado, digitar um nome trazia também clientes de fora do filtro.
- **Impacto:** dava para marcar, sem querer, alguém fora do que você estava filtrando.
- **Causa raiz:** a busca procura no funil inteiro de propósito, mas a tela não dizia isso.
- **Evidência:** na versão publicada, com o filtro no seu nome, a busca por "mercado" trouxe um card de outro responsável, sem aviso (simulado).
- **Solução:** a busca diz que procura no funil inteiro e devolve os filtros quando você a apaga.
- **Validação:** `tests/leitura.cjs`.
- **Situação:** corrigido.

### P66. Pagamento que saía da lista sem rastro
- **Componente:** monitor de pagamentos na interface nova.
- **Onde nasceu:** já estava na 0.11.1.1.
- **O que acontecia:** um pagamento resolvido sumia da lista sem dizer por quê, e o Visto não tinha volta.
- **Impacto:** não dava para saber se tinha sido resolvido ou se era erro. Um Visto por engano escondia o pagamento.
- **Causa raiz:** a lista de quem saiu sozinho e o Desfazer existiam só no painel antigo.
- **Evidência:** pelo código da versão publicada.
- **Solução:** a tela diz quem saiu sozinho e por quê, e o Visto ganhou Desfazer.
- **Validação:** `tests/leitura.cjs`.
- **Situação:** corrigido.

### P67. Dado guardado estragado impedia gravar
- **Componente:** histórico guardado.
- **Onde nasceu:** já estava na 0.11.1.1.
- **O que acontecia:** se o texto guardado no navegador se corrompesse, nenhuma gravação saía até o próximo F5.
- **Impacto:** tudo parado, com um aviso que não dizia o que fazer.
- **Causa raiz:** a leitura desse texto parava com erro em vez de descartar o que não servia.
- **Evidência:** na versão publicada, nada foi gravado com o texto estragado. Depois de outro F5, voltou (simulado).
- **Solução:** o texto estragado é descartado e o histórico volta do CRM.
- **Validação:** `tests/leitura.cjs`.
- **Situação:** corrigido.

### P68. Sexta-feira Santa contava como dia útil
- **Componente:** datas da cadência e dos lotes.
- **Onde nasceu:** já estava na 0.11.1.1.
- **O que acontecia:** o Gerenciador marcava retorno para a Sexta-feira Santa.
- **Impacto:** em 26/03/2027, retornos cairiam num feriado.
- **Causa raiz:** a lista só tinha feriados de data fixa.
- **Evidência:** na regra da versão publicada, 26/03/2027 não é folga.
- **Solução:** a data é calculada para qualquer ano. Carnaval e Corpus Christi são ponto facultativo e continuam como dia útil: é uma decisão sua.
- **Validação:** 12 anos conferidos em `tests/unit.cjs`.
- **Situação:** corrigido.

### P69. Cadência antiga podia voltar e histórico de outra venda bloqueava a leitura
- **Componente:** regras da cadência e histórico.
- **Onde nasceu:** já estava na 0.11.1.1.
- **O que acontecia:** num navegador novo, uma nota de tentativa com mais de 90 dias punha o card de volta na cadência. E um item de outra oportunidade no histórico impedia ler o card.
- **Impacto:** cliente antigo aparecendo para retomar, ou card que nunca carregava.
- **Causa raiz:** a nota era aceita sem limite de data, e um único item de fora derrubava a leitura do histórico inteiro.
- **Evidência:** pelo código da versão publicada.
- **Solução:** nota velha não vale, e o item de fora é ignorado.
- **Validação:** `tests/unit.cjs`.
- **Situação:** corrigido.

### P70. Gravações demais no navegador durante a leitura
- **Componente:** cadência e histórico guardados.
- **Onde nasceu:** já estava na 0.11.1.1.
- **O que acontecia:** a primeira leitura de 600 cards seus escrevia 620 vezes a cadência (18 MB) e 135 vezes o histórico (14 MB).
- **Impacto:** parte da lentidão da primeira leitura (P02).
- **Causa raiz:** a cadência era salva inteira a cada card e o histórico a cada grupo de 3.
- **Evidência:** contagem das escritas durante a leitura (simulado).
- **Solução:** as mudanças da mesma leitura vão juntas: 134 vezes (4 MB) e 7 vezes (0,8 MB).
- **Validação:** `tests/leitura.cjs` e a medição de processador, em [DESEMPENHO.md](DESEMPENHO.md).
- **Situação:** corrigido.

## Ensaio no CRM real: P71 a P74

Achados depois das duas auditorias, quando a 0.12 rodou no CRM real só com leitura (como foi feito está em [DESEMPENHO.md](DESEMPENHO.md)) e quando todos os testes foram repetidos. Os quatro já estavam na 0.11.1.1. A simulação não tinha apontado o P71 e o P72 porque eu media só até o fim da leitura, e não quando a lista aparecia.

### P71. Lista do dia só depois dos dois funis lidos
- **Componente:** leitura da carteira (`src/janela/90-leitura.js`) e Hoje (`src/interface/96-app.js`).
- **Onde nasceu:** já estava na 0.11.1.1.
- **O que acontecia:** ao abrir ou dar F5, a janela dizia "Lendo seus clientes no CRM…" e ficava sem lista até ler o Comercial e Renovações inteiros.
- **Impacto:** 14,4 segundos sem saber com quem falar, a cada F5 no Comercial (medido no CRM, 318 cards). Na 0.12 antes desta correção, 10,4.
- **Causa raiz:** o que era lido só ia para a tela no fim, para nunca mostrar lista pela metade. E a ordem era sempre Comercial primeiro, mesmo com você em Renovações.
- **Evidência:** medido no CRM com as duas versões, 4 vezes cada.
- **Solução:** o funil da tela é lido primeiro e aparece assim que chega inteiro. O outro vem depois. Funil pela metade continua não aparecendo.
- **Validação:** `tests/leitura.cjs` (4 cenários; 3 reprovam a versão anterior) e CRM real: 2,1 segundos no Comercial e 9,6 em Renovações, que tem mais de 200 cards numa etapa só.
- **Situação:** corrigido e conferido no CRM real.

### P72. Pagamentos disputando a vez com a leitura
- **Componente:** monitor de pagamentos (`src/financeiro/62-monitor-pagamentos.js`).
- **Onde nasceu:** já estava na 0.11.1.1.
- **O que acontecia:** depois do F5, a conferência automática de pagamentos começava no meio da leitura dos clientes, e as duas se revezavam no CRM.
- **Impacto:** a leitura completa terminava de 3 a 4 segundos mais tarde (medido no CRM).
- **Causa raiz:** a conferência só esperava a leitura dos seus cards. A dos cards de todos do funil, que vem em seguida, ficava de fora da conta.
- **Evidência:** ordem dos pedidos vista no CRM real.
- **Solução:** a conferência que anda sozinha espera a leitura terminar, no máximo 2 minutos. O botão Conferir continua valendo na hora.
- **Validação:** `tests/leitura.cjs` (1 cenário) e CRM real: a leitura terminou aos 13,7 segundos e os pagamentos começaram aos 15,3.
- **Situação:** corrigido e conferido no CRM real.

### P73. Troca de funil desfeita logo ao abrir
- **Componente:** troca de funil (`src/interface/98-janela-e-card.js`).
- **Onde nasceu:** já estava na 0.11.1.1.
- **O que acontecia:** quem trocava de Comercial para Renovações nos primeiros 0,4 segundo voltava sozinho para o Comercial.
- **Impacto:** pequeno: um segundo clique resolvia.
- **Causa raiz:** o programa ainda não tinha anotado o funil da página e tomava a primeira conferência por uma troca feita no CRM.
- **Evidência:** apareceu ao escrever o teste do P71 (simulado).
- **Solução:** o funil da página é anotado já na abertura.
- **Validação:** `tests/leitura.cjs`.
- **Situação:** corrigido.

### P74. Assistente aberto à mão fechava na hora
- **Componente:** painéis do card (`src/crm/22-paineis-e-reagendar-nativo.js`).
- **Onde nasceu:** já estava na 0.11.1.1, desde a 0.8.14.0.
- **O que acontecia:** com o computador ocupado, abrir o Assistente Comercial logo depois do card às vezes fechava o painel de novo.
- **Impacto:** pequeno: um segundo clique resolvia.
- **Causa raiz:** o programa anotava que foi você um instante depois do clique, e nesse intervalo o recolher automático podia passar na frente.
- **Evidência:** um teste antigo falhou na repetição de todos os testes. Reproduzido com o computador ocupado de propósito (simulado).
- **Solução:** a anotação é feita no próprio clique.
- **Validação:** `tests/atendimento.cjs`, com um cenário novo que reprova a versão publicada.
- **Situação:** corrigido.

## Pontos levantados que não mudei

| Ponto | Por quê |
|---|---|
| Fazer outra ação durante os 6 segundos encerra o Desfazer do lote | É a regra atual. Mudar é decisão sua. |
| A permissão de mudar etapa é conferida no primeiro card e vale para o lote | O CRM recusa um a um os que não puderem, e agora isso não prende mais a fila (P42). |
| Carnaval e Corpus Christi como dia útil | São ponto facultativo. Depende de você. |
| A cada F5, os cards dos pagamentos ainda na lista são procurados de novo: cerca de 40 segundos para 12 (medido no CRM) | Vem depois da leitura, com 1,5 segundo de pausa entre um cliente e outro, e não segura a sua lista. Guardar o resultado pouparia pedidos, mas logo depois do F5 você veria informação velha: venda que já foi para Ganho ainda como "Falta marcar Ganho". |

## O que os revisores tentaram quebrar e não conseguiram

- Cerca de 7.500 gravações simuladas em 32 rodadas, com três abas, F5, aba fechada, internet caindo, resposta perdida e o CRM devolvendo 500, 502, 503, 409, 429, 401 e 419. Sem ninguém mexendo no mesmo card por fora, nenhuma foi perdida, repetida ou dada como gravada sem estar.
- Com a tela atrasada, nada foi gravado em card que tinha mudado no CRM.
- 42 gravações de cadência em duas abas ao mesmo tempo, sem perda.
- Dias úteis e virada de ano certos.
