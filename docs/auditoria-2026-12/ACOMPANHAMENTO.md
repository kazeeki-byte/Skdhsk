# Acompanhamento da auditoria integral (dezembro de 2026)

Registro do andamento. Para retomar o projeto, comece por [CONTINUIDADE.md](CONTINUIDADE.md).

- **Objetivo:** deixar o que já existe estável, rápido e fácil de manter, em dois ciclos de auditoria, e só depois propor um novo roadmap. Pedido do Caio em 24/12/2026, 11h30.
- **Versão de origem:** 0.11.1.1 (`main` em `8901374`, PR 84).
- **Estado atual:** 0.12.0.0 pronta no branch `claude/project-thread-nw8n45` ([PR 85](https://github.com/kazeeki-byte/Skdhsk/pull/85), em rascunho). **Não publicada.**
- **Fase em execução:** nenhuma. As 13 fases e o ensaio no CRM real terminaram; falta o teste com gravação no CRM real e a publicação, que dependem do Caio.

## Estado das fases

| Fase | Estado |
|---|---|
| 1 Reconhecimento | concluída |
| 2 Funcionamento real do CRM | concluída, só leitura |
| 3 Auditoria do código | concluída nos dois ciclos |
| 4 Inventário das funções | concluído, 49 funções ([INVENTARIO.md](INVENTARIO.md)) |
| 5 Jornadas e 6 Medições | concluídas nas três versões; leitura medida também no CRM real ([DESEMPENHO.md](DESEMPENHO.md)) |
| 7 Correções e otimizações | concluídas ([PROBLEMAS.md](PROBLEMAS.md)) |
| 8 Testes | 482 cenários aprovados, em simulação ([TESTES.md](TESTES.md)) |
| 9 Fechamento da 1ª auditoria | concluído em 24/12 ([AUDITORIA-1.md](AUDITORIA-1.md)) |
| 10 2ª auditoria independente | concluída em 25/12 ([AUDITORIA-2.md](AUDITORIA-2.md)) |
| 11 e 12 Conclusão e relatório final | concluídas ([RELATORIO-FINAL.md](RELATORIO-FINAL.md)) |
| Ensaio no CRM real, só leitura | concluído em 24/12, 23h55; 4 problemas a mais, corrigidos (P71 a P74) |
| 13 Novo roadmap | concluído, 13 propostas, nenhuma começada ([ROADMAP.md](../ROADMAP.md)) |

## Áreas examinadas

Todos os 40 pedaços de `src/`, os testes, a montagem, a conferência do GitHub e a documentação. No CRM real, só leitura: rotas de leitura, tamanho e tempo das respostas, marca de mudança dos cards, consultas automáticas, e o código das telas do CRM que mostra o que cada botão envia. Depois, a 0.12 inteira rodando no Chrome do Caio com o envio de gravações desligado: as quatro abas, os botões do card, os lotes até o ponto de envio e as leituras do painel antigo.

## Áreas não examinadas

- O CRM no login do Paulo.
- As respostas completas de adiar, perder, tag, responsável e etapa: nunca vimos o conteúdo delas.
- O celular.
- Qualquer gravação da 0.12 no CRM real.

## Problemas e alterações

74 problemas, todos corrigidos, com impacto, causa, evidência, solução e validação em [PROBLEMAS.md](PROBLEMAS.md). O que mudou no programa está em [HISTORICO-VERSOES.md](../HISTORICO-VERSOES.md), e a estrutura resultante, em [ARCHITECTURE.md](../ARCHITECTURE.md).

## Decisões técnicas

1. Gravar pelo mesmo pedido do botão Registrar, com o formulário escondido só de reserva.
2. Usar a data da última mudança que a lista do Kanban já traz, no lugar da rota lenta.
3. Um registro por pedido de gravação, e travas separadas por assunto entre abas.
4. Manter um pedido por vez. O servidor atende assim; pedir junto não acelera.
5. Conferir o lote em bloco, com validade de 15 segundos. Eram 60; mudou na 2ª auditoria (P41).
6. Só desligar o envio direto depois de 3 cards recusados. Era 1; mudou na 2ª auditoria (P50).
7. Com o CRM fora do ar, a fila inteira espera. Nenhum card leva a culpa sozinho.
8. Manter o painel antigo. Retirar é decisão do Caio.
9. Nenhuma mudança na aparência nem nas regras comerciais.
10. Mostrar primeiro o funil da tela, inteiro. Nunca uma etapa pela metade, mesmo que Renovações demore 10 segundos: lista incompleta sem aviso é pior do que esperar.
11. Os pagamentos esperam a leitura dos clientes, no máximo 2 minutos.
12. O ensaio no CRM real roda num quadro com dados separados, com duas travas contra gravação. A ferramenta ficou em `tools/ensaio-crm.js`.

## Hipóteses que não se confirmaram

- "Pedir vários cards ao mesmo tempo acelera": não. Doze históricos juntos levam 3,5 segundos, o mesmo que em sequência.
- "A rota leve é mais rápida": o tempo é igual; o ganho é em tamanho e em pedidos a menos.
- "Os 4 testes de vencidos apontam um defeito": não. Procuravam botões retirados.
- "O lote anda mais devagar com a aba escondida": não. 24 segundos dos dois jeitos, em Chrome de verdade.
- "A página acumula memória durante o dia": não, em 8 horas simuladas.
- "Se está rápido na simulação, está rápido no CRM": não. A lista do dia aparecia em 3,4 segundos na simulação e em 10,4 no CRM real. O CRM real tem mais cards e mais consultas próprias.

## Hipóteses em aberto

- O CRM real aceita o envio direto do atendimento. Tudo indica que sim, porque os campos são os do botão, mas só uma gravação real prova.
- As respostas de adiar, perder e etapa trazem o card inteiro. Se trouxerem, sobra uma leitura por card para economizar.

## Pendências e dependências

Todas em [LIMITACOES.md](LIMITACOES.md). As que dependem do Caio:

- testar com poucos clientes reais, pelo roteiro da parte J do [relatório final](RELATORIO-FINAL.md);
- o "pode publicar";
- dizer se Carnaval e Corpus Christi contam como feriado.

## Próximas ações

1. Teste do Caio com gravação real.
2. Corrigir o que esse teste mostrar.
3. Publicar com o "pode publicar".
4. Uma semana de uso, olhando o diagnóstico.
5. Escolher o primeiro item do roadmap.
