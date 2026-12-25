# Primeira auditoria: fechamento

Relatório intermediário, feito em 24/12/2026 antes de começar a segunda auditoria. Os números de desempenho desta página são os desse momento. Os finais estão em [DESEMPENHO.md](DESEMPENHO.md).

## 1. Versão de origem

0.11.1.1, `main` em `8901374` (PR 84), a que está publicada.

## 2. Versão resultante

0.12.0.0 no branch `claude/project-thread-nw8n45`, commit `996cc15` (o código do programa é o mesmo do `2d5a909`, que a segunda auditoria recebeu). Não publicada.

## 3. Áreas examinadas

Os 38 pedaços de `src/` da época, os testes, a montagem, a conferência automática do GitHub e a documentação. No CRM real, só leitura: rotas, tamanhos e tempos das respostas, a data de mudança dos cards, as consultas que o CRM repete sozinho e o código das telas dele que mostra o que cada botão envia.

Não examinado: o login do Paulo, o celular e as respostas completas de adiar, perder, tag, responsável e etapa.

## 4. Problemas encontrados

39, do P01 ao P39 em [PROBLEMAS.md](PROBLEMAS.md): 12 de gravidade alta, 21 média e 6 baixa. Quatro deles (P29, P30, P31 e P37) foram criados durante a própria correção e acertados antes do fechamento.

## 5. Causas principais

- **O programa não sabia quanto o CRM demora.** O limite de lentidão era 2 segundos, e a consulta que o próprio CRM repete a cada 30 segundos leva de 2,3 a 3,9. O modo lento ficava ligado quase sempre.
- **Faltava conhecer os pedidos do CRM.** Para registrar um atendimento, o programa abria uma cópia escondida da página inteira.
- **Cada parte lia por conta própria.** Card, lista, histórico e pagamentos eram pedidos de novo a cada abertura e em cada aba.
- **As abas dividiam uma lista só.** Duas abas gravando ao mesmo tempo podiam apagar o pedido uma da outra.
- **O programa reagia às próprias mudanças na tela**, redesenhando sem parar.

## 6. Correções

Fila com um registro por pedido; troca de aba quando a que grava é fechada; queda de internet sem perder o lote; recusa mostrada na hora; etapas lidas do CRM; fatura estranha fora da lista em vez de derrubar tudo; fatura parcial pelo valor que falta; perda de outra pessoa fora dos seus números; código do erro preservado no diagnóstico. Lista completa em [PROBLEMAS.md](PROBLEMAS.md).

## 7. Otimizações

| | Antes | Depois |
|---|---|---|
| Registrar um atendimento | 10 pedidos | 3 |
| Reagendar 20 de uma vez | 100 pedidos | 42 |
| F5 | 7 pedidos | 4 |
| Segunda aba | 7 pedidos | 1 |
| Leitura de um card | 70 a 117 KB | 10 a 29 KB |

## 8. Alterações na arquitetura

- Todo pedido ao CRM passa por um arquivo só (`src/core/14`), com limite de tempo.
- Uma aba lê a carteira e passa para as outras (`src/janela/93`).
- Uma trava para cada assunto: leitura, gravação, fila, carteira e pagamentos.
- Histórico guardado por card, com a data da última mudança.
- O histórico de versões saiu do arquivo que o navegador carrega.

Descrição atual em [ARCHITECTURE.md](../ARCHITECTURE.md).

## 9. Testes

Suítes curtas e longa aprovadas nesse fechamento, contra o CRM fictício. Novas nesta fase: `trafego`, `abas`, `lote-janela` e as medições `medir` e `medir-cpu`. Quatro cenários antigos que procuravam botões retirados viraram três da tela atual. Resultado da rodada final em [TESTES.md](TESTES.md).

## 10. Comparação de desempenho

Coluna "1ª auditoria" em [DESEMPENHO.md](DESEMPENHO.md).

## 11. Limitações

- O CRM atende um pedido por vez para cada login. Pedir em paralelo não acelera (medido).
- O programa só trabalha com o Kanban aberto no navegador.
- Os dados guardados ficam neste navegador.

## 12. Pendências de validação real

- Nenhuma gravação da 0.12 foi feita no CRM real. O envio direto nunca foi usado por nós lá.
- Não conhecemos o conteúdo completo das respostas de adiar, perder, tag, responsável e etapa. Quando a resposta vem incompleta, o programa relê o card.

## 13. Questões abertas que a segunda auditoria recebeu

- O lote conferido em bloco pode gravar por cima de algo mudado no meio? **Podia.** Ver P41.
- O que acontece quando o CRM recusa, cai ou encerra a sessão no meio de um lote? Ver P42, P43 e P47.
- A troca de dados entre abas mostra algo velho? Ver P56 e P64.
- As datas da cadência estão certas em feriados e na virada do ano? Ver P68.
