# Histórico de versões

O que mudou em cada versão do Gerenciador, da mais nova para a mais antiga. Até a 0.11.1.1 este texto ficava dentro do próprio script (27 KB em toda página do CRM). A partir da 0.12.0.0 fica só aqui.

## 0.17.0.0

**Cópia do histórico no Google Drive**, em Ajustes. Desligada até a pessoa escolher a pasta.
- Grava numa pasta do computador que o Google Drive sincroniza. Sem servidor e sem senha. Nada é enviado pelo Gerenciador: quem leva para a nuvem é o programa do Google.
- Um arquivo por assunto, com um registro por card e o mais novo sempre por cima: clientes abertos, vendas e perdas, contatos dos clientes (texto das notas), pagamentos e faturas, cadência, resultados da cadência e ajustes. O histórico comercial fica num arquivo por mês.
- Estes arquivos têm nome de cliente e texto das notas do CRM. Eles ficam só na pasta: no navegador, nada disso é salvo.
- Card que sai da lista do CRM continua no arquivo, com o dia em que saiu.
- Um minuto depois de uma mudança, só os arquivos que mudaram são regravados.
- Dois computadores na mesma pasta: vale o registro que mudou por último.
- Ao escolher uma pasta que já tem cópia, o que falta no navegador volta sozinho, sem duplicar. Vale para navegador limpo ou computador novo.
- Se o Chrome tirar a permissão da pasta, um aviso aparece em Hoje e um clique em Ajustes libera.
- Voltam para o navegador: histórico comercial, cadência (inclusive quem respondeu), resultados da cadência e ajustes. O resto é consulta, porque o CRM continua sendo a fonte.
- Os contatos dos clientes entram conforme os históricos são lidos do CRM; card que não mudou só entra na próxima leitura dele.

## 0.16.0.0

**Central de avisos.** Um sino na barra da janela, com o número de avisos sem ver, também quando ela está recolhida e nas outras páginas do CRM.
- Só entram contrato assinado pelo cliente e pagamento de fatura. Tarefa, comentário, anexo e fatura visualizada ficam de fora.
- Mostra quem assinou ou pagou, o contrato ou o valor, e a hora. Parcelas do mesmo cliente no mesmo dia ficam numa linha.
- **Visto** e **Marcar todas como vistas** marcam os mesmos avisos como lidos no CRM. O que é marcado no CRM some daqui. Os outros avisos do CRM não são mexidos.
- Confere a cada 2 minutos, numa aba só; com todas as abas escondidas, a cada 5. O CRM só atualiza o sino dele quando a página é recarregada.
- Os já vistos dos últimos 7 dias ficam embaixo, para consulta.

## 0.14.0.0

**Mensagem pronta com os textos aprovados pelo Caio em 28/12/2026.**
- Os seis textos são novos. Pagamento muda entre a cobrança que vence hoje e a atrasada, e Renovação entre o documento vencido e o que vai vencer, pela data.
- Saudação pelo horário de Brasília. Nome, empresa, serviço, valor e vencimento vêm do CRM quando ele tem, e podem ser trocados na ficha.
- Na Renovação, o órgão sai do documento: PGR, PCMSO e LTCAT; PGRSS e POP; PGRCC e PGRS.
- Quando o card não diz o serviço, ou diz algo fora da lista, a ficha pergunta com opções para clicar. Sem o que falta, a mensagem não é montada.

## 0.13.1.0

- **Duplicados**, novo botão na aba Clientes do Comercial. Mostra juntos os cards da mesma pessoa com o mesmo serviço, só entre os seus. Mesma pessoa com serviços diferentes não aparece.
- Cada caso traz o motivo: **Idênticos** (mesmo cadastro, mesmo serviço, até 1 hora entre um e outro), **Prováveis** (igual, mas falta o serviço em algum) e **Para conferir** (criados com mais tempo de diferença, só o nome igual ou serviços parecidos, como PCMSO e PCMSO-PGR).
- **Marcar os que sobram** marca só o card a mais dos idênticos, e nunca um que já foi trabalhado. Fica o que tem etapa, contato, compromisso ou tag; no empate, o mais antigo.
- Dali, Perdido abre com o motivo Duplicidade escolhido e avisa se a lista não deixaria nenhum card do cliente aberto. A confirmação continua sendo da pessoa.

## 0.13.0.0

**Resultados com os números do CRM.** Só leitura, nada novo é gravado.
- Vendas, valor, perdas e motivos vêm direto do CRM, sozinhos, ao abrir a aba. Antes dependiam do histórico guardado no navegador e de um botão que abria os cards um por um.
- Vendas e valor aparecem primeiro, comparados com os mesmos dias do mês anterior.
- Clientes procurados e propostas são contados pelos contatos registrados no histórico dos cards (notas "Retomada", WhatsApp, ligação e proposta), desde 16/12/2026. As respostas continuam só neste navegador.
- O andamento da leitura muda na tela enquanto ela acontece, com os números parciais. Falha mostra o motivo, mantém a última leitura e tenta de novo.
- Linha sem dado não vira mais barra zerada.

## 0.12.1.0

- Depois de gravar uma mudança em lote, os clientes marcados continuam marcados, para fazer outra mudança no mesmo grupo. Enquanto o grupo grava, os botões esperam. Perdidos saem da seleção.
- O link Desmarcar virou o botão **Limpar seleção**, que tira todos de uma vez.
- O que um atalho de Hoje marca sozinho (compromissos atrasados, sem a sua tag etc.) continua saindo da seleção depois de gravar.
- Resultados, "Por que você perdeu": os motivos têm o mesmo nome dos botões de Perdido. Quando a observação diz algo mais específico, como Empresa encerrada, isso aparece embaixo.

## 0.12.0.1

- Depois de gravar, o total no topo do Kanban não sobe mais. Acontecia com cliente que o quadro ainda não tinha carregado: a função do CRM o punha na tela e o somava de novo. Agora só é atualizado na tela o card que já está nela. Era só visual.

## 0.12.0.0 (27/12/2026, PR 85)

Versão da auditoria integral. **Não tem recurso novo nem mudança de aparência.** Detalhes em [auditoria-2026-12](auditoria-2026-12/RELATORIO-FINAL.md).

**Gravar**
- Registrar um atendimento usa o mesmo pedido do botão Registrar do CRM, sem abrir a cópia escondida da página: 3 pedidos em vez de 10. A cópia continua de reserva.
- Clique duplo, ou Enter segurado, não grava mais no cliente seguinte.
- Lotes de reagendar, etapa e perdidos são conferidos em bloco. Se algo mudou no card enquanto o lote esperava, ele não grava por cima.
- Um cliente só passa na frente do lote que ainda está gravando.
- Sem internet, ou com o CRM fora do ar, a fila espera inteira e volta sozinha. Card que o CRM recusa fica de lado, com o motivo, e os outros seguem.
- Para conferir ganhou Tentar as N de novo e Descartar as N.
- O navegador pergunta antes de fechar a página se ainda houver gravação esperando.

**Ler**
- A lista do dia aparece assim que o funil da tela é lido, sem esperar o outro: no CRM real, 2 segundos no Comercial em vez de 14.
- A leitura não usa mais a consulta mais lenta do CRM e só relê quem mudou. Uma aba lê por todas.
- Leitura que falha espera a hora marcada na tela e volta sozinha. Parar para de verdade, por 15 minutos.
- O que você faz pelos botões do próprio CRM aparece na janela na hora.

**CRM e computador**
- O modo lento só entra com resposta acima de 15 segundos, e as consultas que o CRM faz sozinho não contam.
- A primeira leitura de 600 cards ocupa 5 vezes menos o computador, e o card aberto, 8 vezes menos.

**Pagamentos**
- Fatura estranha não derruba a lista, fatura paga em parte mostra só o que falta, uma aba confere por todas e a tela diz a hora e o motivo quando falha. Visto tem volta. A conferência espera a leitura dos clientes terminar.

**Regras corrigidas**
- Sexta-feira Santa conta como feriado. Etapa criada ou renomeada no CRM é aceita. Aviso automático do CRM não conta como atendimento.

**Telas**
- Trocar de funil logo ao abrir não é mais desfeito. O Assistente Comercial aberto à mão não fecha mais sozinho.

## 0.11.1.1 (24/12/2026, PR 84)

Numa aba nova, os botões do card aberto não esperam mais a leitura da carteira e do Kanban: usam o que o próprio card já traz.

## 0.11.1.0 (24/12/2026, PR 83)

Fora da cadência, registrar um atendimento abre antes a data e a hora do próximo contato, já sugeridas e editáveis (padrão em Ajustes). Um cliente só grava na hora; os 6 s de Desfazer ficam só para o lote. A gravação ficou mais curta: o quadro escondido abre só o card e a resposta do CRM dispensa uma releitura.

## 0.11.0.2 (24/12/2026, PR 82)

Os botões do Gerenciador aparecem também no card aberto em outra aba, que o Kanban dela não carregou.

## 0.11.0.1 (24/12/2026, PR 81)

Junta a 0.10.15.0: a interface nova também usa o nome, os cards e a tag de quem está logado.

## 0.11.0.0

Interface nova. Uma janela com 4 abas (Hoje, Clientes, Cadência, Resultados) e Ajustes no ícone, no lugar do painel e da janela Cadência. Marcar clientes, na lista ou no Kanban, mostra as 6 ações: Reagendar, Pôr na cadência, Tag e responsável, Mudar etapa, Atender um por um e Perdido. Um botão grava, com 6 segundos para desfazer, e a gravação segue por trás. Os mesmos botões ficam dentro do card. Mover, Abrir e Recolher nunca deixam a janela sair da tela. O painel antigo volta em Ajustes.

## 0.10.15.0 (24/12/2026, PR 80)

O Gerenciador reconhece quem está logado no CRM. Filtros, Assumir card, tag e mensagens prontas passam a ser de quem está usando, e cada usuário tem os próprios dados salvos. Liberados: Caio e Paulo.

## 0.10.14.1 (24/12/2026, PR 79)

Filtrar e marcar também marca com Todos os atendentes, mostrando quantos são de cada um. O limite de marcados passa de 300 para 600.

## 0.10.14.0 (24/12/2026, PR 78)

Filtrar e marcar ganha a escolha de atendente (Amanda, Juliana, Thiago, Delmar, Paulo ou você) e de qualquer tag, para levar os cards de quem saiu direto para Perdidos. O tempo vira intervalo digitado (De e Até, em dias), no funil ou parado na etapa. Todos só conta, com o total de cada atendente.

## 0.10.13.0 (24/12/2026, PR 77)

Perdidos em lote aceita cards de outros responsáveis, sem assumir o card e sem trocar o responsável. A conferência mostra de quem é cada um. Se o CRM recusar, os de outros são pulados e os seus seguem.

## 0.10.12.0 (23/12/2026, PR 75)

Registrar no card usa a resposta do próprio CRM ("salvo com sucesso") como prova, conferindo número do card, do compromisso e data. Recusa para na hora; resposta perdida ou incompleta volta à conferência pelo histórico. O card é relido por trás depois de liberado.

## 0.10.11.0 (23/12/2026, PR 74)

O painel de WhatsApp do card, recolhido, não faz mais o CRM consultar o Z-PRO (12 a 18 s por vez, com todo o resto esperando). A consulta sai quando você abre o painel, e espera se o Gerenciador estiver gravando.

## 0.10.10.0 (23/12/2026, PR 73)

Abrir, atualizar e gravar num card ficam mais rápidos. O CRM pedia os Textos rápidos do card 3 ou 4 vezes iguais e respondia um por vez (até 18 s de fila); agora sai um pedido só e a resposta é reaproveitada por 5 min.

## 0.10.9.1 (23/12/2026, PR 72)

A conferência depois de gravar espera a resposta do CRM por até 60 s. Ele atende um pedido por vez e a atualização do card ficava atrás dos modelos de e-mail; aos 12 s o Gerenciador desistia e o card travava em Pendências com tudo gravado.

## 0.10.9.0 (23/12/2026, PR 71)

A cadência e os prazos sugeridos dentro do card pulam feriado nacional de data fixa, como a janela Cadência e o lote já faziam. Quem escolhe a data de um retorno combinado continua livre para usar o feriado. A conferência depois de gravar não espera mais a lista de modelos de e-mail do CRM, que demorava e travava o card em Pendências com tudo gravado.

## 0.10.8.0 (23/12/2026, PR 70)

O número do card aparece no quadro Cliente, dentro do card. Pôr na cadência, na janela Cadência, pergunta a última tentativa feita e a data (vem do último contato), grava a nota Retomada N/M no CRM, cria o compromisso da próxima e conclui o anterior. Antes só mudava a data do compromisso.

## 0.10.7.0 (23/12/2026, PR 69)

Reagendar em lote sem o Máximo por dia: todos os cards vão para a data escolhida (ou o próximo dia útil). Saem também as opções que só serviam ao limite, e a cadência deixa de ter limite por dia. Janela Cadência mais rápida: a carteira vem da leitura do Kanban, só os cards com contato desde 16/12/2026 (quando a Retomada passou a existir) ou já em cadência têm o histórico aberto, 3 por vez, e uma resposta lenta isolada não freia mais a leitura.

## 0.10.6.0 (22/12/2026, PR 68)

Filtrar e marcar (Carteira): conta os seus cards por tag, tempo no funil ou parado na etapa e etapa, aplica o filtro no Kanban, carrega todos e marca de uma vez. O limite de marcados passa de 200 para 300 e a retomada de Atender marcados aceita a mesma quantidade (antes, 50). Nada é gravado no CRM.

## 0.10.5.0 (22/12/2026, PR 67)

Perdidos em lote, com motivo do lote e troca por card.

## 0.10.4.0 (22/12/2026, PR 66)

Saneamento sem abrir os cards e sem o limite de 10.

## 0.10.3.0 (22/12/2026, PR 65)

Mais rápido: Cadência, lote e Adiar.

## 0.10.2.0 (22/12/2026, PR 64)

Meus atrasados reconhece os cards em que você é o responsável no CRM, mesmo sem a tag Caio. Ao abrir o lote, uma consulta em bloco (só leitura, até 100 cards por vez) confere o responsável dos atrasados carregados no Kanban. Os de outras pessoas continuam fora e, em caso de falha, vale a tag como antes.

## 0.10.1.0 (22/12/2026, PR 63)

Monitor de pagamentos no topo do Meu dia: mostra todo pagamento novo (atrasados primeiro) com o que falta na venda, quem ainda não pagou e um contador no painel. Confere sozinho a cada 15 minutos com o Kanban aberto. O pagamento sai sozinho quando o card está em Ganho e o contrato assinado; os outros saem no Visto. Só leitura no CRM.

## 0.10.0.1

Junta a janela nova com o Reagendar em lote rápido da 0.9.8.0.

## 0.10.0.0

Janela nova, aba Cadência (botão Cadência no painel): todos os clientes por tentativa, direto do histórico do CRM, com um clique por ação, 6 s para desfazer e gravação por trás em fila, conferida no servidor antes e depois. O painel antigo continua igual.

## 0.9.8.0 (22/12/2026, PR 62)

Lote mais rápido: o Reagendar em lote grava sem abrir o card, com o mesmo pedido do botão Reagendar do CRM. Cada card continua lido no servidor antes e relido depois; na dúvida, nada é reenviado. No teste real (22/12, 3 cards) foram 3 a 6 s por card, contra cerca de 38 s. A tela do lote não mudou.

## 0.9.7.0 (21/12/2026, PR 60)

Reagendar em lote com um botão: escolha a data e o máximo por dia, confirme uma vez e ele roda todos, sem o limite de 20 e sem a conferência e a autorização manuais (cada card continua conferido no servidor antes e depois de gravar). Quando o CRM demora a salvar, espera até 60 s e relê o card antes de decidir. HTTP 401, 403 ou 419: pausa, pede para recarregar a página e retoma de onde parou; um card só é reenviado depois de ler no servidor que o prazo antigo continua lá. Liberar em Pendências um card do lote retoma o lote sozinho.

## 0.9.6.2 (21/12/2026, PR 59)

Ações do card não esperam mais leituras longas de fundo. Os painéis WhatsApp e Assistente são recolhidos mesmo quando o CRM, lento por uma leitura em andamento, os monta depois dos 12 s (a vigia conta a partir de quando cada painel aparece, até 60 s); as leituras do card aberto (contrato, compromissos) passam à frente das leituras de fundo (Desempenho, Perdas, Renovações) na fila única; a lista do Desempenho é lida uma vez por página. Ler Kanban, Carregar carteira e as filas continuam congelando a faixa do card de propósito, porque elas mesmas comandam a tela do CRM.

## 0.9.6.1 (21/12/2026, PR 58)

Painel da cadência voltava sumido no CRM real: o CRM troca String.prototype.matchAll por uma versão quebrada e a leitura da data da Retomada (0.9.5.2) parava a faixa inteira. As buscas agora usam um laço próprio (reAll), também na leitura do contrato e das perdas.

## 0.9.6.0 (21/12/2026, PR 57)

Painel da cadência reformulado: linha de etapas com nome, data e estado (clicar consulta sem mudar nada; "Voltar à etapa atual"), etapa atual no centro com horário, orientação, "Sem retorno desde o primeiro contato" e atalhos Abrir WhatsApp, Copiar mensagem e Ligar (nenhum conta como tentativa). Próxima etapa já com data e hora calculadas (e a primeira vaga livre quando o dia está lotado) e dois botões fixos: "Sem retorno · Próximo passo" grava em um clique pelo mesmo caminho conferido do Confirmar, e "Respondeu" para a cadência na hora e mostra as opções no painel (Em negociação, Pediu retorno, Fechou negócio, Já renovou, Sem interesse, Outro motivo) com Desfazer. Histórico das Retomadas recolhível e menu ⋯ com Reagendar, Pular e Voltar etapa, Reiniciar, Sair, modo compacto e Configurar. F só põe o foco no botão principal.

## 0.9.6.0 (também)

WhatsApp do card volta a recolher depois de assumir ou registrar. O CRM ganhou um segundo botão Atender pelo WhatsApp (escondido) e o Gerenciador deixava o painel parado em "Preparando atendimento…". Agora usa o botão visível do cabeçalho. Nada novo é gravado.

## 0.9.5.2

Faixa da cadência sem labirinto: sempre aberta (sem Antecipar), com as fases numeradas e datadas, "Sem retorno desde a tentativa 1 (data)", o que fazer agora e os botões principais à vista: "✓ Tentativa N feita, sem retorno → próxima em [data]", Respondeu, Adiar… e Sair. A data escolhida não volta para a sugerida quando a faixa se redesenha. O aviso "Sem horário disponível" agora diz o motivo (data antes de amanhã, inválida ou dia lotado). A data da nota Retomada lida do histórico do CRM ignora o "Próximo passo" e usa a data do registro.

## 0.9.5.1 (21/12/2026, PR 55)

Reagendar meus atrasados fora da cadência. Meus vencidos (Lote → Reagendar lote) separa os cards com cadência ativa: eles aparecem sinalizados "em cadência" e não entram na marcação automática nem em Marcar todos (ainda dá para marcar à mão). O filtro padrão passa a ser Meus fora da cadência e o destaque no Kanban esmaece os em cadência. No Meu dia, o contador de vencidos mostra quantos estão fora da cadência e abre direto a lista pronta para o lote, e a seção Compromissos vencidos ganha o botão Reagendar meus atrasados fora da cadência. Nenhuma regra de gravação mudou.

## 0.9.5.0 (21/12/2026, PR 54)

Desempenho e funil (Mais ▾ → Desempenho): produtividade, funil dos cards trabalhados com taxas (conta à mostra), funil por etapas do CRM com tempo na etapa, ganhos e perdas do período com tempos e etapa antes da perda, filtros de período e funil, e a lista de cards por trás de cada número. As etapas vêm do histórico do próprio CRM (Alterações do sistema), lido só leitura e relido só para cards que mudaram; também traz os ganhos antigos e a etapa antes da perda das perdas importadas. Inclui a 0.9.4.1.

## 0.9.4.1 (21/12/2026, PR 53)

Conferir ganho e Preparar venda saem do menu ⋯ da faixa e ficam no cabeçalho do card, logo depois do botão Ganho do CRM. Se o CRM tirar o botão Ganho do cabeçalho, os dois voltam ao menu ⋯. Nenhuma regra de gravação mudou.

## 0.9.4.0 (20/12/2026, PR 52)

Motivos de perda. O motivo escolhido na janela Perdido do CRM é lido logo depois (só leitura), classificado nas categorias comerciais (o Outro pelo texto, que é descartado) e entra no histórico comercial. Área Perdas em Mais ▾: motivos por funil e período, depois de proposta, sem retorno, etapa antes da perda e valor potencial; importação das perdas antigas só leitura.

## 0.9.3.1 (20/12/2026, PR 51)

Histórico comercial abre também um banco que já existia vazio (sem a área de eventos), criando-a numa versão acima, em vez de falhar em todas as gravações.

## 0.9.3.0 (20/12/2026, PR 50)

Histórico de eventos comerciais no IndexedDB deste navegador (sphubs-eventos): cadência, tentativas, compromissos, reagendamentos, proposta, negociação, cobranças, contrato assinado, ganho e perdido, só com confirmação do CRM ou escolha do usuário. Id determinístico evita duplicar; falha não bloqueia o CRM. Linha e conferência em Ajustes → Diagnóstico.

## 0.9.2.0 (20/12/2026, PR 49)

Código organizado em src/ (22 pedaços por área) e montado por tools/montar.cjs no mesmo arquivo de sempre. O arquivo publicado é a mesma concatenação, byte a byte, da 0.9.1.1 (só a versão muda). Nenhuma regra mudou.

## 0.9.1.1 (20/12/2026, PR 48)

Reagendar num card com várias atividades confirma pelo servidor quando o reagendado fica depois de outro compromisso: resposta do CRM com a mesma atividade e leitura da Central com ela pendente, sua, no novo prazo (conferido no CRM real). Antes ficava como pendência para conferir, mesmo salvo. Uma leitura só, nunca repete a gravação.

## 0.9.1.0 (20/12/2026, PR 47)

Estabilidade. Sentinela nota a troca de um encaixe ausente por outro (antes comparava objetos como texto). Selo do contrato com o horário da consulta, ↻ para consultar de novo só este contrato, leitura anterior mantida se a nova falhar, e releitura quando o contrato vinculado ao card muda. Registro central de falhas (sem dados do cliente) no diagnóstico único. Versão e identidade (137) num lugar só. Nenhuma regra de gravação mudou.

## 0.9.0.0 (20/12/2026, PR 46)

Card no centro e menos quebras. Sentinela do CRM: confere sozinha, só olhando a página, os encaixes do CRM (quadro, janelas Reagendar e Perdido, cabeçalho, tags, responsável, formulários) e avisa no card, no painel recolhido e em Ajustes → Diagnóstico quando algum muda. Faixa única no card (responsável e contrato numa linha, status e fila na mesma linha) e atalhos F (Feito, sem resposta), P (Próximo marcado) e C (Copiar dados). Painel enxuto: Meu dia, Ajustes e Mais ▾ (Cadência, Carteira, Lote). Contrato mais rápido: usa os dados que a Central já carregou e mostra o selo antes de ler a visualização. Sincronização com o Google Drive retirada; a análise de renovações continua local, com Parar/Retomar e Reler só o que mudou.

## 0.8.14.0 (20/12/2026, PR 45)

A janela Reagendar abre com a data e a hora do compromisso clicado (o CRM às vezes preenchia hoje às 09:00); o Gerenciador confere e corrige ao abrir. Reagendar pelo card não deixa mais o card preso: ao fechar a janela Reagendar (reagendando ou cancelando), se nada foi digitado no formulário, o Gerenciador fecha o bloco Programar próximo passo e limpa o "alterações não salvas" com a limpeza do próprio CRM. Painéis novos do card (WhatsApp e Assistente) recolhem logo que aparecem, no quadro seguinte à mudança do card, em vez de esperar o CRM parar de mexer (até 0,75 s); entre dois cliques no mesmo painel há uma pausa de 350 ms. Atualização dos cards do Kanban mais leve. Quando o CRM atualiza ou redesenha cards, a seleção no Kanban lê os cards uma vez por atualização (antes eram duas ou três, com o destaque de vencidos e as etapas do saneamento), não se redispara com as próprias caixas Selecionar e só reescreve a cor da caixa quando a marcação muda. Com a seleção desativada e sem destaque de vencidos, o Gerenciador não reage mais às atualizações do Kanban. Com a aba em segundo plano, sincroniza uma vez ao voltar. Nenhuma regra de gravação mudou.

## 0.8.13.2 (18/12/2026, PR 44)

Responsável reconhecido com o resumo do cabeçalho oculto. O CRM passou a esconder a linha "Responsável pela oportunidade" do cabeçalho do card; o Gerenciador lê essa linha mesmo oculta, e o registro, o Assumir card e a leitura voltam a funcionar.

## 0.8.13.1 (18/12/2026, PR 43)

Painéis continuam recolhidos depois de registrar uma atividade: cada redesenho do card recolhe de novo e, se o WhatsApp ficar travado pela metade, faz o mesmo reset de Atender pelo WhatsApp e recolhe.

## 0.8.13.0 (18/12/2026, PR 42)

Card como antes. Ao abrir um card, os painéis novos do CRM (Atendimento WhatsApp e Assistente Comercial) são recolhidos com os botões do próprio CRM. Abrir um deles manualmente vale até trocar de card. Nada é gravado.

## 0.8.12.1 (18/12/2026, PR 39)

Tag desativada no CRM ("Thiago (Tag inativa)") continua reconhecida pelo ID ao assumir card e corrigir tag.

## 0.8.12.0 (18/12/2026, PR 41)

Cadência reconhecida pelo histórico do CRM. Card sem cadência neste navegador e com a nota "Retomada N/M" no histórico entra na tentativa da nota (data tirada da nota); cadência local atrás da nota avança sozinha. Nota antiga (antes do último registro local ou do encerramento) é ignorada. Só grava no navegador.

## 0.8.11.2 (17/12/2026, PR 40)

Incluir na cadência num card com compromisso conclui o compromisso atual e registra o novo (nota da cadência + compromisso da próxima tentativa), em vez de só mudar o prazo.

## 0.8.11.0 (17/12/2026, PR 38)

Agendar e reagendar num botão só: incluir, adiar, mover e retomar leem o card e decidem (sem compromisso → cria com nota; uma atividade → reagenda; várias → reagenda a próxima ação do cabeçalho). Na inclusão, a data da última tentativa vem com hoje quando o histórico não traz outra. Notas e reagendamentos da cadência levam a etapa atual e a próxima ("Próxima: tentativa N/M · canal · objetivo").

## 0.8.10.0 (17/12/2026, PR 37)

Meus sem compromisso → agenda (Carteira e Agenda): junta seus cards sem compromisso do Kanban carregado na fila de compromissos, até 50. Os reconhecidos só pela tag Caio passam antes pela Leitura, que abre o card sem gravar. Prévia, conferência e aprovação continuam iguais.

## 0.8.9.0 (16/12/2026, PR 36)

Faixa compacta no card. A cadência ocupa 3 linhas (sigla e tentativa, bolinhas das tentativas, o que fazer hoje, Feito sem resposta → data, Respondeu). Resultado e Perdido… ficam numa linha. Adiar, Sair da cadência, Preparar venda, Mensagens e Conferir Ganho vão para o menu ⋯. Nenhuma regra de gravação mudou.

## 0.8.8.0 (16/12/2026, PR 35)

Interface mais simples. As 11 abas viram 5 áreas por objetivo (Meu dia, Cadência, Carteira, Lote, Ajustes), com subáreas só onde há mais de uma tela. Meu dia ganha contadores clicáveis (retomadas, a classificar, vencidos, pendências) e o Próximo da fila mostra quantos faltam. Pendências aparecem como selo em Ajustes. Pausar/Parar só durante uma execução. Recolhido, o painel fica estreito e mostra as retomadas do dia. Diagnóstico único foi para Ajustes → Diagnóstico. Nenhuma regra de gravação mudou.

## 0.8.7.0 (16/12/2026, PR 34)

Resultados da cadência. Cada cadência encerrada (respondeu ou perdido) entra num registro local que dura 400 dias, com a tentativa em que o cliente respondeu e os dias usados. Proposta, negociação, assinatura ou pagamento registrados num card em cadência encerram como respondeu. A aba Cadência mostra, por cadência, taxa de resposta, em qual tentativa responderam, quanto cada tentativa converte entre os que chegaram nela e quantos viraram perdido; o Meu dia ganha uma linha de resumo dos últimos 30 dias.

## 0.8.6.1 (16/12/2026, PR 33)

HTTP 419 (token de segurança do CRM vencido) e 401 (sessão encerrada) não pausam mais com contador, porque esperar não resolve. O painel pede para recarregar a página (F5) e as rotinas ficam bloqueadas só nas abas abertas antes do erro; uma aba recarregada volta a funcionar. Pausas antigas gravadas por 419/401 são apagadas ao iniciar.

## 0.8.6.0 (16/12/2026, PR 32)

Card de renovação mostra se o contrato vinculado está assinado (verde) ou não (vermelho) e ganha "Copiar dados do atendimento": razão social, cidade/UF, data final, tipo, serviços, valor, pagamento, funcionários e a linha "Contato com" em branco, mais CNPJ, WhatsApp, e-mail e responsável para o fechamento. Só leitura; nada fica salvo.

## 0.8.5.2

Assumir card não para mais entre o responsável e a tag quando o CRM redesenha a agenda após a troca: relê o card por até 3 s e, se a agenda visível ainda mudar, aplica a tag e marca a agenda para conferência. O clique espera até 5 s pela trava e até 3 s pela Central ocupada antes de recusar.

## 0.8.5.1

Incluir na cadência um atendimento em andamento: a data da última tentativa vem do registro do último compromisso (editável) e a próxima fase pode mover o compromisso pendente, sempre com prévia. A faixa mostra a próxima fase já agendada e só pede ação no dia.

## 0.8.5.0

Cadência de retomadas: no card, a tentativa do dia, "Feito, sem resposta" registra a nota "Retomada N/M" e agenda a próxima pelo caminho validado do atendimento; Respondeu, Adiar, Sair e Perdido. Meu dia lista atrasadas, de hoje e perdido a confirmar; aba Cadência mostra a carteira ativa e os dias editáveis. Não monta nem envia mensagens.

## 0.8.4.1

Conferência de Ganho e Pagamentos não descarta o contrato novo de uma renovação. O contrato vinculado ao card só é ignorado quando começou antes da criação do card e não é o novo contrato do painel de renovação.

## 0.8.4.0

Meus vencidos com filtro por atraso, seleção em lote marcável, reconhecimento pela tag Caio, destaque no Kanban e consulta só dos responsáveis não identificados.

## 0.8.3.2

Agendar e reagendar próximas atividades sem o limite de 30 dias; aceita qualquer data futura válida.

## 0.8.3.1

Corrigir minha tag lê as tags do card em bootstrap.tags, formato atual da Central.

## 0.8.3.0

Ignora recusas do painel de indicações da Central e registra o endereço de cada 403 no diagnóstico.

## 0.8.2.9

Limpeza única das pausas antigas, limite para 403 repetidos e nova conferência da tag.

## 0.8.2.8

Isola recusas e falhas de conferência da operação individual.

## 0.8.2.7

Pausas por rotina e recuperação de confirmações por leitura.

## 0.8.2.6

Limites adaptativos, histórico recente e proteção contra avisos repetidos.

## 0.8.2.5

Paginação paralela por fila do Kanban.

## 0.8.2.4

Diagnóstico único com operações recentes e cartões anônimos.

## 0.8.2.3

Avisos de agenda por evento e fechamento rápido.

## 0.8.2.2

Atualiza a Central se o responsável já mudou no servidor.

## 0.8.2.1

Confirmações individuais sem repetir gravações.

## 0.8.2.0

Central compartilhada, restauração por JSON e conferência direta dos vencidos.

## 0.8.0.3

Fila de renovações por tags e agenda, preservando o responsável do CRM.

## 0.8.0.2

Silêncio prioriza 1 hora e fecha temporariamente avisos sem essa opção.

## 0.8.0.1

Leitura local retomável e exportação independente da conexão.

## 0.8.0.0

Integração pessoal opcional com Google Sheets e resultados.

## 0.7.10.0

Central de sugestões de atendimento por faixa de vencimento.

## 0.7.9.0

Análise de vencimentos no funil de Renovações.

## 0.7.8.1

Adiar 1 hora ou fechar avisos, inclusive durante a passagem entre marcados.

## 0.7.8.0

Venda pessoal no card, minuta comercial e conferência de parcelas.

## 0.7.7.0

Retomar marcados, preservar compromisso futuro e conferir o valor da venda.

## 0.7.6.0

Atendimento por card, mensagens para copiar e navegação manual entre marcados.

## 0.7.5.1

Faturas com situação na coluna 11, capacidade no dia de origem e prévias atualizadas.

## 0.7.5.0

Trava única, pendências duráveis, confirmação por atividade, privacidade, pausa entre cards, limites diários e conferência financeira antes de abrir Ganho.

## 0.7.2.1

Ganho confere em ~1 s (lê só faturas e contratos do cliente do card). Pagamentos lê 4 cards por vez e se atualiza sozinho ao abrir Meu dia quando a leitura tem mais de 15 min. Card pago ganha a dica de usar "Ganho". Tudo só leitura.

## 0.7.2.0

Botão "Ganho" na faixa Resultado. Confere contrato assinado e fatura paga do cliente e abre o Ganho do próprio CRM com "Valor final" = valor integral do contrato. Você confere e salva no CRM; o gerenciador não grava o ganho.

## 0.7.1.0

Meu dia ganha "Pagamentos e contratos" (só leitura). Cards em Quente e Ag. Ass./PAG cruzados pelo cliente com a leitura completa de faturas, contratos e clientes (venda atual = desde a criação do card): contrato não assinado, aguardando pagamento, vencido, pago (encaminhar tarefa e marcar ganho), com valor do card x contrato x faturas. Lê as mesmas listagens das páginas Faturas e Contratos e o GET /load do card. Nada é gravado.

## 0.7.0.1

Perdido passa a ser marcado mesmo quando o CRM tira o card do Kanban logo após a perda (a faixa some junto). Conferência só de leitura: Central aberta no mesmo card e status ativo "Perdido".

## 0.7.0.0

Meu dia (etapa 1 da central comercial). Faixa compacta "Resultado" no card: Aguardando retorno, Retomar em… e Perdido, com prévia e confirmação; o bloco alto (Novo atendimento e Reagendar) fica em "Mais". Sem atendimento hoje, o resultado registra o atendimento pelo mesmo caminho validado do Novo atendimento; com atendimento hoje, só classifica (Retomar usa o reagendamento validado; Perdido só abre o formulário do próprio CRM). Aba Meu dia com Falta classificar. Pausar/Parar só durante execuções, status com altura fixa e tema claro. Memória local só com número do card, datas e resultado.

## 0.6.9.7.0

Lote espalha de verdade. O "máximo por dia" passa a contar o que já está em cada dia: prazos dos cards visíveis no Kanban (fora os que vão ser movidos) + memória local do que os lotes anteriores gravaram (cards fora da tela). A prévia mostra a ocupação considerada. Só leitura até a sua aprovação; nada muda na gravação.

## 0.6.9.6.0

Lote mais rápido. Com o formulário comprovadamente limpo e sem nenhum modal, o lote passa direto para o próximo card (mesmo clique nativo no card do Kanban; o CRM troca o card dentro da Central já aberta), sem fechar e reabrir. Qualquer alteração pendente: fecha pelo X como antes. Aviso de descarte: "Continuar editando" e o lote para. Após abrir, espera até 1,5 s o formulário ficar limpo (baseline do CRM) antes de desistir do card.

## 0.6.9.5.3

Fechamento pelo X espera até 2,5 s a camada transitória sumir depois do recarregamento (lote parava com "controle encoberto").

## 0.6.9.5.2

Novo atendimento: quando a resposta do CRM chega e o histórico da tela não mostra o registro (defeito nativo B), atualiza pelo servidor logo em seguida, em vez de esperar 6 s e fechar/reabrir. Sem condições, mantém o fechar/reabrir.

## 0.6.9.5.1

"sem requisição em andamento" passa a olhar só as requisições da Central (/opportunity_center/), não as consultas contínuas do CRM.

## 0.6.9.5.0

Concluir pendências e Novo atendimento conferem pelo histórico do servidor (GET /load), sem fechar e reabrir o card. Só com formulário comprovadamente limpo e sem requisição nativa em andamento; em qualquer dúvida, volta ao fechar/reabrir de antes.

## 0.6.9.4.0

Agilidade. Esperas reagem a mudanças da página (mesmas conferências e estabilidade); leitura de card mais leve; painel rápido fica travado (não some) durante operações; Copiar telefone mais leve; tags esperam o indicador nativo em vez de 1,8 s fixos.

## 0.6.9.3.0

Reagendamento em lote (aba Reagendar lote): prévia sem gravar, aprovação única, idempotência, para no primeiro item incerto.

## 0.6.9.2.1

Aceita pendingActivityId residual do CRM (grava por cima, como o nativo); lápis não é mais exigido.

## 0.6.9.2.0

Modal nativo direto, prova POST preservada, GET /load protegido para atualizar histórico. Sem reset de dirty ou descarte.

## 0.6.9.1.9 (substituída)

Restauração pontual da agenda após prova de gravação.

## 0.6.9.1.8

Fechamento manual e bloqueio por card enquanto o histórico visível não confirma o prazo.

## 0.6.9.1.7

Prova passiva do POST nativo + diagnóstico estrutural do GET; sem fechar a Central no reagendamento. Nenhuma requisição adicional.

## 0.6.9.1.6

Leitura passiva do GET nativo da timeline. Confirmação de criação/conclusão permanece inalterada; Shadow Mode continua passivo nesses fluxos.

## 0.6.9.1

Reagendamento individual por modal nativo, prova conservadora e diagnóstico ampliado. Registro rápido: WhatsApp e Aguardando retorno por padrão; prefere modelo local de mesmo nome. Shadow Mode permanece passivo; nenhuma promoção da via rápida.

## 0.6.8.1

Bloqueio de áudio do Agenda360 vinculado ao modo Silêncio.

## 0.6.8

Leitura de agenda tolerante a transições do Kanban; observador de avisos só durante execuções; rastreio nativo completo (rede, histórico após reabertura, atributos do card). Gravações e provas inalteradas.
