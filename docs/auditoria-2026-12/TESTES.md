# Testes: cobertura e resultados

Rodada final na madrugada de 25/12/2026, sobre o commit `9ef4273`. Ela achou um defeito do programa (P74), corrigido em `2427704`. Depois dessa correção foram repetidos os 5 cenários que passam por ela, `unit` e `trafego`. O resto não foi repetido, porque nada mais mudou em `src/`. Como rodar cada suíte está em [tests/README.md](../../tests/README.md).

## Resumo

| | Quantidade |
|---|---|
| Suítes | 16 |
| Cenários | 482 |
| Aprovados na rodada completa | 477 de 478 |
| Reprovados na rodada completa | 1, por defeito antigo do programa (explicado abaixo) |
| Reprovados depois da correção | 0 |
| Criados depois da rodada, todos aprovados | 4 (1 em `atendimento`, 3 em `ensaio`) |
| Cenários que existiam na 0.11.1.1 | 378 |
| Cenários criados nesta auditoria | 105 (50 na primeira, 42 na segunda, 4 na conferência do registro de problemas, 9 no ensaio) |
| Cenários antigos trocados | 4 viraram 3 |

**Tudo é simulado.** O navegador é de verdade (Chromium), o Gerenciador é o arquivo de verdade, e o CRM é fictício. Nenhum teste grava no CRM real. O que foi visto no CRM real está à parte, mais abaixo.

## Por suíte

| Suíte | Na 0.11.1.1 | Agora | O que mudou |
|---|---|---|---|
| `unit` | 81 | 89 | regras novas: recusa clara, aviso automático, feriado móvel, fatura parcial, código do erro |
| `interface` | 19 | 32 | clique duplo, Enter segurado, botões do CRM, reserva do envio direto, etapa renomeada, teclas |
| `janela` | 18 | 19 | adaptada à gravação direta; falta da data de mudança |
| `monitor` | 6 | 9 | linha estranha, valor parcial, duas abas |
| `lote` | 18 | 19 | card com dois compromissos fica de fora com o motivo |
| `perdidos` | 17 | 18 | perda de outra pessoa fora dos seus números |
| `saneamento` | 13 | 13 | igual |
| `filtrar` | 15 | 15 | igual |
| `usuario` | 28 | 28 | igual (21 deles repetem cenários de `atendimento` com o login do Paulo) |
| `atendimento` | 163 | 163 | 4 cenários de "vencidos" que procuravam botões retirados viraram 3 da tela atual; Assistente aberto à mão com o computador ocupado |
| `trafego` | não existia | 16 | proteção de tráfego, com relógio simulado |
| `abas` | não existia | 7 | várias abas, queda de internet, aba fechada no meio |
| `lote-janela` | não existia | 13 | lotes da interface nova |
| `crm-doente` | não existia | 17 | CRM que recusa, cai, demora, pede para esperar ou encerra a sessão |
| `leitura` | não existia | 21 | o que aparece primeiro, quando relê, o que diz quando falha, pagamentos |
| `ensaio` | não existia | 3 | a ferramenta do ensaio no CRM real: nada sai do navegador e nada fica para trás |

Também são novas as medições (`medir`, `medir-cpu`), o CRM fictício compartilhado (`crm-ficticio`) e o simulador da proteção de tráfego (`simulador`). A conferência automática do GitHub passou a rodar `trafego` junto com `unit`.

## Como a versão publicada se sai

"Versão publicada" e "na publicada", nesta página, querem dizer a 0.11.1.1, que estava em uso durante a auditoria.

- **Nos testes que ela já tinha:** 373 de 378 aprovados. Os 5 que reprovam estão em `atendimento`: 4 procuravam botões retirados na 0.9.7.0, e 1 esperava 65 segundos por um aviso que aparece aos 68. Nenhum dos 5 apontava defeito do programa.
- **Nos cenários novos,** rodados contra ela:

| Suíte | Cenários novos | Ela reprova | O que isso mostra |
|---|---|---|---|
| `interface` | 13 | 12 | clique duplo, Enter segurado, botões do CRM, etapa nova, recusa, leitura na abertura, teclas. Um dos 12 procura o envio direto, que ela não tem |
| `abas` | 7 | 6 | internet, aba fechada no meio, leitura repetida. Um dos 6 testa a passagem dos dados dela para a 0.12 |
| `monitor` | 3 | 3 | linha estranha, valor parcial, listas baixadas duas vezes |
| `perdidos` | 1 | 1 | perda de outra pessoa nos seus números |
| `lote` | 1 | 0 | já fazia certo |
| `lote-janela` | 13 | 12 | lotes conferidos um por um |
| `crm-doente` | 17 | 17 | recusa, queda, espera e sessão |
| `leitura` | 21 | 21 | leitura, avisos e pagamentos |
| `atendimento` | 1 | 1 | Assistente aberto à mão com o computador ocupado |
| `ensaio` | 3 | não se aplica | a ferramenta é nova |

Reprovar nem sempre é defeito: alguns só procuram um aviso que é novo. Por isso, para dizer que um problema já existia, olhei à parte o que a versão publicada mostrou na tela e gravou no CRM fictício. O resultado está na linha Evidência de cada problema, em [PROBLEMAS.md](PROBLEMAS.md).

## O que falhou na rodada final e o que era

**"Abrir WhatsApp ou Assistente à mão não é recolhido de novo".** O Assistente aberto à mão foi fechado sozinho uma vez, com quatro processos de teste ocupando o computador. Não era o teste: era um defeito antigo do programa, desde a 0.8.14.0 (P74). Corrigido, e um cenário novo ocupa o computador de propósito para provar.

Na rodada completa anterior, sobre o commit `c1c05bf`, 2 de 469 tinham falhado, por defeito do próprio teste:

1. **"Vencidos: responsável pelo card ou pela tag…"** O teste contava os pedidos depois de uma falha de rede e esperava um só. Agora são dois, de propósito: a segunda pergunta descobre se a sessão caiu (P47). O teste passou a separar as duas.
2. **"Sem comprovação do CRM, não repete nem abre outro card".** O aviso aparece perto de 68 segundos depois, e o teste só esperava 65. Já falhava antes desta auditoria. O limite do teste foi para 90 segundos. O que ele confere não mudou: não repetir e não abrir outro card.

Os dois passaram na rodada final sem nenhum ajuste a mais.

## Falhas durante o trabalho

- Ao tirar o redesenho constante da faixa, um cenário de `atendimento` acusou que um aviso tinha sumido (P29). Era defeito meu, corrigido.
- Os 5 cenários do segundo ciclo em `lote-janela` e os 14 em `leitura` foram escritos antes ou junto da correção e reprovavam a versão da primeira auditoria.
- Dos 5 cenários de `leitura` criados no ensaio, 4 reprovavam a versão anterior. O quinto, sobre a falha do segundo funil, já passava: ficou para garantir que a mudança não estragasse isso.
- Um desses 5 falhou por um motivo que eu não esperava: a troca de funil logo ao abrir era desfeita. Era outro defeito antigo do programa (P73), corrigido.
- No fim do ensaio, a conferência acusou uma chave mudada nos dados do Gerenciador. Era outra aba do CRM do Caio, com a versão em uso, anotando a hora de uma consulta lenta. A ferramenta passou a dizer qual chave mudou.
- Ao juntar a evidência de cada problema, três descrições minhas estavam erradas ou incompletas e foram acertadas: quais leituras não tinham limite de tempo (P06), o que acontecia quando o CRM não marcava o próximo contato (P33) e onde nasceu o P37.

## Além das suítes

| O quê | Resultado |
|---|---|
| 27 roteiros dos dois revisores independentes, repetidos na versão final | os defeitos apontados não acontecem mais |
| Cerca de 7.500 gravações simuladas em 32 rodadas, com três abas e falhas de todo tipo | nenhuma perdida, repetida ou dada como gravada sem estar |
| 8 cliques duplos seguidos | publicada: 4 gravaram em dois clientes; final: nenhum |
| 40 cliques com a leitura falhando, duas rodadas | publicada: 13 e 14 se perderam; final: nenhum |
| 8 horas com a página aberta e 60 gravações seguidas | sem acúmulo de memória e sem perder velocidade |
| Lote de 20 com a aba escondida atrás de outra, em Chrome de verdade | 24,0 segundos, igual à aba da frente |
| Atualizar da 0.11.1.1 no meio de um lote de 8, com um atendimento em Para conferir | os 8 gravados uma vez cada; o que estava para conferir continua lá, e Tentar de novo faz só o que faltava |
| Voltar para a 0.11.1.1 com a fila vazia | a cadência e os dados continuam certos |
| Voltar para a 0.11.1.1 com gravação na fila | a versão antiga não mostra o que ficou esperando; ao ligar a 0.12 de novo, tudo é gravado |

## Conferido no CRM real

Só com leitura, em 24/12/2026, sem gravar nada.

**Durante o reconhecimento:**

- tamanho e tempo das respostas de cada rota de leitura;
- leitura leve igual à antiga em 6 de 6 cards;
- data da última mudança na lista igual à da rota lenta em 157 de 157 cards;
- doze históricos pedidos juntos levam o mesmo que em fila;
- as consultas que o CRM repete sozinho e quanto demoram;
- os campos que o botão Registrar envia, lidos no código das telas do CRM.

**No ensaio, com a versão nova rodando no Chrome do Caio e o envio desligado:**

| O quê | Resultado |
|---|---|
| Abrir, F5 e segunda aba, nos dois funis, com 318 cards | leu tudo, sem erro, 5 vezes no Comercial e 2 em Renovações na versão final. Tempos em [DESEMPENHO.md](DESEMPENHO.md) |
| As quatro abas da janela | abriram com os dados reais |
| Abrir card e ver os botões, nos dois funis | certo |
| Meu dia do painel antigo | certo |
| Importar perdas antigas | leu 21, separou 1 repetida, e Parar funcionou |
| Ler histórico do CRM em Desempenho | 10 cards, 38 acontecimentos |
| Não respondeu, até o ponto de envio | pedido montado com os campos esperados |
| Reagendar em lote, até o ponto de envio | 13 marcados: 12 prontos e 1 de fora, com o motivo "tem mais de um compromisso aberto" |
| Mudar etapa e perder, até o ponto de envio | pedidos montados com os campos esperados |
| Alguma coisa saiu do navegador? | não: as duas travas do ensaio não deixaram passar nenhuma gravação |
| Dados do Caio no navegador | iguais no fim, fora uma marca de hora que outra aba dele escreveu |

O ensaio prova a leitura e a montagem do pedido. **Não prova que o CRM aceita a gravação.**

## Não executados

| O quê | Por quê |
|---|---|
| Concluir o compromisso anterior, mudar etapa e perder no CRM real | em 27/12 foram liberados só entrar na cadência, tag e reagendar, e os 14 deram certo ([DESEMPENHO.md](DESEMPENHO.md#primeiras-gravações-reais-27122026)) |
| Login real do Paulo | só simulado |
| Celular, Firefox e Safari | o uso é no Chrome do computador |

## Cobertura

Não há medição automática de linhas cobertas. A cobertura foi feita por função: as 49 do [inventário](INVENTARIO.md) têm pelo menos uma suíte que passa por elas, e a pergunta 11 de cada uma diz qual. As regras de decisão (datas, cadência, leitura das respostas do CRM, conferência dos lotes) têm testes próprios em `unit`.
