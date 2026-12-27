# Segunda auditoria: revisão independente

Feita em 24 e 25/12/2026 sobre o resultado da primeira (commit `2d5a909`), como se fosse o sistema de outra pessoa.

**O que veio depois:** esta página descreve a segunda auditoria como ela terminou. Em seguida a versão rodou no CRM real, só com leitura, e apareceram mais 4 problemas (P71 a P74), que nenhuma das duas auditorias viu. Os números finais estão no [relatório final](RELATORIO-FINAL.md).

## Como foi feita

1. **Dois revisores independentes** receberam o código e o pedido de tentar quebrar o sistema, sem as minhas conclusões. Um ficou com gravação, várias abas e tráfego. O outro, com leitura, telas, pagamentos e dados guardados. Cada achado precisava de uma reprodução que rodasse, não só de opinião. São 27 roteiros de prova.
2. **Eu li de novo as partes que eles não cobriram:** contratos, ganho, renovações, filtros, painel antigo, desempenho e ajustes. Nenhum defeito novo nelas.
3. **Cada achado foi conferido por mim** antes de mexer em qualquer coisa, corrigido, e ganhou um teste que reprova a versão anterior.
4. **As provas dos revisores foram repetidas** na versão corrigida.
5. **Tudo foi medido de novo**, nas mesmas condições.

## O que apareceu

30 pontos, mais 5 suspeitas menores:

| Gravidade | Gravação, abas e tráfego | Leitura, telas e dados | Total |
|---|---|---|---|
| Crítica | 1 | 1 | 2 |
| Alta | 2 | 1 | 3 |
| Média | 7 | 8 | 15 |
| Baixa | 5 | 5 | 10 |

Os dois críticos:

- **Clique duplo gravava também no cliente seguinte (P40).** Já acontece na versão publicada.
- **O lote gravava por cima de uma mudança recente (P41).** Foi criado por mim na primeira auditoria, ao conferir o lote em bloco. Nunca foi publicado.

A lista completa, com causa, evidência, solução e validação, está em [PROBLEMAS.md](PROBLEMAS.md), do P40 ao P70. Dos 31 problemas registrados, 25 já estavam na versão publicada e 6 nasceram na primeira auditoria.

## O que a primeira auditoria errou

- **Trocou segurança por velocidade no lote.** A conferência valia 60 segundos. Agora vale 15, e qualquer mudança no card cancela a conferência. O lote de 20 etapas ficou 2,5 segundos mais lento, e a diferença foi aceita.
- **Desligava o envio direto por qualquer recusa.** Uma recusa por causa de um card só devolvia tudo ao caminho lento.
- **Deixou passar o clique duplo**, que já existia e que os testes não procuravam, porque todos clicavam uma vez.
- **Consertou a leitura que falhava na abertura (P34) e não a releitura de 15 minutos (P55)**, que se repetia sem parar.

## O que foi corrigido

29 dos 30 pontos e 4 das 5 suspeitas. Ficaram como estão, por decisão:

- **Fazer outra ação durante os 6 segundos encerra o Desfazer do lote.** É a regra atual, e mudar é escolha do Caio.
- **Mudança feita por outra pessoa nos 15 segundos antes da gravação do lote** não é percebida na hora (parte do P41). Fechar essa janela exigiria reler cada card antes de gravar, o que dobraria o tempo do lote. A ação seguinte naquele card avisa.
- **A permissão de mudar etapa do primeiro card vale para o lote** (uma das 5 suspeitas). O CRM recusa os que não puderem, e a recusa já não prende a fila.

## Testes criados

| Suíte | Cenários novos |
|---|---|
| `crm-doente` | 15 |
| `leitura` | 14 |
| `lote-janela` | 5 |
| `interface` | 4 novos, 2 reescritos |
| `unit` | 2 |
| `trafego` | 1 |
| `lote` | 1 |

São 42 no total. Os 14 de `leitura` e os 5 de `lote-janela` reprovam a versão da primeira auditoria e aprovam a final.

Na conferência do registro de problemas entraram mais 4, para três problemas da primeira auditoria que só estavam conferidos pelo código: P10 (2 em `crm-doente`), P12 e P38 (2 em `leitura`). Os 4 reprovam a versão publicada.

## Desempenho depois das correções

Igual ao da primeira auditoria nas operações de um cliente e na leitura. Um pouco mais lento nos lotes, pelo motivo acima. Bem mais leve para o computador na primeira leitura: de 13,3 para 3,7 segundos de trabalho com 600 cards, porque os dados passaram a ser guardados juntos. Tabelas em [DESEMPENHO.md](DESEMPENHO.md).

## O que os revisores confirmaram

- Cerca de 7.500 gravações simuladas em 32 rodadas com falhas de todo tipo, sem perda, repetição ou confirmação falsa, quando ninguém mexe no mesmo card por fora.
- Conferência em bloco, ordem da fila, travas entre abas e mudança de etapa, tag e responsável estão corretas.
- Dias úteis, virada de ano e duas abas mexendo na cadência estão corretos.

## Limites desta auditoria

- Tudo em simulação. Nenhuma gravação foi feita no CRM real. A leitura no CRM real foi conferida depois, no ensaio.
- O CRM fictício responde como o real foi visto responder em leitura. Onde nunca vimos a resposta, ele responde incompleto, para obrigar o programa a conferir.
- O login do Paulo e o uso no celular não foram examinados.
