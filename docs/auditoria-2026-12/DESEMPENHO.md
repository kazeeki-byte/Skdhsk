# Desempenho: antes e depois

Auditoria de dezembro de 2026. Compara três versões do Gerenciador:

- **Origem:** 0.11.1.1, a que está publicada.
- **1ª auditoria:** a 0.12.0.0 como ficou no fim do primeiro ciclo (commit `2d5a909`).
- **2ª auditoria:** a 0.12.0.0 final, com as correções do segundo ciclo.

## O que é medido e o que é simulado

| Tipo | O que é | Onde aparece |
|---|---|---|
| Medido no CRM | visto no CRM real, em 24/12/2026, só com leitura | tamanho e tempo das respostas |
| Simulado | navegador de verdade (Chromium) contra um CRM fictício que atende um pedido por vez e demora o mesmo que o real em cada rota | todas as tabelas de operação |
| Estimado | conta feita com os números acima | só onde está escrito |

**Nenhum tempo de gravação da 0.12.0.0 foi medido no CRM real.** Isso depende de uma gravação autorizada pelo Caio. Os tempos simulados servem para comparar versões entre si, nas mesmas condições. Não são promessa de tempo no dia a dia.

Tempo de cada rota usado na simulação: lista do Kanban 0,85 s; página de etapa 0,65 s; situação de 100 cards 3,0 s; abrir card 0,42 s; histórico 0,30 s; registrar atendimento 0,62 s; concluir compromisso 0,85 s. Os de adiar, mudar etapa, tag, responsável e perder (0,5 a 0,7 s) são estimativa, porque nunca foram medidos no CRM.

## Condição A: uma aba, CRM quieto

100 cards, 40 na cadência. Tempo até tudo estar gravado, conferido e com a fila vazia. Mediana de 5 amostras (3 nas leituras, 1 nos lotes e nos 10 seguidos). Entre parênteses, os pedidos ao CRM. Os lotes já incluem os 6 segundos do Desfazer.

| Operação | Origem | 1ª auditoria | 2ª auditoria | Diferença |
|---|---|---|---|---|
| Abrir pela primeira vez no navegador | 18,7 s (46) | 16,7 s (44) | 16,7 s (44) | 11% menos |
| F5 sem nada mudado | 7,4 s (7) | 4,3 s (4) | 4,3 s (4) | 42% menos |
| Atualizar sem nada mudado | 6,0 s (6) | 3,0 s (3) | 3,0 s (3) | metade |
| Abrir uma segunda aba | 7,5 s (7) | 1,2 s (1) | 1,2 s (1) | 84% menos |
| Abrir um card até os botões aparecerem | 1,3 s (1) | 0,8 s (1) | 0,8 s (1) | igual em pedidos; varia de 0,8 a 1,3 nas três |
| Não respondeu, 1 cliente | 6,9 s (10) | 2,0 s (3) | 2,0 s (3) | 71% menos |
| Não respondeu em 10 seguidos, um clique por segundo | 68,0 s (100) | 19,3 s (30) | 19,2 s (30) | 72% menos |
| Cobrei assinatura, com o card aberto | 6,9 s (11) | 2,0 s (4) | 2,0 s (4) | 71% menos |
| Pôr 1 cliente na cadência | 4,9 s (8) | 1,4 s (2) | 1,4 s (2) | 71% menos |
| Reagendar 1 cliente | 2,2 s (5) | 1,6 s (3) | 1,6 s (3) | 27% menos |
| Mudar a etapa de 1 cliente | 1,6 s (3) | 1,6 s (3) | 1,6 s (3) | igual |
| Trocar a tag de 1 cliente | 1,4 s (3) | 1,4 s (3) | 1,4 s (3) | igual |
| Perder 1 cliente | 1,6 s (3) | 1,7 s (3) | 1,6 s (3) | igual |
| Reagendar 20 de uma vez | 47,5 s (100) | 23,4 s (42) | 24,1 s (43) | 49% menos |
| Mudar a etapa de 20 de uma vez | 35,3 s (60) | 19,5 s (22) | 22,0 s (28) | 38% menos |
| Perder 10 de uma vez | 21,8 s (30) | 14,5 s (13) | 14,5 s (13) | 33% menos |

"Respondeu" sozinho não grava nada no CRM: só muda a tela (0,1 s nas três).

## Condição B: como no dia a dia, duas abas e o CRM perguntando sozinho

O CRM faz as próprias consultas a cada 30 segundos em cada aba à vista, e a mais pesada leva de 2,3 a 3,9 segundos (medido no CRM). Como o servidor atende um pedido por vez, elas entram na frente. É aqui que a origem ficava mais lenta: a resposta demorada do próprio CRM ligava o modo lento do Gerenciador.

Mediana, com o menor e o maior valor entre parênteses.

| Operação | Origem | 1ª auditoria | 2ª auditoria |
|---|---|---|---|
| Abrir pela primeira vez no navegador | 22,2 s | 20,2 s | 20,1 s |
| F5 sem nada mudado | 10,9 s | 4,3 s | 4,3 s |
| Atualizar sem nada mudado | 6,5 s (6,0 a 6,5) | 4,0 s (3,9 a 4,4) | 4,4 s (4,0 a 4,4) |
| Abrir uma segunda aba | 11,0 s | 1,2 s | 1,2 s |
| Não respondeu, 1 cliente | 10,5 s (6,9 a 14,9) | 2,0 s (2,0 a 5,6) | 2,0 s (2,0 a 5,6) |
| Não respondeu em 10 seguidos | 103,2 s | 21,4 s | 21,4 s |
| Cobrei assinatura, com o card aberto | 10,9 s (6,9 a 13,0) | 3,5 s (2,0 a 5,7) | 3,5 s (2,0 a 5,7) |
| Pôr 1 cliente na cadência | 6,4 s (6,3 a 12,9) | 1,4 s (1,4 a 3,1) | 1,4 s (1,4 a 2,8) |
| Reagendar 1 cliente | 2,1 s (2,1 a 3,4) | 1,6 s (1,5 a 3,4) | 1,5 s (1,5 a 4,3) |
| Mudar a etapa de 1 cliente | 1,5 s (1,5 a 1,6) | 1,6 s (1,6 a 3,5) | 2,1 s (1,5 a 3,3) |
| Trocar a tag de 1 cliente | 2,5 s (2,5 a 5,6) | 1,5 s (1,4 a 3,4) | 1,4 s (1,4 a 3,0) |
| Perder 1 cliente | 2,5 s (2,5 a 5,5) | 1,7 s (1,6 a 3,5) | 1,6 s (1,6 a 3,6) |
| Reagendar 20 de uma vez | 116,5 s | 33,3 s | 34,3 s |
| Mudar a etapa de 20 de uma vez | 82,1 s | 23,4 s | 25,5 s |
| Perder 10 de uma vez | 41,3 s | 14,5 s | 14,5 s |

Os valores mais altos de cada linha são os casos em que a gravação caiu bem na hora de uma consulta do CRM e esperou a vez. O Gerenciador não tem como evitar essa espera.

## O que não melhorou, e por quê

- **Etapa, tag e perda de um cliente só** já faziam o mínimo de pedidos na origem: ler, gravar e conferir. Ficaram iguais. A diferença de 1,5 para 2,1 s na etapa, na condição B, vem do acaso das consultas do CRM: o menor valor é o mesmo.
- **A primeira abertura** quase não muda, porque precisa do histórico de cada card da cadência, um por vez. Pedir vários ao mesmo tempo não adianta: doze juntos levaram o mesmo que doze em fila (medido no CRM).
- **Os lotes ficaram um pouco mais lentos da 1ª para a 2ª auditoria** (etapa de 20: de 19,5 para 22,0 s; reagendar 20: de 23,4 para 24,1 s). Foi de propósito. A 1ª auditoria aceitava uma conferência com até 60 segundos, e o lote podia gravar por cima de algo que você tinha acabado de mudar. Agora, se a conferência passou de 15 segundos, o card é relido antes de gravar.

## Uso do computador

Quanto a página trabalha por causa do Gerenciador, com o CRM fictício respondendo na hora. As três versões foram medidas no mesmo computador, duas por vez. Uma amostra por tamanho. "Travada" é um momento de 50 milésimos de segundo ou mais em que a tela não responde.

| Situação | Cards | Origem | 1ª auditoria | 2ª auditoria |
|---|---|---|---|---|
| Primeira leitura da carteira | 100 | 1,0 s, 1 travada | 0,8 s, 1 travada | 0,4 s, 1 travada |
| | 300 | 5,4 s, 27 travadas | 3,8 s, 1 travada | 1,3 s, 1 travada |
| | 600 | 18,5 s, 186 travadas | 13,3 s, 144 travadas | 3,7 s, 2 travadas |
| Card aberto e nada acontecendo, em 15 s | 100 | 284 ms | 50 ms | 48 ms |
| | 300 | 480 ms | 72 ms | 64 ms |
| | 600 | 718 ms | 88 ms | 89 ms |
| Parado, sem card aberto, em 15 s | 600 | 117 ms | 80 ms | 98 ms |
| Parado, com 50 cards marcados, em 15 s | 600 | 165 ms | 81 ms | 75 ms |
| Abrir um card | 600 | 153 ms | 72 ms | 67 ms |
| F5 sem nada mudado | 600 | 316 ms | 279 ms | 270 ms |

Num computador mais lento, a primeira leitura de 600 cards na origem chegou a 43 segundos de trabalho. O número muda com a máquina; a proporção entre as versões se mantém.

## Dia inteiro com a página aberta

Simulado com 150 cards, uma aba e o relógio adiantado em passos de 15 minutos.

| | Origem | Final |
|---|---|---|
| Memória do programa no início e 8 horas depois | 4,0 e 4,1 MB | 4,0 e 4,2 MB |
| Elementos na página e ouvintes de clique | não crescem | não crescem |
| Pedidos ao CRM por hora com a página parada | 36 por aba | 20, e só uma das abas lê |
| 40 (origem) e 60 (final) "Não respondeu" seguidos: memória | 4,0 para 4,8 MB | 4,0 para 5,0 MB |
| Trabalho da página por gravação | 161 ms | 46 ms |
| Tempo por gravação, com o CRM respondendo na hora | 2,66 s, igual do começo ao fim | 0,70 s, igual do começo ao fim |

Nenhuma das versões perde velocidade ou acumula memória ao longo do dia.

## Aba da frente e aba de trás

Medido em Chrome de verdade, com a aba realmente escondida atrás de outra, contra o CRM fictício no tempo real. Uma amostra de cada.

| Lote de reagendar | À frente | Escondida |
|---|---|---|
| Origem, 10 clientes | 26,8 s | 27,6 s |
| Final, 10 clientes | não medido | 13,7 s |
| Final, 20 clientes | 24,1 s | 24,0 s |

Você pode deixar um lote gravando e trabalhar em outra aba ou no outro monitor. Se a página for fechada, o que falta espera você abrir o Kanban de novo.

## Leitura do CRM

| | Antes | Agora | Fonte |
|---|---|---|---|
| Tamanho da leitura de um card | 70 a 117 KB | 10 a 29 KB | medido no CRM |
| Tempo dessa leitura | cerca de 0,42 s | cerca de 0,42 s | medido no CRM |
| Situação de 100 cards, a consulta mais lenta | 2,3 a 3,9 s em toda abertura | só em lotes | medido no CRM |
| Pedidos para registrar um atendimento | 10 | 3 | simulado |

## Jornadas

A quantidade de cliques não mudou: a etapa era de estabilidade, não de redesenho. O que mudou foi a espera e o quanto o CRM fica ocupado.

| Jornada | Cliques | Antes | Agora |
|---|---|---|---|
| Começar o dia no navegador de sempre | abrir o Kanban | 7,4 s até a lista do dia | 4,3 s |
| Atender 10 clientes da lista do dia sem resposta | 10 | tudo gravado perto de 1 minuto depois do último clique | perto de 10 s depois |
| Reagendar 20 vencidos | marcar, escolher a data, confirmar | 47,5 s; 116,5 com duas abas | 24,1 s; 34,3 com duas abas |
| Abrir um card por link em outra aba | 1 | 7,5 s até a carteira aparecer nela | 1,2 s |
| Gravar e ir embora | fechar a aba | podia interromper sem aviso | o navegador pergunta antes, se ainda houver gravação esperando |

Você não precisa esperar uma gravação terminar para clicar no próximo cliente. Isso já era assim. O ganho é outro: a fila esvazia antes, o CRM fica livre para você navegar, e sobra menos coisa pendente se a internet cair.

**Estimativa, não medição.** Num dia com 100 atendimentos, um lote de 20 reagendados, um de 20 etapas, um de 10 perdidos e 8 horas com duas abas abertas, a origem faria perto de 1.770 pedidos ao CRM. A versão final, perto de 540.

## Como repetir

```
SPHUBS=arquivo.user.js N=5 CARDS=100 node tests/medir.cjs                    # condição A
SPHUBS=arquivo.user.js CONSULTAS=1 ABAS=2 node tests/medir.cjs               # condição B
SPHUBS=arquivo.user.js CARDS=100,300,600 node tests/medir-cpu.cjs            # uso do computador
```

`SO=texto` mede só as operações com esse texto. A versão de origem se tira do histórico: `git show 8901374:sphubs-gerenciador.user.js`.
