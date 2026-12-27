> **Arquivado em 25/12/2026.** Auditoria da 0.9, guardada como histórico. A atual está em [auditoria-2026-12](../auditoria-2026-12/RELATORIO-FINAL.md).

# Auditoria pós 0.9.0.0 · conferência no código

Base conferida: `main` em 6b73a57 (v0.9.0.0, PR 46). Não houve alterações depois da 0.9.0.0.
Legenda: **confirmado no código** · **confirmado em teste automatizado** · **inferido pelo código** · **pendente no CRM real**.

## Contagens da auditoria (3.3)

| Item | Auditoria | Medido na 0.9.0.0 | Observação |
|---|---|---|---|
| Tamanho | ~640 KB | 640.059 bytes | confere |
| Linhas | 6.185 | 6.185 | confere (linhas muito longas: a contagem de linhas subestima o tamanho real das funções) |
| Funções | 510 | 576 declarações `function` | a diferença vem de funções aninhadas e `async function` |
| `137` | 36 | 41 literais `'137'` + 1 comentário | 0.9.1.0: viraram `ME_ID` (nenhuma conferência removida). Cuidado: em `SAN_OWNERS` e `SAN_OWNER_TAG` o 137 é chave de objeto e precisa ser `{[ME_ID]:…}`; a suíte pegou isso |
| `catch{}` vazios | 91 | 91 | ver tabela abaixo |
| Testes | 107 | 106 `test(` em `tests/atendimento.cjs` | 0.9.1.0 acrescenta 3 de navegador e 16 rápidos em `tests/unit.cjs` |

## 3.5 Sentinela · **confirmado**

`sentinel.missing` guarda objetos; `missing.join('|')` vira `[object Object]|…`. Quando um encaixe volta na mesma conferência em que outro se confirma ausente (a quantidade não muda), a 0.9.0.0 não notava a troca: o aviso amarelo do card e o mini continuavam com o encaixe antigo até outro evento redesenhar a faixa. O painel Diagnóstico não era afetado (redesenha a cada 4 s quando aberto).

Correção 0.9.1.0: identificador estável `onde:rótulo`, assinatura ordenada, regra pura `sentinelStep` (sem DOM) testada nos 12 cenários pedidos e mais 4 (`tests/unit.cjs`, teste 6c reproduz o caso da 0.9.0.0).

Revisão complementar:
- **Frequência:** 4 s; cada volta faz ~12 `querySelector`. Custo desprezível. **Mudou:** com a aba em segundo plano a volta é pulada (antes rodava, com o navegador já limitando o intervalo).
- **Consultas ao servidor:** nenhuma. Continua passiva.
- **Bloqueio:** nenhum. A Sentinela só avisa; quem bloqueia uma gravação continua sendo a conferência de cada operação.
- **Seletores globais:** encaixes do card procuram primeiro dentro da Central e depois na página. Um elemento antigo escondido fora da Central pode esconder uma ausência (falso negativo). Mantido: as conferências de cada operação usam o card exato (`verifyDrawer`). Rever na 0.9.2 se algum caso real aparecer.
- **Card atual:** a contagem recomeça a cada troca de card (3 s de espera), e uma ausência do card anterior não passa para o seguinte (teste 9).
- **Recuperação:** um encaixe que volta sai do aviso na conferência seguinte (teste 3 e 12).

## 3.6 Contrato · **confirmado** (com uma divergência)

- A chave do cache é só o ID do card. **Confirmado:** se o contrato vinculado mudasse no mesmo card, a leitura antiga valia até 15 min. 0.9.1.0: com a Central aberta, se o contrato vinculado na Central for outro, relê (sem consulta extra quando não mudou).
- Uma releitura com erro substituía a leitura anterior. 0.9.1.0: a leitura anterior continua à vista, com borda tracejada, e o motivo fica no título.
- Horário da consulta, idade ("há 8 min"), ↻ e "Tentar de novo" implementados. O ↻ fica desativado durante a leitura; um segundo pedido devolve a leitura em andamento.
- Resposta de um card anterior aparecer no atual: **não confirmado**. Cada leitura fica guardada pelo ID do card e o selo é desenhado pelo card aberto.
- **Divergência:** "preservar a validação atualizada antes de Ganho" já é independente do selo. `Conferir Ganho` lê contratos e faturas pelo financeiro (`readFinancialJSON`/`payTable`) e nunca usa `ctrInfo`. Nada mudou ali.
- Invalidação após assinatura ou pagamento: não há evento do CRM conhecido para isso. Fica pelo ↻ e pela troca de contrato. **Pendente no CRM real:** descobrir se a Central dispara algum evento ao assinar.

## 3.7 Confirmação de compromissos · **parcialmente confirmado**

| Caminho | Fonte de confirmação hoje | Vários pendentes |
|---|---|---|
| Registrar com agendamento (`runOne`, `followRegister`) | histórico do card: atividade nova que não existia antes (`preexistingKeys`), mesma data e hora, sua, ID inédito (`exactNew`), conclusão da antiga (`completedTaskProof`) | **bloqueado antes de gravar**: exige 1 pendente (`open.length!==1` → "Atividade ambígua") e confere 1 pendente depois |
| Recuperação na mesma sessão (`confirmReturn`, `reviewReturn`) | histórico + `next_activity` do GET da Central, com o ID da atividade achada no histórico | só funciona com 1 pendente; com outro compromisso anterior não confirma, mantém a pendência e pede conferência manual |
| Reagendar (`rescheduleRun`) | eventos nativos correlacionados ao POST + histórico + cabeçalho | 1 pendente: confirma. **Várias (botão único da 0.8.11.0):** a prova exige que a próxima ação do cabeçalho seja o novo prazo e que haja 1 pendente. Se o reagendado passa para depois de outro compromisso, termina como "Prova do histórico insuficiente", mesmo salvo |
| Incluir na cadência / avançar tentativa | usa os caminhos acima (registrar ou reagendar) | igual aos de cima |

Conclusão: o cenário da auditoria (criar para daqui a 5 dias com outro para amanhã) **não acontece na criação**, porque o Gerenciador recusa criar com outro pendente. Ele **acontece no Reagendar com várias atividades**, e o efeito é conservador: nunca confirma uma atividade errada, nunca repete, mas deixa uma pendência que não precisava. Não foi encontrado caminho que conclua falha só porque a próxima atividade é outra.

**Teste no CRM real (20/12/2026, autorizado pelo Caio, card 1848 de Renovações):** com o compromisso 4271 (21/12 09:00) pendente, foi criado o 4483 (22/12 09:00) por Registrar nota, reagendado para 09:10 e depois concluído. O card terminou como estava.

- `save_interaction` devolve `activity_id` e `activity` (a atividade nova) separados de `next_activity` (a mais cedo). É a evidência nº 1 do plano para criação.
- `postpone_activity` devolve `activity_id` (a reagendada), sem o novo prazo, e `next_activity` = a mais cedo.
- O evento `crm360:opportunity:next-step-saved` traz sempre a próxima ação do card, não a atividade tocada.
- O histórico da tela não mostra a atividade nova enquanto a Central não é recarregada (atualização parcial da interface).
- O GET da Central (`opportunity_center/load`) traz em `timeline.items` cada atividade com `activity_id`, `opportunity_id`, `owner_id`, `status`, `completed_at` e `due_at`. É a evidência nº 2/3 do plano.

**0.9.1.1:** no Reagendar com várias atividades, quando a prova normal falha, o Gerenciador aceita a resposta do POST com a mesma atividade e faz uma leitura do GET: confirma só se a atividade reagendada estiver pendente, sua, no card certo e no novo prazo, e a próxima ação for outra pendente anterior (`activityItemProof`, `otherHeaderProof`, testes em `tests/unit.cjs`). Qualquer outra resposta mantém a pendência como antes. Nunca repete a gravação. Ainda não testado pelo próprio Gerenciador no CRM real: confirmar no primeiro uso.

## 3.4 Falhas silenciosas · 91 `catch{}` classificados

| Grupo | Ocorrências (ordem no arquivo) | Categoria | Decisão |
|---|---|---|---|
| Gravar a fila/registro local depois de um erro (`persistJournal`, `sanPersist`) | 19, 21, 22, 23, 44, 45, 50, 52, 60, 63, 70, 72 | A · crítica | **Registram falha** desde a 0.9.1.0. A falha real de armazenamento já era tratada: `persistChecked` liga o modo só leitura e o banner. O que ficava escondido era a fila sem trava de execução |
| Resultados da cadência (registro de 400 dias) | 77, 78 | B · operacional | **Registram falha** |
| Ganchos do CRM (Reagendar confere data, limpeza do card, requisições da Central) | 46, 88, 89, 90, 91 | B · operacional | **Registram falha** |
| Cliente da linha de contrato na análise de renovações | 84 | B · operacional | **Registra falha** |
| Rastreio nativo e Shadow Mode (só diagnóstico; sem rastreio a prova fica insuficiente, nunca confirmada) | 4, 10–18, 20, 58, 59, 61, 62, 66, 67, 68, 69 | C · diagnóstico | mantidos |
| Cancelar XHR, desligar ouvintes em `finally` | 47, 48, 49, 55, 56, 57 | C | mantidos |
| Redesenhos depois de uma operação (`quickSync`, `scan`, `sanRender`, `dayRender`, mini, selos) | 25–28, 30–33, 38–40, 42, 43, 51, 53, 64, 73, 76, 86, 87 | C · visual | mantidos; 30 e 32 da Sentinela passaram a registrar |
| Preferências, contadores de tráfego, posição do botão, chaves antigas do Drive | 3, 5–8, 24, 54, 74, 81–83 | C · opcional | mantidos |
| Leitura tolerante (URL inválida, dado do card já carregado, callback do selo, pré-leitura do próximo, histórico da cadência, agenda) | 34–37, 41, 65, 71, 79, 80, 85 | C / B leve | mantidos: o caminho seguinte já trata a ausência |
| Áudio do Agenda360, observador global | 1, 2, 9 | C | mantidos |
| Sentinela: seletor com erro | 29 | — | agora conta como ausente (era o mesmo efeito) |

Registro central (`fault`): data, versão, módulo, operação, etapa, categoria, código técnico (`issueCode`), recuperável, estado, contagem de repetições. Até 60 tipos, deduplicado por módulo/operação/etapa/código, gravação no navegador no máximo a cada 5 s (`sphubs-falhas-v1`). O texto perde números, aspas e trechos longos. Vai no diagnóstico único (`faults`, 30 mais recentes) e aparece como uma linha em Ajustes → Diagnóstico. Não muda nenhuma mensagem nem fluxo de gravação.

## O que fica para as próximas versões

Ver `docs/ROADMAP.md`.
