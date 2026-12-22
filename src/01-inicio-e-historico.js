(() => {
'use strict';
// 0.10.1.0: Monitor de pagamentos no topo do Meu dia: mostra todo pagamento novo (atrasados primeiro) com o que falta na venda, quem ainda não pagou e um contador no painel. Confere sozinho a cada 15 minutos com o Kanban aberto. O pagamento sai sozinho quando o card está em Ganho e o contrato assinado; os outros saem no Visto. Só leitura no CRM.
// 0.10.0.1: Junta a janela nova com o Reagendar em lote rápido da 0.9.8.0.
// 0.10.0.0: Janela nova, aba Cadência (botão Cadência no painel): todos os clientes por tentativa, direto do histórico do CRM, com um clique por ação, 6 s para desfazer e gravação por trás em fila, conferida no servidor antes e depois. O painel antigo continua igual.
// 0.9.8.0: Lote mais rápido: o Reagendar em lote grava sem abrir o card, com o mesmo pedido do botão Reagendar do CRM. Cada card continua lido no servidor antes e relido depois; na dúvida, nada é reenviado. No teste real (22/12, 3 cards) foram 3 a 6 s por card, contra cerca de 38 s. A tela do lote não mudou.
// 0.9.7.0: Reagendar em lote com um botão: escolha a data e o máximo por dia, confirme uma vez e ele roda todos, sem o limite de 20 e sem a conferência e a autorização manuais (cada card continua conferido no servidor antes e depois de gravar). Quando o CRM demora a salvar, espera até 60 s e relê o card antes de decidir. HTTP 401, 403 ou 419: pausa, pede para recarregar a página e retoma de onde parou; um card só é reenviado depois de ler no servidor que o prazo antigo continua lá. Liberar em Pendências um card do lote retoma o lote sozinho.
// 0.9.6.2: Ações do card não esperam mais leituras longas de fundo. Os painéis WhatsApp e Assistente são recolhidos mesmo quando o CRM, lento por uma leitura em andamento, os monta depois dos 12 s (a vigia conta a partir de quando cada painel aparece, até 60 s); as leituras do card aberto (contrato, compromissos) passam à frente das leituras de fundo (Desempenho, Perdas, Renovações) na fila única; a lista do Desempenho é lida uma vez por página. Ler Kanban, Carregar carteira e as filas continuam congelando a faixa do card de propósito, porque elas mesmas comandam a tela do CRM.
// 0.9.6.1: Painel da cadência voltava sumido no CRM real: o CRM troca String.prototype.matchAll por uma versão quebrada e a leitura da data da Retomada (0.9.5.2) parava a faixa inteira. As buscas agora usam um laço próprio (reAll), também na leitura do contrato e das perdas.
// 0.9.6.0: Painel da cadência reformulado: linha de etapas com nome, data e estado (clicar consulta sem mudar nada; "Voltar à etapa atual"), etapa atual no centro com horário, orientação, "Sem retorno desde o primeiro contato" e atalhos Abrir WhatsApp, Copiar mensagem e Ligar (nenhum conta como tentativa). Próxima etapa já com data e hora calculadas (e a primeira vaga livre quando o dia está lotado) e dois botões fixos: "Sem retorno · Próximo passo" grava em um clique pelo mesmo caminho conferido do Confirmar, e "Respondeu" para a cadência na hora e mostra as opções no painel (Em negociação, Pediu retorno, Fechou negócio, Já renovou, Sem interesse, Outro motivo) com Desfazer. Histórico das Retomadas recolhível e menu ⋯ com Reagendar, Pular e Voltar etapa, Reiniciar, Sair, modo compacto e Configurar. F só põe o foco no botão principal.
// 0.9.6.0 (também): WhatsApp do card volta a recolher depois de assumir ou registrar. O CRM ganhou um segundo botão Atender pelo WhatsApp (escondido) e o Gerenciador deixava o painel parado em "Preparando atendimento…". Agora usa o botão visível do cabeçalho. Nada novo é gravado.
// 0.9.5.2: Faixa da cadência sem labirinto: sempre aberta (sem Antecipar), com as fases numeradas e datadas, "Sem retorno desde a tentativa 1 (data)", o que fazer agora e os botões principais à vista: "✓ Tentativa N feita, sem retorno → próxima em [data]", Respondeu, Adiar… e Sair. A data escolhida não volta para a sugerida quando a faixa se redesenha. O aviso "Sem horário disponível" agora diz o motivo (data antes de amanhã, inválida ou dia lotado). A data da nota Retomada lida do histórico do CRM ignora o "Próximo passo" e usa a data do registro.
// 0.9.5.1: Reagendar meus atrasados fora da cadência. Meus vencidos (Lote → Reagendar lote) separa os cards com cadência ativa: eles aparecem sinalizados "em cadência" e não entram na marcação automática nem em Marcar todos (ainda dá para marcar à mão). O filtro padrão passa a ser Meus fora da cadência e o destaque no Kanban esmaece os em cadência. No Meu dia, o contador de vencidos mostra quantos estão fora da cadência e abre direto a lista pronta para o lote, e a seção Compromissos vencidos ganha o botão Reagendar meus atrasados fora da cadência. Nenhuma regra de gravação mudou.
// 0.9.5.0: Desempenho e funil (Mais ▾ → Desempenho): produtividade, funil dos cards trabalhados com taxas (conta à mostra), funil por etapas do CRM com tempo na etapa, ganhos e perdas do período com tempos e etapa antes da perda, filtros de período e funil, e a lista de cards por trás de cada número. As etapas vêm do histórico do próprio CRM (Alterações do sistema), lido só leitura e relido só para cards que mudaram; também traz os ganhos antigos e a etapa antes da perda das perdas importadas. Inclui a 0.9.4.1.
// 0.9.4.1: Conferir ganho e Preparar venda saem do menu ⋯ da faixa e ficam no cabeçalho do card, logo depois do botão Ganho do CRM. Se o CRM tirar o botão Ganho do cabeçalho, os dois voltam ao menu ⋯. Nenhuma regra de gravação mudou.
// 0.9.4.0: Motivos de perda. O motivo escolhido na janela Perdido do CRM é lido logo depois (só leitura), classificado nas categorias comerciais (o Outro pelo texto, que é descartado) e entra no histórico comercial. Área Perdas em Mais ▾: motivos por funil e período, depois de proposta, sem retorno, etapa antes da perda e valor potencial; importação das perdas antigas só leitura.
// 0.9.3.1: Histórico comercial abre também um banco que já existia vazio (sem a área de eventos), criando-a numa versão acima, em vez de falhar em todas as gravações.
// 0.9.3.0: Histórico de eventos comerciais no IndexedDB deste navegador (sphubs-eventos): cadência, tentativas, compromissos, reagendamentos, proposta, negociação, cobranças, contrato assinado, ganho e perdido, só com confirmação do CRM ou escolha do usuário. Id determinístico evita duplicar; falha não bloqueia o CRM. Linha e conferência em Ajustes → Diagnóstico.
// 0.9.2.0: Código organizado em src/ (22 pedaços por área) e montado por tools/montar.cjs no mesmo arquivo de sempre. O arquivo publicado é a mesma concatenação, byte a byte, da 0.9.1.1 (só a versão muda). Nenhuma regra mudou.
// 0.9.1.1: Reagendar num card com várias atividades confirma pelo servidor quando o reagendado fica depois de outro compromisso: resposta do CRM com a mesma atividade e leitura da Central com ela pendente, sua, no novo prazo (conferido no CRM real). Antes ficava como pendência para conferir, mesmo salvo. Uma leitura só, nunca repete a gravação.
// 0.9.1.0: Estabilidade. Sentinela nota a troca de um encaixe ausente por outro (antes comparava objetos como texto). Selo do contrato com o horário da consulta, ↻ para consultar de novo só este contrato, leitura anterior mantida se a nova falhar, e releitura quando o contrato vinculado ao card muda. Registro central de falhas (sem dados do cliente) no diagnóstico único. Versão e identidade (137) num lugar só. Nenhuma regra de gravação mudou.
// 0.9.0.0: Card no centro e menos quebras. Sentinela do CRM: confere sozinha, só olhando a página, os encaixes do CRM (quadro, janelas Reagendar e Perdido, cabeçalho, tags, responsável, formulários) e avisa no card, no painel recolhido e em Ajustes → Diagnóstico quando algum muda. Faixa única no card (responsável e contrato numa linha, status e fila na mesma linha) e atalhos F (Feito, sem resposta), P (Próximo marcado) e C (Copiar dados). Painel enxuto: Meu dia, Ajustes e Mais ▾ (Cadência, Carteira, Lote). Contrato mais rápido: usa os dados que a Central já carregou e mostra o selo antes de ler a visualização. Sincronização com o Google Drive retirada; a análise de renovações continua local, com Parar/Retomar e Reler só o que mudou.
// 0.8.14.0: A janela Reagendar abre com a data e a hora do compromisso clicado (o CRM às vezes preenchia hoje às 09:00); o Gerenciador confere e corrige ao abrir. Reagendar pelo card não deixa mais o card preso: ao fechar a janela Reagendar (reagendando ou cancelando), se nada foi digitado no formulário, o Gerenciador fecha o bloco Programar próximo passo e limpa o "alterações não salvas" com a limpeza do próprio CRM. Painéis novos do card (WhatsApp e Assistente) recolhem logo que aparecem, no quadro seguinte à mudança do card, em vez de esperar o CRM parar de mexer (até 0,75 s); entre dois cliques no mesmo painel há uma pausa de 350 ms. Atualização dos cards do Kanban mais leve. Quando o CRM atualiza ou redesenha cards, a seleção no Kanban lê os cards uma vez por atualização (antes eram duas ou três, com o destaque de vencidos e as etapas do saneamento), não se redispara com as próprias caixas Selecionar e só reescreve a cor da caixa quando a marcação muda. Com a seleção desativada e sem destaque de vencidos, o Gerenciador não reage mais às atualizações do Kanban. Com a aba em segundo plano, sincroniza uma vez ao voltar. Nenhuma regra de gravação mudou.
// 0.8.13.2: Responsável reconhecido com o resumo do cabeçalho oculto. O CRM passou a esconder a linha "Responsável pela oportunidade" do cabeçalho do card; o Gerenciador lê essa linha mesmo oculta, e o registro, o Assumir card e a leitura voltam a funcionar.
// 0.8.13.1: Painéis continuam recolhidos depois de registrar uma atividade: cada redesenho do card recolhe de novo e, se o WhatsApp ficar travado pela metade, faz o mesmo reset de Atender pelo WhatsApp e recolhe.
// 0.8.13.0: Card como antes. Ao abrir um card, os painéis novos do CRM (Atendimento WhatsApp e Assistente Comercial) são recolhidos com os botões do próprio CRM. Abrir um deles manualmente vale até trocar de card. Nada é gravado.
// 0.8.12.1: tag desativada no CRM ("Thiago (Tag inativa)") continua reconhecida pelo ID ao assumir card e corrigir tag.
// 0.8.12.0: Cadência reconhecida pelo histórico do CRM. Card sem cadência neste navegador e com a nota "Retomada N/M" no histórico entra na tentativa da nota (data tirada da nota); cadência local atrás da nota avança sozinha. Nota antiga (antes do último registro local ou do encerramento) é ignorada. Só grava no navegador.
// 0.8.11.2: Incluir na cadência num card com compromisso conclui o compromisso atual e registra o novo (nota da cadência + compromisso da próxima tentativa), em vez de só mudar o prazo.
// 0.8.11.0: Agendar e reagendar num botão só: incluir, adiar, mover e retomar leem o card e decidem (sem compromisso → cria com nota; uma atividade → reagenda; várias → reagenda a próxima ação do cabeçalho). Na inclusão, a data da última tentativa vem com hoje quando o histórico não traz outra. Notas e reagendamentos da cadência levam a etapa atual e a próxima ("Próxima: tentativa N/M · canal · objetivo").
// 0.8.10.0: Meus sem compromisso → agenda (Carteira e Agenda): junta seus cards sem compromisso do Kanban carregado na fila de compromissos, até 50. Os reconhecidos só pela tag Caio passam antes pela Leitura, que abre o card sem gravar. Prévia, conferência e aprovação continuam iguais.
// 0.8.9.0: Faixa compacta no card. A cadência ocupa 3 linhas (sigla e tentativa, bolinhas das tentativas, o que fazer hoje, Feito sem resposta → data, Respondeu). Resultado e Perdido… ficam numa linha. Adiar, Sair da cadência, Preparar venda, Mensagens e Conferir Ganho vão para o menu ⋯. Nenhuma regra de gravação mudou.
// 0.8.8.0: Interface mais simples. As 11 abas viram 5 áreas por objetivo (Meu dia, Cadência, Carteira, Lote, Ajustes), com subáreas só onde há mais de uma tela. Meu dia ganha contadores clicáveis (retomadas, a classificar, vencidos, pendências) e o Próximo da fila mostra quantos faltam. Pendências aparecem como selo em Ajustes. Pausar/Parar só durante uma execução. Recolhido, o painel fica estreito e mostra as retomadas do dia. Diagnóstico único foi para Ajustes → Diagnóstico. Nenhuma regra de gravação mudou.
// 0.8.7.0: Resultados da cadência. Cada cadência encerrada (respondeu ou perdido) entra num registro local que dura 400 dias, com a tentativa em que o cliente respondeu e os dias usados. Proposta, negociação, assinatura ou pagamento registrados num card em cadência encerram como respondeu. A aba Cadência mostra, por cadência, taxa de resposta, em qual tentativa responderam, quanto cada tentativa converte entre os que chegaram nela e quantos viraram perdido; o Meu dia ganha uma linha de resumo dos últimos 30 dias.
// 0.8.6.1: HTTP 419 (token de segurança do CRM vencido) e 401 (sessão encerrada) não pausam mais com contador, porque esperar não resolve. O painel pede para recarregar a página (F5) e as rotinas ficam bloqueadas só nas abas abertas antes do erro; uma aba recarregada volta a funcionar. Pausas antigas gravadas por 419/401 são apagadas ao iniciar.
// 0.8.6.0: Card de renovação mostra se o contrato vinculado está assinado (verde) ou não (vermelho) e ganha "Copiar dados do atendimento": razão social, cidade/UF, data final, tipo, serviços, valor, pagamento, funcionários e a linha "Contato com" em branco, mais CNPJ, WhatsApp, e-mail e responsável para o fechamento. Só leitura; nada fica salvo.
// 0.8.5.2: Assumir card não para mais entre o responsável e a tag quando o CRM redesenha a agenda após a troca: relê o card por até 3 s e, se a agenda visível ainda mudar, aplica a tag e marca a agenda para conferência. O clique espera até 5 s pela trava e até 3 s pela Central ocupada antes de recusar.
// 0.8.5.1: Incluir na cadência um atendimento em andamento: a data da última tentativa vem do registro do último compromisso (editável) e a próxima fase pode mover o compromisso pendente, sempre com prévia. A faixa mostra a próxima fase já agendada e só pede ação no dia.
// 0.8.5.0: Cadência de retomadas: no card, a tentativa do dia, "Feito, sem resposta" registra a nota "Retomada N/M" e agenda a próxima pelo caminho validado do atendimento; Respondeu, Adiar, Sair e Perdido. Meu dia lista atrasadas, de hoje e perdido a confirmar; aba Cadência mostra a carteira ativa e os dias editáveis. Não monta nem envia mensagens.
// 0.8.4.1: Conferência de Ganho e Pagamentos não descarta o contrato novo de uma renovação. O contrato vinculado ao card só é ignorado quando começou antes da criação do card e não é o novo contrato do painel de renovação.
// 0.8.4.0: Meus vencidos com filtro por atraso, seleção em lote marcável, reconhecimento pela tag Caio, destaque no Kanban e consulta só dos responsáveis não identificados.
// 0.8.3.2: Agendar e reagendar próximas atividades sem o limite de 30 dias; aceita qualquer data futura válida.
// 0.8.3.1: Corrigir minha tag lê as tags do card em bootstrap.tags, formato atual da Central.
// 0.8.3.0: Ignora recusas do painel de indicações da Central e registra o endereço de cada 403 no diagnóstico.
// 0.8.2.9: Limpeza única das pausas antigas, limite para 403 repetidos e nova conferência da tag.
// 0.8.2.8: Isola recusas e falhas de conferência da operação individual.
// 0.8.2.7: Pausas por rotina e recuperação de confirmações por leitura.
// 0.8.2.6: Limites adaptativos, histórico recente e proteção contra avisos repetidos.
// 0.8.2.5: Paginação paralela por fila do Kanban.
// 0.8.2.4: Diagnóstico único com operações recentes e cartões anônimos.
// 0.8.2.3: Avisos de agenda por evento e fechamento rápido.
// 0.8.2.2: Atualiza a Central se o responsável já mudou no servidor.
// 0.8.2.1: Confirmações individuais sem repetir gravações.
// 0.8.2.0: Central compartilhada, restauração por JSON e conferência direta dos vencidos.
// 0.8.0.3: fila de renovações por tags e agenda, preservando o responsável do CRM.
// 0.8.0.2: silêncio prioriza 1 hora e fecha temporariamente avisos sem essa opção.
// 0.8.0.1: leitura local retomável e exportação independente da conexão.
// 0.8.0.0: integração pessoal opcional com Google Sheets e resultados.
// 0.7.10.0: central de sugestões de atendimento por faixa de vencimento.
// 0.7.9.0: análise de vencimentos no funil de Renovações.
// 0.7.8.1: adiar 1 hora ou fechar avisos, inclusive durante a passagem entre marcados.
// 0.7.8.0: venda pessoal no card, minuta comercial e conferência de parcelas.
// 0.7.7.0: retomar marcados, preservar compromisso futuro e conferir o valor da venda.
// 0.7.6.0: atendimento por card, mensagens para copiar e navegação manual entre marcados.
// 0.7.5.1: faturas com situação na coluna 11, capacidade no dia de origem e prévias atualizadas.
// 0.7.5.0: trava única, pendências duráveis, confirmação por atividade, privacidade,
// pausa entre cards, limites diários e conferência financeira antes de abrir Ganho.
// 0.7.2.1: Ganho confere em ~1 s (lê só faturas e contratos do cliente do card). Pagamentos lê 4 cards por vez e se atualiza
//   sozinho ao abrir Meu dia quando a leitura tem mais de 15 min. Card pago ganha a dica de usar "Ganho". Tudo só leitura.
// 0.7.2.0: botão "Ganho" na faixa Resultado. Confere contrato assinado e fatura paga do cliente e abre o Ganho do próprio CRM
//   com "Valor final" = valor integral do contrato. Você confere e salva no CRM; o gerenciador não grava o ganho.
// 0.7.1.0: Meu dia ganha "Pagamentos e contratos" (só leitura). Cards em Quente e Ag. Ass./PAG cruzados pelo cliente com a leitura completa
//   de faturas, contratos e clientes (venda atual = desde a criação do card): contrato não assinado, aguardando pagamento, vencido, pago (encaminhar tarefa e marcar ganho),
//   com valor do card x contrato x faturas. Lê as mesmas listagens das páginas Faturas e Contratos e o GET /load do card. Nada é gravado.
// 0.7.0.1: Perdido passa a ser marcado mesmo quando o CRM tira o card do Kanban logo após a perda (a faixa some junto).
//   Conferência só de leitura: Central aberta no mesmo card e status ativo "Perdido".
// 0.7.0.0: Meu dia (etapa 1 da central comercial). Faixa compacta "Resultado" no card: Aguardando retorno, Retomar em… e Perdido,
//   com prévia e confirmação; o bloco alto (Novo atendimento e Reagendar) fica em "Mais". Sem atendimento hoje, o resultado registra
//   o atendimento pelo mesmo caminho validado do Novo atendimento; com atendimento hoje, só classifica (Retomar usa o reagendamento
//   validado; Perdido só abre o formulário do próprio CRM). Aba Meu dia com Falta classificar. Pausar/Parar só durante execuções,
//   status com altura fixa e tema claro. Memória local só com número do card, datas e resultado.
// 0.6.9.7.0: lote espalha de verdade. O "máximo por dia" passa a contar o que já está em cada dia: prazos dos cards visíveis
//   no Kanban (fora os que vão ser movidos) + memória local do que os lotes anteriores gravaram (cards fora da tela).
//   A prévia mostra a ocupação considerada. Só leitura até a sua aprovação; nada muda na gravação.
// 0.6.9.6.0: lote mais rápido. Com o formulário comprovadamente limpo e sem nenhum modal, o lote passa direto para o próximo card
//   (mesmo clique nativo no card do Kanban; o CRM troca o card dentro da Central já aberta), sem fechar e reabrir.
//   Qualquer alteração pendente: fecha pelo X como antes. Aviso de descarte: "Continuar editando" e o lote para.
//   Após abrir, espera até 1,5 s o formulário ficar limpo (baseline do CRM) antes de desistir do card.
// 0.6.9.5.3: fechamento pelo X espera até 2,5 s a camada transitória sumir depois do recarregamento (lote parava com "controle encoberto").
// 0.6.9.5.2: Novo atendimento: quando a resposta do CRM chega e o histórico da tela não mostra o registro (defeito nativo B),
//   atualiza pelo servidor logo em seguida, em vez de esperar 6 s e fechar/reabrir. Sem condições, mantém o fechar/reabrir.
// 0.6.9.5.1: "sem requisição em andamento" passa a olhar só as requisições da Central (/opportunity_center/), não as consultas contínuas do CRM.
// 0.6.9.5.0: Concluir pendências e Novo atendimento conferem pelo histórico do servidor (GET /load), sem fechar e reabrir o card.
//   Só com formulário comprovadamente limpo e sem requisição nativa em andamento; em qualquer dúvida, volta ao fechar/reabrir de antes.
// 0.6.9.4.0: agilidade. Esperas reagem a mudanças da página (mesmas conferências e estabilidade); leitura de card mais leve;
//   painel rápido fica travado (não some) durante operações; Copiar telefone mais leve; tags esperam o indicador nativo em vez de 1,8 s fixos.
// 0.6.9.3.0: reagendamento em lote (aba Reagendar lote): prévia sem gravar, aprovação única, idempotência, para no primeiro item incerto.
// 0.6.9.2.1: aceita pendingActivityId residual do CRM (grava por cima, como o nativo); lápis não é mais exigido.
// 0.6.9.2.0: modal nativo direto, prova POST preservada, GET /load protegido para atualizar histórico. Sem reset de dirty ou descarte.
// 0.6.9.1.9 (substituída): restauração pontual da agenda após prova de gravação.
// 0.6.9.1.8: fechamento manual e bloqueio por card enquanto o histórico visível não confirma o prazo.
// 0.6.9.1.7: prova passiva do POST nativo + diagnóstico estrutural do GET; sem fechar a Central no reagendamento. Nenhuma requisição adicional.
// 0.6.9.1.6: leitura passiva do GET nativo da timeline.
// Confirmação de criação/conclusão permanece inalterada; Shadow Mode continua passivo nesses fluxos.
// 0.6.9.1: reagendamento individual por modal nativo, prova conservadora e diagnóstico ampliado.
// Registro rápido: WhatsApp e Aguardando retorno por padrão; prefere modelo local de mesmo nome.
// Shadow Mode permanece passivo; nenhuma promoção da via rápida.
// 0.6.8.1: bloqueio de áudio do Agenda360 vinculado ao modo Silêncio.
// 0.6.8: leitura de agenda tolerante a transições do Kanban; observador de avisos só durante execuções;
// rastreio nativo completo (rede, histórico após reabertura, atributos do card). Gravações e provas inalteradas.
