# Continuidade: por onde retomar

Para quem abrir este projeto sem ter visto as conversas anteriores. Situação em 27/12/2026.

## Onde o projeto está

| | |
|---|---|
| Em uso | 0.12.0.1, na `main`, publicada em 27/12/2026 ([PR 86](https://github.com/kazeeki-byte/Skdhsk/pull/86)) |
| Em seguida | 0.12.1.0, mantém a seleção depois do lote e unifica os nomes dos motivos de perda. Vale quando entrar na `main` |
| Depois | 0.13.0.0, Resultados com vendas, perdas e tentativas lidas do CRM. Vale quando entrar na `main` |
| Versão anterior | 0.11.1.1 (commit `8901374`) |
| O que já foi visto no CRM real | a leitura inteira, sem erro, e, em 27/12, 14 gravações certas: entrar na cadência (1), tag (1) e reagendar em lote (12) |
| O que falta | conferir a primeira gravação real de cada tipo, pelo roteiro da parte J do [relatório final](RELATORIO-FINAL.md) |
| Depois disso | escolher no [roadmap](../ROADMAP.md). A sugestão é o item 1, aviso de lead novo. Nada foi começado. |

## O que é

Um userscript do Tampermonkey sobre o Kanban do CRM SPHubs (Perfex com o módulo `crm_kanban360`). É usado todos os dias por um vendedor só, nos funis Comercial (1) e Renovações (2), no Chrome, com várias abas e dois monitores. As decisões de produto são do Caio. O CRM é de outra equipe: não dá para mexer no servidor dele nem depender dela.

## Regras que não mudam

1. **Publicar só com o "pode publicar" do Caio.** Mesclar na `main` é publicar: o Tampermonkey de todos se atualiza sozinho.
2. **Nenhuma gravação no CRM real sem autorização expressa.** Leitura pode. Não mexer em card de cliente para fazer teste.
3. **Sem servidor, sem custo, sem dado de cliente fora do navegador.** O repositório é público: nada de nome, telefone ou documento em teste, texto ou print.
4. **Nunca dizer que gravou sem prova do CRM.** Na dúvida, reler.
5. **O CRM atende um pedido por vez.** Pedir pouco, pedir leve, não pedir duas vezes.
6. Recurso novo, regra comercial e mudança de aparência são decisão do Caio. Decisão técnica de rotina, não.

## Forma de trabalho combinada

- Respostas em português simples, sem jargão: o que foi achado, por que acontecia, o que mudou, o que falta e se depende do Caio.
- Poucas versões e poucas mensagens. Pergunta só quando a resposta muda o caminho.
- Já decidido, não propor de novo: encerrar a atividade vencida no lote de perdidos; dois registros quando o canal muda; campo "Máximo por dia"; campo "Me conte o que aconteceu".

## Como mudar alguma coisa

1. Ler [ARCHITECTURE.md](../ARCHITECTURE.md) e a função no [inventário](INVENTARIO.md).
2. Editar o pedaço em `src/`. Nunca o `.user.js`.
3. `node tools/montar.cjs`, depois `node tests/unit.cjs` e `node tests/trafego.cjs`.
4. Rodar as suítes da parte mexida ([tests/README.md](../../tests/README.md)). Para um defeito, escrever primeiro o cenário que falha.
5. Subir a versão nos dois lugares: `src/00-cabecalho.user.js` e `VERSION` em `src/core/10-configuracao-e-falhas.js`. Escrever a entrada em [HISTORICO-VERSOES.md](../HISTORICO-VERSOES.md).
6. Antes de publicar, rodar todas as suítes uma vez.
7. Se a mudança mexe em leitura ou em tela, ensaiar no CRM real com `tools/ensaio-crm.js`, com o Caio sabendo. Ele lê de verdade e não grava nada. O passo a passo está no começo do arquivo. Foi assim que apareceram os 14 segundos de espera que a simulação não mostrou.

## Armadilhas conhecidas

- O CRM estraga `String.prototype.matchAll`. Usar `reAll`.
- Trocar o canal do atendimento no formulário do CRM desliga o "próximo passo". Só importa para a reserva pelo formulário.
- `updated_at` do card muda com contato, compromisso, etapa e responsável. **Não muda com tag.**
- `cards-status` só devolve cards de quem está logado.
- O histórico traz o compromisso vencido como `overdue`, não `pending`.
- `kanban/data` entrega no máximo 100 cards por etapa, mesmo pedindo mais. O resto vem de `stage_cards`.
- O CRM faz as próprias consultas ao abrir o Kanban, de 1 a 4,5 segundos cada, e o Gerenciador espera a vez. Tempo medido só na simulação engana.
- Perder um card cancela a tarefa futura, mas não a vencida.
- `SPHUBS=arquivo` troca a versão testada só nas suítes que usam `crm-ficticio.cjs`. As outras (`atendimento`, `janela`, `monitor`, `perdidos`, `lote`, `saneamento`, `filtrar`, `usuario`) testam sempre o arquivo do repositório, mesmo com `SPHUBS=`. Para outra versão, copie `tests/` para uma pasta que tenha o outro `sphubs-gerenciador.user.js` ao lado.
- Duas interfaces convivem. A nova usa `jnRun`, `jnRead` e `ifV`; a antiga usa `busy`, `scanning` e `journal`. Uma respeita a outra pela trava `sphubs-execution-v040`.

## O que ainda não se sabe

- O conteúdo completo das respostas de adiar, perder, tag, responsável e etapa. O programa relê o card por causa disso.
- Como o CRM real responde quando a sessão acaba por inatividade: 401, 419 ou desvio. Os três são reconhecidos.
- Se concluir o compromisso anterior, mudar etapa e perder funcionam no CRM real como na simulação. O envio direto do atendimento foi aceito em 27/12, num cliente sem compromisso.

## Os documentos

| Documento | Para quê |
|---|---|
| [RELATORIO-FINAL.md](RELATORIO-FINAL.md) | visão geral da auditoria |
| [ACOMPANHAMENTO.md](ACOMPANHAMENTO.md) | fases, decisões e hipóteses |
| [INVENTARIO.md](INVENTARIO.md) | as 49 funções |
| [PROBLEMAS.md](PROBLEMAS.md) | os 74 problemas |
| [DESEMPENHO.md](DESEMPENHO.md) | medições das três versões, em simulação e no CRM real |
| [TESTES.md](TESTES.md) | cobertura e resultados |
| [AUDITORIA-1.md](AUDITORIA-1.md) e [AUDITORIA-2.md](AUDITORIA-2.md) | os dois ciclos |
| [LIMITACOES.md](LIMITACOES.md) | limites e pendências |
| [ARCHITECTURE.md](../ARCHITECTURE.md) | como o programa funciona |
| [ROADMAP.md](../ROADMAP.md) | o que vem depois |
| [COMMERCIAL_EVENTS.md](../COMMERCIAL_EVENTS.md), [LOSS_REASONS.md](../LOSS_REASONS.md), [PERFORMANCE_FUNNEL.md](../PERFORMANCE_FUNNEL.md) | regras do histórico comercial, das perdas e do desempenho |
