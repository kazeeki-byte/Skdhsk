> **Arquivado em 25/12/2026.** Notas de teste de cada versão até a 0.11.1.1. Como testar hoje está em [tests/README.md](../../tests/README.md). Parte dos roteiros abaixo fala de telas que mudaram.

# SPHubs 0.11.1.1 · Botões sem espera no card aberto em outra aba

O Caio viu, em 24/12/2026, o card de outra pessoa abrir em outra aba só com o Assumir; as ações vinham segundos depois, com o fim da leitura da carteira e do Kanban. Agora o card de outra pessoa usa os dados que ele mesmo traz, e o card próprio lê só o seu histórico, na frente da leitura geral. `interface.cjs` tem o cenário com o Kanban lento.

# SPHubs 0.11.1.0 · Data e hora antes de gravar, um cliente grava na hora

Pedidos do Caio em 24/12/2026.

- Fora da cadência, o botão do atendimento abre a data e a hora do próximo contato, sugeridas e editáveis. Voltar não grava. A sugestão fica em Ajustes → Data e hora do retorno.
- Os 6 s de Desfazer valem só para o lote. Um cliente só vai direto para a gravação.
- O quadro escondido da gravação barra os pedidos da página que não são do card (`JN_SKIP`). Medido no CRM real, só leitura: card pronto em 3,4 s antes e 1,7 s depois. A resposta do CRM ao salvar (`writeReply`) dispensa uma releitura; na dúvida, o histórico é relido.

**Não testado:** uma gravação real com este caminho.

# SPHubs 0.11.0 · Interface nova

`interface.cjs` abre a janela nova contra um CRM fictício e confere: próximo cliente e o que resolver, Não respondeu com Desfazer, marcar no Kanban e na lista, Reagendar (45 no mesmo dia), tag, responsável e etapa, Perdido com resposta perdida e recusada, renovações, cadência com a última tentativa, botões dentro do card, Atender um por um, Mover/Abrir/Recolher sem sair da tela, filtros com tempo no funil, Ajustes e volta ao painel antigo.

- `NODE_PATH=$(npm root -g) JQUERY_PATH=.../jquery.min.js node tests/interface.cjs`. `FILTRO=texto`, `PRINTS=pasta` e `PARTE=1/3` (um terço dos cenários, para rodar em paralelo).
- Os testes anteriores usam o painel antigo: gravam `sphubs-interface-v1` com `mode: antiga` antes de abrir.
# SPHubs 0.10.15.0 · Vários usuários

Pedido do Caio em 24/12/2026: o Gerenciador reconhece quem está logado e deixa de assumir que é sempre ele.

- O login vem de `app.user_id`, `crm360Config.staffId` e `crm360KanbanConfig.currentStaffId`. Os que existirem precisam concordar; se não, o Gerenciador não liga.
- Só liga para quem está em `USERS` (`src/core/09-usuario.js`): Caio (137) e Paulo (1). Para liberar outra pessoa, com o ok do Caio, acrescente uma linha. É uma trava de uso: as permissões continuam sendo as do CRM.
- "Eu (nome)", Assumir card, tag, transferências e mensagens prontas usam a pessoa logada.
- Os dados salvos do Caio continuam com os mesmos nomes. Os de outro usuário ganham o prefixo `sphubs-u<número>|`, e o histórico comercial fica em outro banco.
- Se o login mudar em outra aba, a gravação no card é recusada até recarregar.

Testes: `tests/usuario.cjs` (também repete os cenários de Assumir card, tag e mensagens com o Paulo). As páginas de teste precisam de `window.app={user_id:'137'}` antes do script.

**Não testado:** o login real do Paulo.

# SPHubs 0.10.14.1 · Marcar com Todos

Pedido do Caio em 24/12/2026: **Todos** deixa de só contar e passa a marcar, com o total de cada atendente à vista. Limite de marcados: 600 (`BOARD_MAX`; antes, 300). O Comercial tinha 456 abertos.

# SPHubs 0.10.14.0 · Filtrar e marcar por atendente

Pedido do Caio em 24/12/2026, para limpar os cards de quem saiu do Comercial. Filtrar e marcar ganha **Atendente** e **Com a tag X**.

- O CRM devolve 0 quando `owner_id` é de outra pessoa. Para os outros, o pedido vai sem dono e o card é separado pelo `owner_id` que o CRM informa em cada um.
- O Kanban fica com o filtro que o CRM aceita (tag, tempo, etapa), então cards de outras pessoas podem aparecer na tela, sem marcar.
- **De / Até (dias)**: 10 a 15 inclui o 10º e o 15º dia. Até vazio = sem limite. O CRM só tem "há N dias ou mais", então o limite de cima sai de um segundo pedido (Até + 1), descontado do primeiro.
- **Todos (só contar)** mostra o total por atendente e não marca nada.

# SPHubs 0.10.13.0 · Perdidos de outros responsáveis

Pedido do Caio em 24/12/2026: 117 marcados do Comercial saíram todos bloqueados por serem de outros responsáveis. O lote de Perdidos agora aceita esses cards, sem assumir.

- `kanban/cards-status` só devolve os cards da própria conta. Os que faltam são lidos por `GET opportunity_center/load/ID`, 3 por vez, na conferência, antes de gravar e depois.
- O responsável do card não muda. O responsável pelo fechamento é o que a janela Perdido do CRM já traz: o dono do card, ou vazio se ele não está mais na lista.
- A conferência mostra o responsável de cada card e a confirmação diz quantos são de outros.
- Se o CRM responder 403 num card de outro e ele continuar aberto, os demais de outros são pulados e os do Caio seguem.
- Perda de card de outro não entra em Perdas nem em Desempenho do Caio.

**Não testado no CRM real:** a gravação em card de outro responsável. O CRM informa `mark_lost: true`, mas em 23/12 ele também informava `schedule: true` e recusou o reagendamento com 403.

# SPHubs 0.10.12.0 · A resposta do CRM libera o card

O registro dentro do card levava 10 s, 8,3 s só esperando o histórico mostrar o que o CRM já tinha respondido. Agora a resposta do próprio POST é a prova, se o card, o número do compromisso e a data baterem (`writeReply`, puro). Medido no CRM real em 3 cards escolhidos pelo Caio: registro 0,5 a 0,7 s, conclusão do anterior 0,6 a 1,1 s, 3/3 iguais na releitura.

- Recusa (`success:false` sem números, ou HTTP 401/403/419/422/429): para na hora, nada é repetido.
- Resposta perdida, incompleta, de outro card ou com outra data: conferência pelo histórico, como antes.
- Depois de liberar, o card é relido no servidor (só GET). Se não bater, o Gerenciador avisa e não corrige nada.
- O diagnóstico mostra `saveReply`, `completionReply` e `recheck` por card.

Simulações: `window.respostaCrm` em `tests/central.js` (recusa, semId, outraData, outroCard, queda, quedaSemGravar), cenários em `tests/atendimento.cjs` (`FILTRO='Resposta|Recusa|Queda|Releitura depois'`).

# SPHubs 0.10.11.0 · Painel de WhatsApp recolhido não segura o CRM

Com a 0.10.10.0 a gravação continuou em 31 s (diagnóstico do Caio, 23/12, 16h09). Causa medida no CRM real: `zpro_attendance/bootstrap/ID`, a conexão do painel de WhatsApp, leva 12 a 18 s, e nesse tempo o CRM não responde mais nada da mesma sessão (`load`: 0,6 s sozinho, 12,2 s junto). O CRM faz essa consulta em toda abertura do card e a repete a cada 15 s quando não há ticket. Agora só sai com o painel aberto e fora de gravação.

# SPHubs 0.10.10.0 · Um pedido só de Textos rápidos

A 0.10.9.1 parou de travar, mas levava 26 s por card, 21 s só esperando o CRM. A fila é dos "Textos rápidos" (`opportunity_center/templates/ID?channel=note`): o próprio CRM faz 3 ou 4 pedidos iguais a cada abertura ou atualização e responde um por vez. Agora sai um, e os repetidos recebem a mesma resposta por 5 min (por card e canal). Erro não é guardado. As versões anteriores chamavam isso de modelos de e-mail, por engano.

# SPHubs 0.10.9.1 · Conferência espera a fila do CRM

Os cards ainda travavam na 0.10.9.0 (diagnóstico do Caio, 23/12, 15h41: desistência aos 14 s). Medido no CRM real: ao abrir um card saem três pedidos de modelos de e-mail, respondidos um depois do outro (0,9, 13 e 18 s), e o `load` do card espera na mesma fila. A atualização desistia em 12 s; agora espera até o prazo da conferência (60 s no total). Nada é gravado de novo.

# SPHubs 0.10.9.0 · Cadência pula feriado e conferência sem falso travamento

Pedido do Caio em 23/12/2026. A cadência e os prazos sugeridos dentro do card caíam em 25/12. Agora pulam sábado, domingo e feriado nacional de data fixa, como a janela Cadência e o lote. A data de um retorno combinado, escolhida à mão, continua livre.

Os cards travavam em Pendências com tudo gravado (visto em #2331, #2334 e #2173). Ao abrir ou atualizar um card, o CRM pede a lista de modelos de e-mail (`opportunity_center/templates/ID`), que levou 13 s no teste. A conferência esperava esse pedido por 5 s e desistia. Agora ele não conta como gravação pendente.

# SPHubs 0.10.8.0 · Número do card no quadro Cliente

Pedido do Caio em 23/12/2026. Ao abrir um card, o quadro **Cliente** do CRM ganha a linha **Número do card** (`#2330`). Só visual.

**Pôr na cadência** (janela Cadência) pergunta cadência, última tentativa feita e data. A data vem do último contato do histórico. Grava a nota `Retomada N/M · … · incluído na cadência (tentativa N feita em dd/mm)`, cria o compromisso da próxima tentativa e conclui o anterior, como a faixa do card. Com vários marcados na Renovação, o último contato de cada um conta como a 1ª tentativa, porque a abertura é padrão e vem antes da cadência; nas outras cadências, todos começam na 1ª.

# SPHubs 0.10.7.0 · Leitura rápida da Cadência e lote sem limite por dia

**Janela Cadência.** A carteira vem de `GET kanban/data` e `kanban/stage_cards` (a lista de oportunidades fica de reserva). O filtro `no_interaction_days` separa os cards sem contato desde 16/12/2026, quando a nota "Retomada N/M" passou a existir: eles entram só com o compromisso da lista (`lite`), sem abrir o histórico. Os outros, e todos os que estão em cadência no navegador, têm o histórico lido 3 por vez. Card `lite` pode ser posto na cadência: antes de gravar, o card é lido e a gravação para se houver mais de um compromisso, compromisso de outra pessoa ou data diferente da tela. Medido em 23/12/2026: 316 cards, 73 históricos.


Pedido do Caio em 23/12/2026. O campo **Máximo por dia** saiu de Mais ▾ → Lote, junto com as opções que só serviam a ele. Todos os cards vão para a **Nova data**; se ela cair em sábado, domingo ou feriado nacional de data fixa, vão para o próximo dia útil. A cadência também deixa de ter limite por dia (só valia quando o campo era mexido na página). Fila pausada na versão anterior continua funcionando, sem o limite.

# SPHubs 0.10.6.0 · Filtrar e marcar

Mais ▾ → Carteira → Filtrar e marcar. Código em `src/crm/25-filtrar-e-marcar.js`. Nada é gravado no CRM.

- **Filtros**: tag (com a minha, sem a minha, sem nenhuma), tempo (no funil ou parado na etapa, em dias ou mais) e etapa. Só cards abertos do Caio.
- **Contagem** no servidor (`GET kanban/data` e `kanban/stage_cards`, 100 por página). Se o CRM não confirmar todos os filtros, ou o total não fechar, nada é marcado.
- **Marcar** aplica o filtro na tela do CRM, carrega todos os cards e marca só os que vieram na contagem. As marcações anteriores são substituídas.
- **Voltar ao filtro de antes** devolve os filtros, a busca e o vencimento que estavam no Kanban. Vale até recarregar a página.
- Até 300 marcados por vez (`BOARD_MAX`; antes, 200).

Testes: `node tests/filtrar.cjs` (CRM fictício).

# SPHubs 0.10.5.0 · Perdidos em lote

Mais ▾ → Lote → Perdidos (ou Carteira → Enviar para perdidos). Código em `src/comercial/84-perdidos-lote.js`.

- **Um motivo para o lote, com troca por card.** Observação única. "Outro" exige descrição.
- **Gravação direta**: o mesmo pedido do botão Perdido (`POST opportunity_center/mark_lost/ID`), com a data local. A janela do CRM usa a data em UTC.
- **Encerrar as tarefas abertas** vem marcado.
- **Conferência** em bloco: só cards abertos e seus. Uma leitura completa confirma usuário, permissão e lista de motivos.
- **Antes de gravar** cada grupo de 15 é relido; card que mudou é pulado. **Depois**, status e motivo são conferidos no servidor. Nada é reenviado.
- **Para sozinho** com 2 cards sem confirmação ou sessão expirada. "Conferir de novo no CRM" relê os que ficaram sem prova.

O pedido foi lido no código do CRM e nunca foi enviado de verdade. Testes: `node tests/perdidos.cjs` (14 cenários, CRM fictício, ~1 min).

# SPHubs 0.10.4.0 · Saneamento sem abrir os cards

Código em `src/crm/24-saneamento-direto.js`. O Assumir card continua com a rotina antiga (`sanWrite`), que trabalha com o card aberto.

- **Sem o limite de 10 por execução.** As marcações no Kanban vão até 200 (`BOARD_MAX`; antes, 50).
- **Gravação direta**, com os mesmos pedidos dos botões do CRM: `update_opportunity` (o formulário inteiro, só com o responsável trocado), `sync_tags` e `move_stage`.
- **Antes de cada gravação o card é relido.** Se mudou depois da prévia, é pulado. Depois, é conferido no servidor, em bloco quando termina com o Caio. Sem prova, vai para Pendências e nada é reenviado.
- **Para sozinho** se 2 cards seguidos ficarem sem confirmação, se a sessão cair ou se outro campo (valor, título, descrição…) mudar junto com o responsável.
- **Aba fora da tela**: continua. O botão "Parar saneamento" fica no topo do painel.
- **Cards de outros donos** (fora de Caio, Paulo e Thiago, inclusive inativos) aparecem na prévia com o nome do dono e só entram com uma confirmação separada.

Testes: `node tests/saneamento.cjs` (13 cenários, CRM fictício).

# SPHubs 0.10.3.0 · Mais rápido

Nenhuma função nova: mudam as leituras, que passam a usar o bloco do próprio Kanban (`POST kanban/cards-status`, até 100 cards, só leitura). Código em `src/crm/23-leitura-em-bloco.js`.

- **Cadência**: um bloco mostra quem mudou (última interação, próxima atividade e prazo) e o histórico só é aberto para esses. A primeira leitura depois da atualização ainda abre todos. Cada card é relido por inteiro ao menos a cada 7 dias. Sem o bloco, vale a regra por tempo de antes.
- **Lote**: os cards são lidos e conferidos de 15 em 15. O histórico continua sendo lido um a um antes de gravar, porque só ele conta as pendências. O primeiro card de cada execução passa pela leitura completa, que confirma o usuário. O que o CRM aceitou só conta como feito depois da conferência; quem não aparece com o novo prazo é relido sozinho e, sem prova, fica a conferir.
- **Lote com a aba fora da tela**: continua. Fechar a aba pausa, como antes.
- **Adiar na janela Cadência**: mesmo envio direto do lote, sem abrir o card. Não respondeu, proposta e ligação continuam pelo quadro escondido.
- **Ler Kanban** e **Carregar carteira completa** ficam lado a lado no topo de todas as abas.

Testes: `node tests/lote.cjs` e `node tests/janela.cjs` (CRM fictício).

# SPHubs 0.10.2.0 · Meus atrasados sem depender da tag

Ao abrir o lote, os atrasados carregados no Kanban têm o responsável conferido no CRM em bloco (`POST kanban/cards-status`, até 100 por vez, só leitura). Entram os que são seus, com ou sem a tag Caio; os de outras pessoas ficam fora, mesmo com a tag. Se a consulta falhar, vale a tag e o motivo aparece na tela. Antes de gravar, cada card continua conferido no servidor.

# SPHubs 0.10.1.0 · Monitor de pagamentos

No topo do Meu dia, só leitura no CRM:

- **Pagou e você ainda não viu**: todo pagamento novo, os atrasados primeiro, com o que falta na venda (marcar Ganho, assinar contrato). Cartão parcelado aparece como um só. Na primeira vez entram os últimos 7 dias.
- **Ainda não pagou**: faturas vencidas e as que vencem hoje, por cliente, da mais antiga para a mais nova.
- O pagamento sai sozinho quando o card foi para Ganho no dia do pagamento ou depois, não há outro card aberto do cliente e o contrato está assinado. Os outros saem no **Visto** (dá para desfazer).
- Confere ao abrir o Kanban e a cada 15 minutos, com a aba à vista. Não procura cards enquanto houver card aberto ou lote em andamento. Dá para desligar e usar **Conferir agora**.
- O navegador guarda só os números dos pagamentos vistos (`sphubs-monitor-pagamentos-v1`).

Testes: `node tests/monitor.cjs` (CRM fictício, menos de 1 min).

# SPHubs 0.10.0.1 · Janela nova, aba Cadência

`node tests/janela.cjs` (~2 min, CRM fictício; `FILTRO=texto` roda um cenário, `PRINTS=pasta` salva telas): leitura da carteira, Não respondeu, desfazer, datas, tentativas clicáveis, vários marcados, proposta, resposta perdida, sessão expirada e compromisso alterado por fora.
# SPHubs 0.9.8.0 · Lote com envio direto

A tela do lote é a mesma da 0.9.7.0. Muda a gravação: em vez de abrir cada card, o lote envia o mesmo pedido do botão Reagendar do CRM (`POST opportunity_center/postpone_activity/ID` com `activity_id`, `next_date`, `next_time`, `notes`) e relê o card no servidor.

- Antes de enviar: card seu, aberto, uma única pendência, prazo igual ao do Kanban e dia com vaga.
- Resposta perdida ou servidor sem o novo prazo: o card fica a conferir e não é reenviado; dois seguidos pausam o lote.
- Recusa do CRM (`success: false`) com o prazo antigo no servidor: card pulado, com o motivo.
- Teste real em 22/12/2026, 3 cards: 3,2 a 5,9 s por card, com as conferências.

# SPHubs 0.9.7.0 · Reagendar em lote com um botão

Mais ▾ → Lote (ou o contador de vencidos do Meu dia) abre uma tela só: quantos atrasados são seus, **A partir de**, **Máximo por dia** e **Reagendar N cards**. Uma confirmação e ele roda todos em sequência, sem o limite de 20.

- A conferência continua, por baixo: cada card é lido no servidor logo antes, recebe a primeira data com vaga e tem a gravação provada. Pula sábado, domingo e feriados nacionais de data fixa.
- CRM lento: espera até 60 s pela gravação e, sem prova na tela, relê o card no servidor antes de decidir.
- HTTP 401, 403 ou 419: pausa e mostra **Recarregar e continuar**. Depois da recarga ele carrega o Kanban, relê o card interrompido e segue. Com F5 manual aparece **Retomar (N)**, sem gravar nada antes do clique.
- Um card só é reenviado se o servidor ainda mostra o prazo antigo. A fila guarda só números de card, datas e contagens (`sphubs-rb-fila-v097`).
- Liberar em Pendências um card do lote retoma o que falta.
- A aba precisa ficar na tela; fora dela o lote espera e continua na volta.

Testes: `node tests/lote.cjs` (ponta a ponta com CRM fictício, uns 5 min; `FILTRO=419` roda um cenário).

# SPHubs 0.9.6.0 · Painel da cadência reformulado

Ao abrir um card em cadência, o painel mostra numa olhada:
- a linha de etapas com nome, data e estado (✓ feita, atual, ! atrasada, futura, ⚑ perdido). Clicar numa etapa abre a consulta (o que foi feito ou o que está previsto) sem mudar nada, com **Voltar à etapa atual**;
- a etapa atual no centro: horário, orientação, canal, "Sem retorno desde o primeiro contato · data" e a última tentativa;
- **Abrir WhatsApp** (o do CRM), **Copiar mensagem** (modelos) e **Ligar** (discador). Nenhum deles conta como tentativa feita;
- a próxima etapa já com data e hora. Se o dia estiver lotado pelo limite diário, mostra a primeira vaga livre antes do clique. **Alterar data** abre o campo só quando precisa.

Dois botões fixos:
- **Sem retorno · Próximo passo**: um clique registra a "Retomada N/M", conclui o compromisso atual e agenda a próxima etapa. Usa o mesmo caminho conferido do Confirmar e só mostra sucesso depois de conferir no CRM. Clique duplo não grava duas vezes. Na última tentativa vira **Sem retorno · Encerrar** (conferência final).
- **✓ Respondeu**: para a cadência na hora (memória local) e mostra no painel Em negociação, Pediu retorno, Fechou negócio, Já renovou, Sem interesse e Outro motivo. Cada uma abre o caminho que já existe (prévia, Retomar em, Conferir ganho, Perdido do CRM). **Desfazer** volta a cadência como estava.

Histórico das Retomadas recolhível e menu ⋯ com Reagendar/adiar, Pular etapa, Voltar etapa, Reiniciar, Sair (pedem confirmação), modo compacto e Configurar cadências. O atalho F só põe o foco no botão principal; Enter confirma.

# SPHubs 0.9.5.2 · Cadência sem labirinto

A faixa da cadência no card fica sempre aberta, sem o botão Antecipar:
- as fases aparecem numeradas e com data (✓ feitas, a atual com o canal, ⚑ perdido);
- uma linha diz há quanto tempo está sem retorno ("Sem retorno desde a tentativa 1 (18/12) · 1 tentativa feita");
- o que fazer agora fica num quadro só;
- os botões principais ficam à vista: **✓ Tentativa N feita, sem retorno → próxima em [data]**, **Respondeu**, Adiar… e Sair da cadência.

A data escolhida para a próxima tentativa não volta mais para a sugerida quando a faixa se redesenha. O aviso "Sem horário disponível" passou a dizer o motivo (data antes de amanhã, data inválida ou dia lotado pelo limite diário). A data da nota "Retomada" lida do histórico do CRM agora é a do registro da nota, não a do "Próximo passo".

# SPHubs 0.9.5.0 · Desempenho e funil

Nova área em **Mais ▾ → Desempenho**, com filtros de período (hoje até mês anterior, ou personalizado) e de funil:
- produtividade: cards trabalhados, tentativas, propostas, negociações, compromissos e respostas;
- funil dos cards trabalhados, com as taxas e a conta à mostra (ex.: 4/12);
- funil por etapas do CRM: quantos chegaram a cada etapa e quanto tempo ficaram nela;
- ganhos e perdas do período, tempo até ganhar ou perder e a etapa antes da perda.

Qualquer número abre a lista dos cards que o formam. As etapas vêm do histórico que o próprio CRM guarda de cada card (Alterações do sistema), lido pelo botão "Ler histórico do CRM (só leitura)". Depois da primeira vez, ele só relê os cards que mudaram. Inclui a 0.9.4.1. Detalhes em `docs/PERFORMANCE_FUNNEL.md`.

# SPHubs 0.9.4.1 · Ganho e venda ao lado do Ganho do CRM

**✓ Conferir ganho** e **Preparar venda** saíram do menu ⋯ da faixa e ficam no cabeçalho do card, logo depois do botão **Ganho** do próprio CRM (Pré-Cadastro · Perdido · Em andamento · Ganho · ✓ Conferir ganho · Preparar venda · Mais opções). A prévia do Conferir ganho continua aparecendo na faixa do Gerenciador, logo abaixo, e só grava depois de Confirmar. Se o CRM mudar o cabeçalho e o botão Ganho sumir, os dois voltam ao menu ⋯. O menu ⋯ fica com Adiar, Sair da cadência e Mensagens.

# SPHubs 0.9.4.0 · Motivos de perda

Quando você marca um card como Perdido no CRM, o Gerenciador lê o motivo que você escolheu e o coloca numa das categorias do plano, como Preço, Concorrente, Sem retorno, Empresa encerrada ou Sem necessidade atual. Leva poucos segundos e é só leitura. No "Outro", a categoria vem do texto, que não fica guardado.

Em Mais ▾ → Perdas ficam:
- os motivos por funil e período, comparados com o período anterior;
- as perdas depois de proposta e sem retorno;
- a etapa antes da perda;
- o valor potencial (valor do card, não receita).

O botão "Importar perdas antigas (só leitura)" traz o histórico, pode ser parado e retomado e não lê de novo o que já leu. Detalhes em `docs/LOSS_REASONS.md`.

# SPHubs 0.9.3.0 · Histórico de eventos comerciais

A partir desta versão o Gerenciador guarda, no próprio navegador, os acontecimentos comerciais de cada card:

- tentativas;
- cadência;
- compromissos e reagendamentos;
- proposta, negociação e cobranças;
- contrato assinado;
- ganho e perdido.

Só entra o que o CRM confirmou ou o que você escolheu no Gerenciador. Abrir card ou reler contrato não conta. Repetir a mesma confirmação não duplica. Se o histórico falhar, o registro no CRM segue normal e o aviso aparece em Ajustes → Diagnóstico, onde também fica o botão **Conferir histórico comercial**. Detalhes em `docs/COMMERCIAL_EVENTS.md`.

# SPHubs 0.9.2.0 · Código organizado

O código agora fica em `src/`, separado por área, e `node tools/montar.cjs` monta o mesmo `sphubs-gerenciador.user.js` de sempre (mesma URL de atualização). Nada muda no uso: o arquivo publicado é igual ao da 0.9.1.1, fora o número da versão. Detalhes em `docs/ARCHITECTURE.md`.

# SPHubs 0.9.1.1 · Reagendar com várias atividades

Num card com mais de um compromisso, reagendar um deles para depois de outro deixava o Gerenciador sem prova (a próxima ação do card continua sendo a mais cedo), e o card ia para Pendências mesmo salvo. Agora, nesse caso, ele confere com uma leitura do card no servidor: a atividade reagendada tem que estar pendente, ser sua, estar no card certo e no novo prazo, e a próxima ação tem que ser outro compromisso anterior. Se algo não bater, continua como antes (Pendências, sem repetir).

# SPHubs 0.9.1.0 · Estabilidade

Testes: `node tests/unit.cjs` (rápido, sem navegador) e `node tests/atendimento.cjs` (Playwright + jQuery 3). Detalhes da auditoria em `docs/AUDITORIA-POS-0.9.md` e próximos passos em `docs/ROADMAP.md`.

## Sentinela nota a troca de encaixes

Quando um encaixe do CRM volta e outro some na mesma conferência, o aviso do card e o painel recolhido passam a mostrar o encaixe certo. A Sentinela não confere com a aba em segundo plano.

## Contrato com o horário da consulta

O selo mostra quando o contrato foi consultado (`✔ Contrato assinado · 10h03`, depois `há 8 min`). **↻** consulta de novo só o contrato do card aberto, sem fechar o card; fica desativado enquanto a consulta anda. Se a nova consulta falhar, a leitura anterior continua à vista com borda tracejada e o botão vira **Tentar de novo**. Se a Central mostrar outro contrato vinculado ao mesmo card, o Gerenciador relê. Os 15 min de memória e a leitura antecipada do próximo marcado continuam. A conferência de Ganho continua lendo o financeiro na hora, sem usar o selo.

## Registro de falhas

Falhas que antes eram engolidas em silêncio nos pontos críticos (guardar a fila depois de um erro) e operacionais (resultados da cadência, ganchos do Reagendar) entram num registro local de até 60 tipos, sem dados do cliente, e vão no **Baixar diagnóstico único**. Ajustes → Diagnóstico mostra quantas há.

# SPHubs 0.9.0.0 · Atendimento no card

## Sentinela do CRM

A cada 4 s o Gerenciador confere, só olhando a página, os pontos do CRM de que depende: no Kanban, o quadro, o sinal de agenda dos cards e as janelas Reagendar e Perdido; com um card aberto há 3 s, o cabeçalho, o formulário do card, a lista de tags, o formulário de atendimento, a data do próximo compromisso, o responsável e os dados do card. Um ponto só é dado como ausente depois de duas conferências seguidas. Quando algum falta, a faixa do card mostra um aviso amarelo com o que mudou e o que evitar, o painel recolhido mostra "⚠ CRM mudou", o botão Ajustes ganha ⚠ e **Ajustes → Diagnóstico → Compatibilidade com o CRM** lista cada ponto (com **Conferir agora**). O diagnóstico único leva `sentinel.missing`. Não clica, não consulta e não grava nada.

## Faixa única no card

A faixa fica mais baixa: **Card já é seu**, o selo do contrato e **Copiar dados** dividem a primeira linha com o status do responsável (o texto longo aparece ao passar o mouse; erros quebram a linha). Depois vêm a cadência, uma linha com o status do resultado e a fila (atendidos hoje, posição e **Próximo marcado**) e os botões do resultado. Nenhum botão saiu. Atalhos com o card em foco: **1–4** resultados, **F** Feito, sem resposta (cadência, abre a prévia), **P** Próximo marcado, **C** Copiar dados do contrato.

## Painel enxuto

O painel mostra **Meu dia**, **Ajustes** e **Mais ▾**. Cadência, Carteira e Lote ficam em **Mais ▾** e continuam à vista enquanto uma delas estiver aberta. **Menos ▴** volta ao Meu dia.

## Leitura do contrato mais rápida

Com o card de renovação aberto, o Gerenciador usa os dados que a Central do CRM já carregou, em vez de pedir o card de novo (no CRM real essa consulta levou de 0,4 a 10 s). A página do contrato no admin continua necessária: o JSON do card não traz o link de visualização, e o campo de assinatura do card vem preenchido também em contratos não assinados. O selo assinado/não assinado aparece assim que o admin responde, antes da visualização. A leitura fica 15 min na memória da aba.

## Sem sincronização com o Google

A sincronização com o Google Drive saiu (URL do Apps Script, registro de resultados, envio, JSON e importação). Ao abrir, o Gerenciador apaga do navegador o endereço salvo, o registro e a fila de envio; **Deixar para depois** continua valendo. **Analisar renovações** continua igual e local. **Parar análise** termina o card em leitura e guarda o que já foi lido; **Retomar análise** continua dali e **Reler só o que mudou** reaproveita os cards sem alteração há até 15 min.


## Reagendar pelo card não deixa o card preso

No CRM, **Reagendar** (menu ⋮ da próxima ação) abre também o bloco **Programar próximo passo** em modo de edição do compromisso. Depois de reagendar ou cancelar, o CRM não desfaz isso: o bloco fica aberto, o card fica com "alterações não salvas" e o Gerenciador recusa o card. A janela Reagendar às vezes vinha com hoje às 09:00 em vez da data do compromisso clicado. Desde a 0.8.14.0, ao abrir a janela, o Gerenciador confere o compromisso que o CRM marcou para reagendar (pelo histórico ou pela Próxima ação) e, se a data ou a hora vier diferente, corrige os dois campos e mostra na janela o que o CRM tinha preenchido. Ainda não salva nada: você ajusta e confirma.

Desde a 0.8.14.0, quando a janela Reagendar fecha, o Gerenciador espera o CRM terminar e, se nada foi digitado no formulário (texto ou anexo), usa a mesma limpeza que o próprio CRM faz depois de registrar uma atividade. Se houver algo digitado, ele não mexe. Nada é enviado ao CRM.

## Painéis do card recolhem mais rápido

Desde a 0.8.14.0, o WhatsApp e o Assistente Comercial recolhem no quadro seguinte a cada mudança do card, sem esperar o CRM terminar de montar a tela (antes podia levar até 0,75 s, e os painéis apareciam por um instante). Entre dois cliques no mesmo painel há uma pausa de 350 ms, para a seta do Assistente não reabrir antes de o CRM atualizar. Abrir um painel à mão continua valendo até trocar de card.

## Kanban mais leve quando o CRM atualiza os cards

O CRM atualiza os cards do Kanban sozinho (sinal da agenda, card redesenhado depois de registrar, Carregar mais). Desde a 0.8.14.0, a seleção no Kanban lê os cards uma vez por atualização, em vez de duas ou três, e não se redispara ao colocar as próprias caixas **Selecionar**. A cor da caixa só é reescrita quando a marcação muda. Com a seleção desativada e sem o destaque de vencidos, o Gerenciador deixa de reagir às atualizações do Kanban. Com a aba em segundo plano, ele espera a aba voltar e sincroniza uma vez. Nada muda nas gravações.

## Card como antes

Ao abrir um card, o Gerenciador recolhe os painéis novos do CRM (**Atendimento WhatsApp** à esquerda e **Assistente Comercial** à direita) usando os próprios botões de recolher do CRM, para o card ficar parecido com o antigo. Nos primeiros segundos, se o CRM reabrir o WhatsApp sozinho ao terminar de conectar, ele recolhe de novo. Se você abrir um deles à mão (Atender pelo WhatsApp, Expandir ou a seta do assistente), ele fica aberto até você trocar de card. Nada é gravado.

Depois de registrar uma atividade, o CRM redesenha o card e os painéis voltavam (às vezes o WhatsApp ficava parado em "Preparando atendimento…"). Desde a 0.8.13.1, cada redesenho recolhe de novo; se o WhatsApp ficar parado por mais de 1,2 s, o Gerenciador clica em **Atender pelo WhatsApp** (o mesmo "reset" manual) e recolhe em seguida.

## Cadência reconhecida pelo histórico do CRM

Ao abrir um card, o Gerenciador procura no histórico a nota **Retomada N/M · cadência** mais recente (a data vem da própria nota). Se o card não está na cadência neste navegador, ele entra na tentativa da nota e a faixa mostra "Reconhecido pelo histórico do CRM". Se a cadência local está atrás da nota, a fase avança sozinha ("Fase atualizada pelo histórico do CRM"). A próxima data é a do compromisso agendado no CRM, quando existe depois da nota; senão, a da cadência. Nota anterior ao último registro local, ou anterior ao encerramento (Respondeu, Perdido, Sair), é ignorada. Só grava no navegador; nada muda no CRM. Cards incluídos com "Só incluir, sem mexer no CRM" não têm nota e continuam dependendo do navegador. A Carteira e o Meu dia passam a mostrar o card depois que ele é aberto uma vez.

## Faixa compacta no card

A faixa do card ficou mais baixa para sobrar espaço ao histórico. Na cadência, a etiqueta mostra a sigla e a tentativa (por exemplo NOVO 3/6), as bolinhas mostram as tentativas (cheia = feita, rosa = a da vez, ⚑ = perdido a confirmar; passe o mouse para ver a data), e a linha de ação traz **Feito, sem resposta →** com a data da próxima tentativa e **Respondeu**. O resultado (Não atendeu, WhatsApp enviado, Aguardando, Retomar em…, Outros…, Mais ▸) e **Perdido…** ficam juntos. O botão **⋯** abre Adiar, Sair da cadência, Preparar venda, Mensagens e Conferir Ganho. Os atalhos 1–4 continuam valendo (passe o mouse em Resultado).

## Painel em 5 áreas

O painel tem 5 áreas por objetivo (desde a 0.9.0.0, Cadência, Carteira e Lote ficam em **Mais ▾**). Onde há mais de uma tela, as subáreas aparecem em pílulas logo abaixo, e cada área lembra a última subárea aberta.

- **Meu dia**: contadores clicáveis (retomadas, a classificar e retornos, vencidos, pendências), **Próximo da fila (N)**, Cadência · retomadas e o restante do dia.
- **Cadência**: carteira ativa, resultados e dias de cada cadência.
- **Carteira**: Seleção, Agenda e Leitura. Revisão aparece só quando um card é aberto para revisão.
- **Lote**: Reagendar lote e Saneamento.
- **Ajustes**: Preferências, Pendências e Diagnóstico (com **Baixar diagnóstico único**). Um selo vermelho no botão Ajustes mostra quantas pendências de execução estão bloqueadas.

Pausar e Parar só aparecem durante uma execução; o último resultado (por exemplo, a carteira carregada) fica em uma linha. Recolhido, o painel fica estreito e mostra as retomadas do dia e as pendências do funil aberto; um clique abre o Meu dia.

## Proteção do CRM

A barra **CRM** indica o estado e conta as consultas diretas do gerenciador nesta aba. Cliques nativos podem gerar outras requisições. O diagnóstico único inclui contadores de leitura, falhas detectadas, respostas 429, históricos reutilizados e cliques em avisos.

- **Normal** — uma consulta direta por vez entre abas do mesmo perfil e origem, com intervalo mínimo de 125 ms entre inícios. Até duas filas de paginação pendentes e pelo menos 250 ms entre cliques.
- **Atenção** — o ritmo diminui na rotina afetada por lentidão ou falha. Um erro HTTP no aviso pausa o tratamento automático de avisos. Feche a notificação manualmente se estiver cobrindo o card. Duas falhas em um minuto na mesma rotina ou HTTP 503 sem prazo do servidor podem pausar essa rotina. O painel indica motivo e tempo restante.
- **Recarregue a página** — HTTP 419 (token de segurança do CRM vencido) ou 401 (sessão encerrada). Esperar não resolve, então não há contador: a barra CRM fica amarela pedindo para recarregar a página (F5) e as rotinas recusam novas ações com essa mesma orientação. O bloqueio vale para todas as abas abertas antes do erro; uma aba recarregada depois dele volta ao normal. O diagnóstico mostra `traffic.reload` com o código. Pausas antigas gravadas por 419 ou 401 são apagadas ao iniciar.
- **Instabilidade** — HTTP 429, recusas 403 repetidas e respostas de erro com Retry-After suspendem as operações protegidas em todas as abas do mesmo perfil e origem por pelo menos 60 segundos. O gerenciador respeita prazos maiores. Quando a pausa termina, o gerenciador remove a mensagem de bloqueio inicial. A operação individual exige um novo clique.

Tags desativadas no CRM aparecem como "Nome (Tag inativa)", por exemplo **Thiago (Tag inativa)**. Desde a 0.8.12.1, **Assumir card**, **Corrigir minha tag** e o Saneamento reconhecem a tag pelo mesmo ID com ou sem esse sufixo, então assumir um card do Thiago tira a tag dele e põe a do Caio normalmente. Uma tag inativa não pode ser adicionada a um card novo pelo CRM.

**Corrigir minha tag** confere o estado do servidor antes de agir. Quando a tag já está salva, basta atualizar a visualização do card. Se a consulta falhar por tempo esgotado, erro de rede ou HTTP 500, 502 ou 504, o atalho consulta mais uma vez após 1,5 s. Se a segunda também falhar, a mensagem informa o motivo e que nada foi enviado. Aguarde alguns segundos e clique de novo. O atalho não repete a transferência do responsável.

Um HTTP 403 sem Retry-After interrompe a consulta ou a operação recusada. Três respostas 403 em um minuto, somando todas as abas, pausam todas as rotinas por 60 segundos com o motivo "recusas HTTP 403 repetidas". Assim, uma recusa em massa não gera uma nova consulta a cada clique. Recusas do painel de indicações da Central (`/admin/crm_kanban360/referrals/`), que o CRM nega a usuários sem essa permissão a cada card aberto, são ignoradas: não entram na contagem nem pausam rotinas. O diagnóstico conta essas recusas em `traffic.ignoredDenied` e lista os últimos 403 considerados em `traffic.deniedRecent`, com método, rotina e caminho sem números de card. Falhas de uma consulta de confirmação por tempo esgotado deixam o ritmo mais lento. A tentativa que ficou incerta continua exigindo conferência em Pendências, sem travar as demais por um minuto.

Se a consulta de confirmação de responsável, tag ou retorno falhar por tempo esgotado, erro de rede ou HTTP 500, 502 ou 504, o gerenciador pode consultar o mesmo card mais uma vez. A nova consulta usa GET e mantém as verificações de identidade e conteúdo. A gravação nunca é repetida automaticamente. Se o resultado continuar incerto, confira o card e a aba **Pendências** antes de prosseguir.

Se a Conferência estiver pausada (por exemplo, por HTTP 503) logo depois de uma gravação, o gerenciador não reabre o card, para não gerar novas consultas ao servidor instável. O card fica em Pendências com a orientação de conferir o histórico depois do contador. A gravação nunca é repetida.

A 0.8.2.9 apaga uma única vez, ao iniciar, as pausas de Conferência gravadas pela 0.8.2.7. Depois disso, toda pausa de Conferência vale normalmente.

O diagnóstico mostra as pausas em `traffic.holds`, os erros recentes em `traffic.recentErrors` e as novas tentativas de consulta em `traffic.proofRetries` e as pausas por 403 repetido em `traffic.deniedBursts`.

Mantenha a aba aberta. Para continuar uma leitura interrompida após a espera, use **Meu dia → Retomar análise**. Confira pendências de gravação antes de repetir qualquer ação. O modo silencioso prefere adiar por uma hora e protege contra avisos recriados pelo identificador ou, quando ausente, pelo texto na mesma aba por um minuto. Avisos indistinguíveis podem exigir intervenção manual.

Use **Atualizar pagamentos** para consultar as listagens financeiras. A conferência de ganho continua verificando dados recentes. Na triagem de renovações, a ferramenta pode reutilizar por até cinco minutos a classificação do histórico quando a versão do card e a data de atualização conferem. A conferência ao abrir a sugestão consulta o CRM novamente.

## Cadência de retomadas

A faixa **Cadência** fica no topo do Resultado do card. O Gerenciador não monta nem envia mensagens: ele organiza as tentativas, agenda a próxima e mostra a carteira ativa.

- **Agendar e reagendar num botão só (0.8.11.0).** Incluir e agendar, Agendar para, Adiar, Feito sem resposta (já atendido hoje) e Retomar em… leem o card antes da prévia: sem compromisso, criam o compromisso com uma nota da cadência; com uma atividade pendente, mudam o prazo dela; com várias, mudam só a próxima ação do cabeçalho, se ela for única, e deixam as outras como estão. Notas e reagendamentos da cadência levam a etapa atual e a próxima ("Próxima: tentativa N/M · canal · objetivo"), para a agenda do CRM mostrar o que fazer.
- **Incluir na cadência ▸** serve também para atendimentos em andamento. Você escolhe a cadência, a última tentativa já feita e a data dela. A data vem preenchida com o registro do último compromisso (criação do compromisso pendente, contato que o gerou ou último contato do histórico) ou, sem nenhum deles, com hoje, e pode ser trocada. O Gerenciador calcula a próxima fase. **Incluir e agendar** abre a prévia e registra a nota da cadência com o compromisso da próxima tentativa. Se o card já tiver um compromisso, ele é concluído e substituído pelo novo (0.8.11.2); com várias atividades pendentes, só a próxima ação do cabeçalho muda de prazo. **Só incluir** grava apenas na memória local. Se o histórico do card já tiver uma nota "Retomada N/M", a sugestão parte dela.
- Enquanto a próxima fase está no futuro, a faixa mostra "Próxima fase agendada" e esconde o registro; **Antecipar ▸** reabre. Se o compromisso do CRM estiver em outra data, **Mover o compromisso** abre a prévia do reagendamento.
- **Feito, sem resposta · agendar** abre a mesma prévia dos atalhos de Resultado. Ao confirmar, registra a nota "Retomada N/M · cadência · objetivo" pelo caminho validado do atendimento, conclui o compromisso atual e agenda o próximo na data escolhida (dia útil, respeitando o limite diário). Se o card já foi atendido hoje, só muda o prazo do compromisso pendente.
- **Adiar** muda o prazo do compromisso pendente pelo reagendamento nativo, sem novo atendimento. **Respondeu** e **Sair** só mudam a memória local. **Perdido…** continua abrindo o formulário do CRM; quando o CRM confirma a perda, a cadência fecha como perdido.
- Depois da última tentativa, o card fica em **Perdido a confirmar** a partir da data da conferência final.
- **Meu dia → Cadência · retomadas** lista atrasadas, de hoje e perdido a confirmar. **Abrir a próxima retomada** abre o primeiro card carregado. A aba **Cadência** mostra em que tentativa está cada card, em qual tentativa responderam e os dias editáveis de cada cadência.
- **Resultados da cadência** (aba Cadência): por cadência, quantas encerraram, quantas responderam e quantas viraram perdido no período (30 dias, 90 dias ou 12 meses). A tabela mostra, por tentativa, quantos responderam depois dela, quantos chegaram a fazê-la e a taxa (responderam ÷ chegaram). Abaixo, uma leitura curta: em qual tentativa a maior parte respondeu e a partir de qual tentativa ninguém respondeu, para ajustar os dias. Com menos de 10 encerradas, avisa que há poucos dados. O **Meu dia** mostra uma linha com os últimos 30 dias.
- Registrar **Proposta enviada**, **Em negociação**, **Cobrei assinatura** ou **Cobrei pagamento** num card em cadência encerra a cadência como respondeu, na tentativa em que estava.
- Registro dos resultados em `sphubs-cadencia-resultados-v087`: só encerradas (respondeu ou perdido), por 400 dias, neste navegador. Na primeira abertura da 0.8.7.0 entram as encerradas que já estavam na memória da cadência.
- Memória local `sphubs-cadencia-v085`: número do card, cadência, tentativa e datas. Encerradas saem depois de 90 dias. Os dias ajustados ficam em `sphubs-cadencia-ajustes-v085`.

## Meus sem compromisso na agenda

**Carteira → Meus sem compromisso → agenda** (ou **Meus sem compromisso** na Agenda) lê o Kanban carregado e junta na fila de compromissos os seus cards sem compromisso, até 50 por vez. O responsável é reconhecido como em Meus vencidos: leitura automática, consulta direta, `data-owner-id` ou tag **Caio**. Os reconhecidos só pela tag ou pela consulta passam antes pela **Leitura**, que abre cada card sem gravar e confirma responsável e etapa. Se a leitura for cancelada, eles ficam de fora e a mensagem diz quantos. Cards com responsável não identificado não entram; **Leitura → Vencidos e sem compromisso** identifica esses. Se a fila já tiver outra seleção, use **Limpar seleção** antes. Depois disso o fluxo é o mesmo: observação, prévia, **Conferir atividades do lote** e aprovação única.

## Carregamento da carteira

Em **Carteira → Carregar carteira completa**, até duas filas disponíveis carregam em paralelo. Cada fila aguarda novos IDs na própria coluna e o botão disponível antes de pedir a página seguinte. Uma fila lenta não bloqueia as outras. O carregamento respeita os filtros atuais, a pausa e a parada. Páginas já solicitadas podem terminar depois de uma pausa. Se não houver progresso por 45 segundos de atividade, confira os avisos e os filtros antes de retomar. No diagnóstico único, lastLoad mostra os totais inicial e final, cliques, tempo e pico de filas com página pendente.

## Diagnóstico único

No topo do painel, use **Baixar diagnóstico único** no funil do problema. Não precisa reler o Kanban. O JSON reúne as etapas de responsável e tag, agenda e reagendamentos, tempos de resposta, pendências, tentativas não iniciadas e resumos das capturas opcionais. Oculte ou feche o card apenas se desejar. O botão não grava no CRM.

Os códigos C1, C2 etc. associam operações do mesmo card somente dentro do arquivo. Não são os IDs do CRM. O histórico técnico da aba guarda até 12 execuções recentes por funil e o relatório mostra até 20 tentativas não iniciadas. Operações antigas já substituídas antes da atualização não podem ser reconstruídas. O arquivo do Google continua separado, pois contém os dados da sincronização.

## Conferências no card

- Se o servidor confirmar o novo responsável e a Central ainda indicar o anterior, o atalho atualiza a Central uma vez, sem fechar o card. Confere novamente a oportunidade, o responsável, a etapa e as tags antes de prosseguir. Rascunhos e divergências bloqueiam a gravação da tag.

- Em Renovações, use **Assumir card** uma vez e confira responsável e tag. Na gravação normal, a Central permanece aberta. Se o formulário já estiver divergente antes da operação, a conferência adicional pode exigir reabertura. Preserve edições pendentes.
- Se a resposta da tag não chegar, o atalho consulta os IDs vinculados. Se o CRM não os devolver e faltar a confirmação nativa, confira manualmente. Não crie outra tag.
- Ao registrar um novo retorno, observe o histórico, o horário e o contador. Em caso de divergência, mantenha o card aberto e use **Pendências → Conferir retorno no servidor**. Essa opção aparece para retornos novos verificáveis da mesma sessão e dia. Exige que a atividade e o histórico coincidam. Não repete a gravação nem avança para outro card.
- **Conferi este card · liberar** remove o bloqueio e as mensagens locais depois da sua conferência manual. A liberação por si só não comprova atendimento nem incrementa o contador.
- A atualização não recupera contagens antigas automaticamente.

## Central de atendimento · Renovações

1. No funil **Renovações**, confira os filtros. Se houver mais páginas, use **Carteira → Carregar carteira completa**. Feche o card aberto.
2. Em **Meu dia**, clique em **Analisar renovações**. A análise usa o dia local do navegador. Confira o total lido e o aviso de Kanban parcial. **Parar análise** termina o card em leitura e permite continuar na mesma aba com **Retomar análise**.
3. Compare com um contrato cuja data de término seja hoje. A análise considera o contrato vinculado pelo número e confere o cliente na listagem. Também lê campos explícitos de validade e datas rotuladas no card. Um compromisso atrasado ou uma fatura vencida não comprova o vencimento de um laudo.
4. Para sugerir abordagem, o card precisa estar sem tag, sem compromisso e sem indício de contato na oportunidade de renovação. Um contato antigo nesse card também impede a sugestão. A análise separa casos com tags, compromissos, interações, pendências e dados inconclusivos em **Conferência manual**. Confira os contatos feitos fora do CRM.
5. **Conferir card** relê o responsável e o histórico da sugestão antes de abrir. A análise não assume oportunidades, envia mensagens ou altera contratos. Refazer a análise atualiza a lista. Verifique também que a seção não aparece no Comercial.

6. Confira a fila sugerida com vencimentos de hoje e dos últimos 120 dias. Se houver volume, cada dez sugestões incluem sete de hoje a 30 dias, uma de 31 a 59 e duas de 60 a 120. Na recuperação, os mais próximos de 120 dias vêm primeiro. As vagas restantes vão para outras faixas. O filtro por faixa permite atender uma delas isoladamente.
7. Teste **Deixar para depois** e **Voltar à fila**. Novos adiamentos ficam no navegador até amanhã. Refaça a análise ao mudar de dia. Abrir um card o retira desta lista sem registrar atendimento. Em **Mais de 120 dias**, confira as oportunidades antigas separadamente. Nenhum card é descartado pela idade.

Os testes simulam o CRM. Validar no ambiente real a posição das datas na tabela, os campos de validade de laudo e a paginação do histórico. A lista de contratos é consultada pelo relatório nativo e as oportunidades e históricos são lidos por GET. Nenhum detalhe de cliente é exportado por esta função.

## Silêncio e passagem entre cards

Em **Ajustes → Modo silencioso global do CRM**, escolha **Preferir 1 hora ou fechar**, **Fechar por enquanto** ou **Desativado**. O botão do cabeçalho desliga e religa a última opção ativa. A preferência é compartilhada entre abas do mesmo navegador. Quem já havia desligado o modo continua com ele desligado.

O padrão solicita o adiamento pelo botão nativo de 60 minutos. O monitor reage à criação e às mudanças do aviso. Sem a opção de uma hora, confere o fechamento temporário após 200 ms. Se a opção já existir oculta, espera 950 ms para ela aparecer. Indicadores de carregamento suspendem a decisão. Se o CRM inserir o botão só depois de 200 ms sem nenhum sinal de carregamento, o aviso pode já ter sido fechado temporariamente. Se o botão de uma hora estiver duplicado, desabilitado ou encoberto, aguarda. Teste também o X temporário e o carregamento tardio do botão de uma hora. O contador indica cliques solicitados. No resumo JSON, meanActionMs e maxActionMs medem o tempo da detecção até o clique. meanWaitMs e maxWaitMs medem o tempo entre o clique e a confirmação visual de desaparecimento. O desaparecimento da janela não comprova que o servidor registrou o adiamento. As filas de leitura continuam usando sua autorização separada de fechamento temporário.

Em ambiente de teste, abra dois cards marcados e simule um aviso de compromisso na passagem para o segundo. Confira uma única ação no botão escolhido e a continuidade da rodada sem repetir a abertura. Em **Desativado**, o aviso deve permanecer até intervenção manual.

## Preparar venda no card

Use dados fictícios. A ferramenta prepara textos e valores para conferência e cópia. Ela não emite cobranças, altera cadastros, movimenta o caixa ou salva o card.

1. Abra **Preparar venda → Meus preços**. Informe um preço de referência de R$ 1.300,00 para PGR e salve. Os nomes e preços da tabela são salvos no navegador por usuário identificado. Se o usuário não for identificado, a tabela dura até recarregar a página.
2. Em **Serviços**, adicione PGR, quantidade 2, desconto de R$ 100,00 e uma condição fictícia. Confira o total de R$ 2.500,00. Alterações de preço na venda valem só para o card. A tabela pessoal não altera vendas já preparadas.
3. Escolha **Parcelado**, três parcelas sem entrada e primeiro vencimento em 31 de janeiro de um ano futuro. Preencha **Dados do cliente** com uma empresa fictícia. Confira em **Contrato** a empresa, o escopo, o desconto e as datas. Fevereiro deve usar o último dia e março deve voltar ao dia 31.
4. Em **Faturas**, confira uma parcela de R$ 833,34 e duas de R$ 833,33. Cada descrição deve conter o escopo e só o valor da respectiva parcela. Confira 4x sem entrada e entrada mais três parcelas. A quinta cobrança deve bloquear tanto a minuta quanto as faturas. À vista deve gerar uma única cobrança pelo total.
5. Confira **Copiar valor do card** em um editor de texto. Feche a janela e abra outro card. O preço de referência deve permanecer e os dados da primeira venda devem ficar fora do novo card. Recarregar a página apaga os rascunhos. Confira eventuais cobranças existentes antes de lançar valores manualmente.

## Recebimentos e entrega de documentos

Em **Preparar venda**, selecione **50% + 50%**. O valor líquido de R$ 999,99 gera R$ 500,00 na contratação e R$ 499,99 na conclusão, sem vencimento fixo. Confira a condição de entrega na minuta.

Em **Recebimentos**, clique em **Iniciar controle**. Confira cada pagamento integral no financeiro antes de confirmar. Com uma confirmação, o card deve mostrar o saldo e **Reter documentos**, inclusive após recarregar e reabrir. Com ambas, deve indicar quitação manual. Desfaça uma confirmação para verificar o retorno da retenção.

O controle também aceita vendas à vista e parceladas. Os valores e confirmações ficam no navegador por usuário, funil, oportunidade e identificação do cliente disponível. O controle não acompanha mudanças do rascunho ou do CRM. Substituir o plano zera as confirmações. Excluir o controle remove o aviso. A ausência de aviso não comprova pagamento. A entrega continua manual.

## Como conferir no navegador

1. Em **Carteira**, ative a seleção no Kanban e marque três cards de teste em ordem diferente da exibida. Clique em **Atender marcados** e confira o número do primeiro card.
2. Use **Próximo marcado** e feche o segundo card com o X. A opção **Continuar** deve indicar o terceiro. **Recomeçar** abre o primeiro. Se o CRM demorar, aguarde a conferência. Em caso de falha, **Tentar de novo** só confere ou abre o card. **Pular este card** passa para o seguinte, se houver.
3. Com os formulários limpos, pressione F5 e reabra **Carteira**. Confira a retomada e a ordem. A posição vale por 12 horas na aba e no funil da rodada. Alterar as marcações invalida a retomada.
4. Abra **Mensagens**, personalize um texto fictício, troque de card pelo Kanban e volte ao original. A edição deve aparecer apenas nele. A cópia é manual. O texto não enviado fica na memória desta página até ser copiado ou a página ser recarregada.
5. Em um card com retorno futuro, selecione **WhatsApp enviado** e confira **Mantém o retorno**. Clique em **Trocar data** para ver a alternativa. Confira o aviso de substituição e selecione **Cancelar**. O histórico deve permanecer intacto.
6. Em um card sem compromisso, confira se **Não atendeu** sugere o próximo dia útil. As sugestões pulam sábados e domingos, consideram os horários conhecidos do funil e usam o limite diário de **Reagendar lote** quando configurado. Verifique a data antes de confirmar. Há compromissos que podem estar fora da carteira carregada.
7. Com a faixa do card em foco, pressione **1** para Ligação sem atendimento, **2** para WhatsApp, **3** para Proposta ou **4** para Negociação. Cada tecla abre uma prévia. **Esc** cancela e **Enter** aciona o botão em foco. A digitação dentro dos campos deve continuar normal.
8. Compare os valores de card, contrato e faturas em **Pagamentos** e **Conferir Ganho**. Se houver divergência, confira a venda antes de abrir o formulário do CRM. A confirmação final continua manual.

## Conferência de gravação em ambiente autorizado

Escolha um único contato efetivamente realizado e um card com retorno futuro. Verifique o número da atividade, a data e o horário. Confira na prévia se o resultado escolhido corresponde ao contato e se o retorno será mantido. Use **Confirmar e próximo** uma vez.

O histórico deve mostrar uma única nova interação, e a atividade original deve continuar aberta com o mesmo número, dia e horário. Se a confirmação falhar, confira o histórico e a aba **Pendências**. Não repita a gravação.

## Testes automatizados

A suíte executa o userscript completo no Chromium com um Kanban fictício. O Playwright intercepta a navegação e bloqueia a rede externa. A área de transferência e as respostas financeiras também são simuladas. Os testes dispensam login.

Use Node.js 20 ou mais recente. Na raiz do repositório, execute os comandos abaixo. Só os testes usam estas dependências.

```sh
npm install --no-save --package-lock=false playwright jquery@3
npx playwright install chromium
node tests/atendimento.cjs
```

Para usar o Chromium e o jQuery 3 já instalados no Linux, informe os caminhos dos arquivos.

```sh
CHROMIUM_PATH=/usr/bin/chromium JQUERY_PATH=/usr/share/javascript/jquery/jquery.min.js node tests/atendimento.cjs
```

Duas rodadas verificam 30 passagens cada, com painel aberto e recolhido. Os tempos incluem a automação local e a Central simulada. O último cenário aguarda o prazo de confirmação e verifica se uma resposta inconclusiva bloqueia o card sem segundo clique.
