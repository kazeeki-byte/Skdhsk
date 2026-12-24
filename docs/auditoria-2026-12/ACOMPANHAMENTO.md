# Acompanhamento da auditoria integral (dezembro de 2026)

Documento vivo. Quem retomar o trabalho começa por aqui.

- **Objetivo:** deixar o que já existe estável, rápido e fácil de manter, em dois ciclos de auditoria, e só depois propor um novo roadmap. Pedido do Caio em 24/12/2026, 11h30.
- **Versão de origem:** 0.11.1.1 (`main` em 8901374, PR 84).
- **Versão em trabalho:** 0.12.0.0, no branch `claude/project-thread-nw8n45`. **Não publicada.**
- **Regras que valem durante todo o trabalho**
  - Nada de recurso novo nesta etapa. Ideias vão para o roadmap.
  - Só leitura no CRM real. Gravar em card de cliente só com autorização expressa do Caio.
  - Publicar (mesclar na `main`) só com o "pode publicar" do Caio.
  - Editar `src/`, montar com `node tools/montar.cjs`, nunca o `.user.js` direto.

## Estado das fases

| Fase | Estado |
|---|---|
| 1 Reconhecimento | concluída |
| 2 Funcionamento real do CRM | concluída, só leitura |
| 3 Auditoria do código | concluída no 1º ciclo |
| 4 Inventário das funções | concluído ([INVENTARIO.md](INVENTARIO.md)) |
| 5 Jornadas e 6 Medições | concluídas no 1º ciclo ([DESEMPENHO.md](DESEMPENHO.md)) |
| 7 Correções e otimizações | concluídas no 1º ciclo ([PROBLEMAS.md](PROBLEMAS.md)) |
| 8 Testes | suítes curtas e longa aprovadas; ver [AUDITORIA-1.md](AUDITORIA-1.md) |
| 9 Fechamento da 1ª auditoria | [AUDITORIA-1.md](AUDITORIA-1.md) |
| 10 2ª auditoria independente | não começou |
| 11 e 12 Conclusão e relatório final | não começou |
| 13 Novo roadmap | não começou |

## Áreas examinadas

Todos os 40 pedaços de `src/`, os testes, a montagem, a conferência do GitHub e a documentação. No CRM real, só leitura: rotas de leitura, tamanho e tempo das respostas, marca de mudança dos cards, consultas automáticas, e o código das telas do CRM que mostra o que cada botão envia.

**Não examinado:** o comportamento do CRM no login do Paulo; as respostas completas de adiar, perder, tag, responsável e etapa (nunca vimos o conteúdo delas); o celular.

## Decisões técnicas

1. Gravar pelo mesmo pedido do botão Registrar, com o formulário escondido só de reserva.
2. Usar a data da última mudança que a lista do Kanban já traz, no lugar da rota lenta.
3. Um registro por pedido de gravação, e travas separadas por assunto entre abas.
4. Manter um pedido por vez. O servidor atende assim; paralelizar não acelera.
5. Manter o painel antigo. Retirar é decisão do Caio.
6. Nenhuma mudança na aparência nem nas regras comerciais.

## Hipóteses que não se confirmaram

- "Pedir vários cards ao mesmo tempo acelera": não. Doze históricos juntos levam 3,5 segundos, o mesmo que em sequência.
- "A rota leve é mais rápida": o tempo é igual; o ganho é em tamanho e em pedidos a menos.
- "Os 4 testes de vencidos apontam um defeito": não. Procuravam botões retirados.

## Dependências do Caio

- Autorizar uma gravação real em poucos cards, para confirmar o envio direto.
- O "pode publicar".

## Próximas ações

Ver a última seção de [AUDITORIA-1.md](AUDITORIA-1.md) e, depois dela, [CONTINUIDADE.md](CONTINUIDADE.md).
