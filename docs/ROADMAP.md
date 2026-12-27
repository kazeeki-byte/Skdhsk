# Roadmap do Gerenciador

Escrito em 25/12/2026, depois das duas auditorias. **É só planejamento: nada daqui foi começado.** A ordem é uma recomendação. Você escolhe o que entra e quando.

Substitui o plano pós 0.9, guardado em [arquivo/ROADMAP-POS-0.9.md](arquivo/ROADMAP-POS-0.9.md).

## Como escolhi

Olhei para o seu dia: um vendedor, dois funis, dezenas de contatos, duas telas. Uma ideia só entrou se fizer pelo menos uma destas coisas:

- fazer você falar antes com quem tem mais chance de fechar;
- tirar um passo que você repete dezenas de vezes;
- achar dinheiro que hoje passa sem ser visto.

Todas respeitam os limites do projeto: sem servidor, sem custo mensal, sem depender da equipe do CRM e sem enviar mensagem sozinho.

**Esforço** é relativo: pequeno (uma versão curta), médio (uma versão inteira) ou grande (mais de uma versão). "Falta descobrir" é o que precisa ser visto no CRM real, só com leitura, antes de prometer.

**Versões.** Primeiro a 0.12, em uso por alguns dias. Depois, uma ideia por versão, na ordem que você escolher: 0.13, 0.14 e assim por diante. Correção muda só o último número. A 1.0 fica para quando o painel antigo sair (item 10) e os seus dados tiverem cópia (item 4).

## Resumo

| # | Ideia | Prazo | Esforço | Impacto comercial | Falta descobrir |
|---|---|---|---|---|---|
| 1 | Aviso de lead novo na hora | curto | pequeno | alto | o que a consulta do CRM traz |
| 2 | Contratos esperando assinatura | curto | pequeno | alto | nada essencial |
| 3 | Quantos contatos há em cada dia | curto | pequeno | médio | nada |
| 4 | Medir no uso real e cópia dos dados | curto | pequeno | indireto | nada |
| 5 | Mensagem enviada já vira tentativa | médio | médio | alto | como o WhatsApp do CRM envia |
| 6 | Uma fila só para o dia | médio | médio | alto | nada |
| 7 | Contrato vencendo sem card de renovação | médio | médio | alto | de quem são os contratos da lista |
| 8 | Perdidos que voltam na hora certa | médio | médio | alto | o que o CRM permite fazer com card perdido |
| 9 | Janela solta na segunda tela | médio | médio | médio | nada |
| 10 | Aposentar o painel antigo | médio | grande | indireto | se você ainda usa algo dele |
| 11 | Ficha de SST pelo CNPJ | longo | médio | médio | se o CRM deixa consultar fora dele |
| 12 | Venda adicional para quem já é cliente | longo | grande | alto | se os serviços estão legíveis nos contratos |
| 13 | Melhor hora para falar | longo | pequeno | baixo a médio | meses de registros |

---

## Curto prazo

### 1. Aviso de lead novo na hora
- **Problema:** lead novo esfria rápido, e você só o vê quando olha o Kanban.
- **Hoje:** o próprio CRM pergunta a cada 30 segundos se chegou oportunidade nova, em cada aba à vista. O Gerenciador ignora essa resposta.
- **Como funcionaria:** com o Kanban à vista, o Gerenciador escuta a resposta que já passa pela página. Com a aba escondida o CRM para de perguntar, e o Gerenciador pergunta no lugar dele, uma vez por minuto e numa aba só. Chegou lead, aparece um aviso do Windows com o nome, mesmo com você em outra janela ou no outro monitor. Um clique abre o card com a mensagem de primeiro contato pronta para copiar.
- **Benefício:** responder em minutos, sem ficar olhando a tela.
- **Exemplo:** você está no WhatsApp com um cliente. Chega um lead às 10h12. Às 10h14 você já respondeu.
- **Impacto na produtividade:** médio. Acaba a conferência do Kanban de tempos em tempos.
- **Impacto comercial:** alto. Num [levantamento com 1,25 milhão de leads de empresas dos Estados Unidos](https://www.smartcompany.com.au/marketing/20110704-are-you-letting-online-leads-go-cold/), quem ligou em até uma hora teve quase 7 vezes mais chance de uma conversa de verdade com quem decide do que quem esperou uma hora a mais. É de 2011 e de outro mercado: vale como direção, não como promessa.
- **Viabilidade:** boa. **Compatibilidade:** nenhum pedido a mais com o Kanban à vista; um pedido leve por minuto com a aba escondida. O aviso do Windows precisa que você permita uma vez, no navegador.
- **Dependências:** ver, só com leitura, o que essa consulta devolve.
- **Complexidade:** baixa. **Esforço:** pequeno. **Prioridade:** 1. **Custo:** nenhum.
- **Limitações:** só com o Kanban aberto em alguma aba.
- **Aceito quando:** um lead novo gera um aviso só, em até 1 minuto e meio, com várias abas abertas, e nunca avisa card que já estava lá.
- **Como validar:** CRM fictício e, depois, uma semana de uso contando quantos avisos vieram e em quanto tempo você respondeu.
- **Por que nesta posição:** é a que mais rende por hora de trabalho. A informação já chega à página e hoje não é usada.

### 2. Contratos esperando assinatura
- **Problema:** contrato enviado e não assinado depende da sua memória.
- **Hoje:** o monitor avisa pagamento. A assinatura só aparece quando você abre o card, e só em Renovações.
- **Como funcionaria:** a mesma tela de pagamentos ganha duas listas: "Assinou e falta pagar" e "Enviado há 2 dias ou mais, sem assinatura". Cada linha tem Abrir card e Cobrei assinatura, que já existem.
- **Benefício:** ninguém fica parado na última etapa.
- **Exemplo:** segunda de manhã: "3 contratos sem assinatura desde quinta". Três cobranças em dois minutos.
- **Impacto na produtividade:** médio. **Impacto comercial:** alto: são as vendas mais perto de fechar.
- **Viabilidade:** boa. A lista de contratos do CRM traz "Assinado" ou "Não assinado", 100 por pedido, em cerca de 1 segundo (medido).
- **Compatibilidade:** usa o caminho do monitor atual, com uma aba conferindo por todas. São 1 ou 2 pedidos a mais a cada 15 minutos.
- **Dependências:** nenhuma nova. **Complexidade:** baixa. **Esforço:** pequeno. **Prioridade:** 2. **Custo:** nenhum.
- **Limitações:** a lista parece trazer contratos da empresa toda; é preciso cruzar com os seus clientes.
- **Aceito quando:** contrato assinado sai da lista na conferência seguinte, e nenhum contrato de outro vendedor aparece.
- **Como validar:** comparar a lista com 10 contratos conferidos à mão.
- **Por que nesta posição:** reaproveita quase tudo do monitor e mexe com dinheiro que já está quase dentro.

### 3. Quantos contatos há em cada dia
- **Problema:** você escolhe a data do retorno sem saber que aquele dia já está cheio.
- **Hoje:** o campo de data não diz nada. O lote joga todos no mesmo dia, como você pediu.
- **Como funcionaria:** ao lado da data, "seg 28/12, 31 contatos", e as opções seguintes com o número de cada uma. **Só informa. Não limita nem redistribui**, porque você já decidiu que não quer limite.
- **Benefício:** dias mais parelhos sem fazer conta.
- **Exemplo:** você ia pôr 20 na segunda, vê 45 marcados, e escolhe terça, com 12.
- **Impacto na produtividade:** médio. **Impacto comercial:** médio: menos retorno vencido.
- **Viabilidade:** alta. As datas de todos os cards já estão na memória. **Compatibilidade:** nenhum pedido a mais.
- **Dependências:** nenhuma. **Complexidade:** baixa. **Esforço:** pequeno. **Prioridade:** 3. **Custo:** nenhum.
- **Limitações:** conta só os cards do funil aberto, a menos que os dois tenham sido lidos.
- **Aceito quando:** o número bate com o do Kanban filtrado naquele dia.
- **Como validar:** teste rápido da conta e conferência em 5 dias.
- **Por que nesta posição:** a mais barata de todas e sem risco.

### 4. Medir no uso real e cópia dos dados
- **Problema:** a leitura foi medida no seu CRM, mas os tempos de gravação desta auditoria são simulados. E o seu histórico comercial vive num navegador só.
- **Hoje:** o diagnóstico guarda falhas, não tempos. Trocar de computador ou limpar o navegador apaga o histórico.
- **Como funcionaria:** duas coisas pequenas em Ajustes. "Tempos desta semana" mostra quanto cada tipo de gravação levou de verdade. "Baixar cópia" e "Trazer cópia" salvam e devolvem os seus dados num arquivo.
- **Benefício:** decisões com número real, e nada se perde numa troca de computador.
- **Exemplo:** "Registrar atendimento: metade em até 2,1 s, 9 em cada 10 em até 4 s, 312 gravações."
- **Impacto na produtividade:** indireto. **Impacto comercial:** indireto.
- **Viabilidade:** alta. **Compatibilidade:** tudo no navegador. **Dependências:** a 0.12 publicada.
- **Complexidade:** baixa. **Esforço:** pequeno. **Prioridade:** 4. **Custo:** nenhum.
- **Limitações:** a cópia é manual. O arquivo tem nomes de etapas e números de card, sem telefone nem documento.
- **Aceito quando:** apagar os dados e trazer a cópia devolve os mesmos números em Resultados.
- **Como validar:** ida e volta num navegador limpo.
- **Por que nesta posição:** é o que permite julgar todas as outras com fatos.

---

## Médio prazo

### 5. Mensagem enviada já vira tentativa
- **Problema:** você manda a mensagem e depois registra que mandou. É o passo mais repetido do dia.
- **Hoje:** copia a mensagem pronta, abre a conversa, cola, envia, volta e clica em Não respondeu.
- **Como funcionaria:** quando **você** envia uma mensagem pelo WhatsApp do CRM, o Gerenciador percebe e oferece no card: "Registrar como 3ª tentativa e marcar para quarta?". Um clique. Ele não envia nada sozinho.
- **Benefício:** um passo a menos por contato, e nenhuma tentativa esquecida.
- **Exemplo:** 60 contatos num dia são 60 registros que deixam de ser lembrados.
- **Impacto na produtividade:** alto. **Impacto comercial:** alto: a cadência anda porque foi registrada.
- **Viabilidade:** provável. O Gerenciador já percebe quando você usa o botão Registrar do CRM, da mesma forma.
- **Compatibilidade:** sem pedido a mais para perceber; a gravação é a de hoje.
- **Dependências:** ver no CRM real que pedido a página faz ao enviar. Se a conversa ficar num quadro de outro site, o navegador não deixa ver, e a ideia vira "registrar ao copiar a mensagem pronta".
- **Complexidade:** média. **Esforço:** médio. **Prioridade:** 5. **Custo:** nenhum.
- **Limitações:** não vê mensagem enviada pelo celular ou pelo WhatsApp Web.
- **Aceito quando:** nenhuma sugestão aparece sem envio seu, e um envio nunca gera dois registros.
- **Como validar:** CRM fictício e um dia de uso comparando envios e registros.
- **Por que nesta posição:** talvez o maior ganho de tempo da lista, mas depende de uma descoberta. Por isso não abre o curto prazo.

### 6. Uma fila só para o dia
- **Problema:** você decide o tempo todo quem é o próximo, entre dois funis e várias listas.
- **Hoje:** Hoje mostra o próximo da cadência de um funil e, à parte, atrasados, pagamentos e renovações.
- **Como funcionaria:** uma lista única, dos dois funis, na ordem de valer a pena, sempre com o motivo escrito: "assinou e não pagou", "contrato vence em 12 dias", "proposta há 3 dias sem resposta", "3ª tentativa de hoje". Você pode pular ou deixar para depois.
- **Benefício:** abrir, atender, próximo. Sem escolher.
- **Exemplo:** às 9h a lista tem 34 nomes, com os 5 mais perto de fechar em cima.
- **Impacto na produtividade:** alto. **Impacto comercial:** alto.
- **Viabilidade:** alta: usa o que já é lido. **Compatibilidade:** sem pedido novo, além de ler o outro funil, o que já acontece ao trocar.
- **Dependências:** a 2 deixa a fila bem melhor. A ordem precisa ser combinada com você.
- **Complexidade:** média. **Esforço:** médio. **Prioridade:** 6. **Custo:** nenhum.
- **Limitações:** a ordem é uma regra simples, à vista, não adivinhação.
- **Aceito quando:** você concorda com os 10 primeiros em 4 de 5 manhãs.
- **Como validar:** mostrar a ordem ao lado da tela atual por uma semana, sem trocar nada.
- **Por que nesta posição:** é a espinha do dia, e fica melhor depois da 1 e da 2.

### 7. Contrato vencendo sem card de renovação
- **Problema:** cliente cujo contrato vence e que não tem card em Renovações some sem ninguém perceber.
- **Hoje:** a leitura de renovações parte dos cards. Quem não tem card não é visto.
- **Como funcionaria:** o caminho contrário: parte dos contratos que vencem nos próximos 60 dias e aponta os que não têm card aberto.
- **Benefício:** renovação que hoje se perderia em silêncio.
- **Exemplo:** "4 contratos vencem até 28/02 e não têm card."
- **Impacto na produtividade:** baixo. **Impacto comercial:** alto: renovar custa menos do que vender de novo.
- **Viabilidade:** boa. A lista de contratos é rápida (100 por segundo, medido) e traz as datas.
- **Compatibilidade:** leitura sob demanda, uma vez por semana. **Dependências:** saber de quem é cada contrato: a lista parece trazer os da empresa toda, cerca de 2.450.
- **Complexidade:** média: ligar contrato, cliente e card. **Esforço:** médio. **Prioridade:** 7. **Custo:** nenhum.
- **Limitações:** pode ser que o robô do CRM já crie todos os cards. Nesse caso a lista vem vazia, e isso também é uma resposta.
- **Aceito quando:** 10 de 10 contratos apontados realmente não têm card.
- **Como validar:** uma leitura única, só para contar, antes de construir qualquer tela. Se der zero, a ideia sai do roadmap.
- **Por que nesta posição:** a conta inicial leva minutos e diz se vale a pena.

### 8. Perdidos que voltam na hora certa
- **Problema:** contrato de SST costuma ser anual. Quem fechou com outro em dezembro volta a decidir em novembro, e ninguém lembra.
- **Hoje:** o motivo e a data da perda já são lidos, mas só viram gráfico. Eram 313 perdidos seus em 21/12.
- **Como funcionaria:** cada motivo tem um prazo que você ajusta: concorrente, 10 meses; sem verba, 3; parou de responder, 4. No dia, o cliente aparece em "Vale tentar de novo", com o motivo e a mensagem de retomada.
- **Benefício:** uma fonte de clientes que já conhecem você.
- **Exemplo:** "Padaria Exemplo fechou com outro em 14/01. O contrato dela deve vencer no mês que vem."
- **Impacto na produtividade:** baixo. **Impacto comercial:** alto.
- **Viabilidade:** boa. **Compatibilidade:** usa leituras que já existem.
- **Dependências:** ver o que o CRM deixa fazer com um card perdido: reabrir ou criar outro.
- **Complexidade:** média. **Esforço:** médio. **Prioridade:** 8. **Custo:** nenhum.
- **Limitações:** o vencimento do contrato com o concorrente é suposição. Se você anotar a data na perda, vira fato.
- **Aceito quando:** ninguém aparece antes do prazo nem duas vezes.
- **Como validar:** aplicar aos perdidos de 2026 e ver com você se a lista faz sentido.
- **Por que nesta posição:** rende mais a cada mês que passa.

### 9. Janela solta na segunda tela
- **Problema:** a janela do Gerenciador só existe dentro da aba do CRM. Em outra janela, você a perde de vista.
- **Hoje:** é preciso deixar o CRM visível num dos monitores.
- **Como funcionaria:** um botão solta a janela, que fica por cima de tudo, em qualquer monitor, enquanto você usa o WhatsApp ou o e-mail.
- **Benefício:** a lista do dia sempre à vista.
- **Exemplo:** WhatsApp numa tela, planilha na outra e a lista do dia num canto.
- **Impacto na produtividade:** médio. **Impacto comercial:** baixo.
- **Viabilidade:** boa: [o Chrome permite desde a versão 116](https://developer.chrome.com/docs/web-platform/document-picture-in-picture?hl=en). **Compatibilidade:** precisa de um clique seu para abrir, e quem escolhe a posição é você.
- **Dependências:** separar melhor a janela da página. **Complexidade:** média. **Esforço:** médio. **Prioridade:** 9. **Custo:** nenhum.
- **Limitações:** fecha junto com a aba do CRM.
- **Aceito quando:** tudo o que se faz na janela presa funciona nela solta, inclusive com a aba do CRM escondida.
- **Como validar:** as mesmas suítes rodando com a janela solta.
- **Por que nesta posição:** combina com os seus dois monitores, mas não traz venda sozinha.

### 10. Aposentar o painel antigo
- **Problema:** dois painéis fazem quase a mesma coisa. Cada mudança custa o dobro e pode quebrar o outro.
- **Hoje:** o antigo continua montado, escondido. Alguns botões da faixa do card ainda dependem dele.
- **Como funcionaria:** você diz o que ainda usa nele. Isso passa para a interface nova, e o resto sai, em etapas.
- **Benefício:** programa menor, menos defeito, versões mais rápidas de fazer.
- **Impacto na produtividade:** indireto. **Impacto comercial:** indireto.
- **Exemplo:** o Saneamento antigo e o Tag e responsável novo fazem o mesmo. Fica um.
- **Viabilidade:** alta. **Compatibilidade:** nenhuma questão. **Dependências:** a 0.12 estável por algumas semanas e a sua confirmação.
- **Complexidade:** alta pelo tamanho, baixa pelo risco se for em etapas. **Esforço:** grande. **Prioridade:** 10. **Custo:** nenhum.
- **Limitações:** depois de retirado, voltar é reinstalar uma versão antiga.
- **Aceito quando:** cada função usada tem lugar na interface nova, com teste.
- **Como validar:** a suíte longa vira a lista do que precisa existir do outro lado.
- **Por que nesta posição:** não aparece para você, mas barateia tudo o que vier depois.

---

## Longo prazo

### 11. Ficha de SST pelo CNPJ
- **Problema:** antes de ligar, você descobre à mão o ramo, o porte e o que a empresa precisa ter.
- **Hoje:** nada disso está no card.
- **Como funcionaria:** com o CNPJ no card, o Gerenciador mostra a atividade, o porte e o grau de risco da atividade pela NR-4, e sugere os documentos para conversar.
- **Benefício:** conversa certa já na primeira ligação.
- **Exemplo:** "Construção de edifícios, grau de risco 3. Pergunte sobre PGR, PCMSO e LTCAT."
- **Impacto na produtividade:** médio. **Impacto comercial:** médio.
- **Viabilidade:** incerta. Existem [consultas de CNPJ gratuitas e sem cadastro](https://cnpja.com/docs/api/public-access), mas o CRM ou o serviço pode não aceitar chamada feita pela página.
- **Compatibilidade:** precisa testar. **Dependências:** CNPJ no card, e a tabela da NR-4, que [está em revisão pelo Ministério do Trabalho desde junho de 2026](https://www.rsdata.com.br/nr-4-revisao-grau-de-risco-sesmt/).
- **Complexidade:** média. **Esforço:** médio. **Prioridade:** 11. **Custo:** nenhum, dentro do limite gratuito.
- **Limitações:** manda o CNPJ do cliente, que é público, para um serviço de fora. Só com o seu ok. A sugestão não substitui o parecer técnico.
- **Aceito quando:** 20 CNPJs conferidos à mão batem com a ficha.
- **Como validar:** teste de uma hora para saber se a página consegue consultar. Se não, sai do roadmap.
- **Por que nesta posição:** boa ideia presa a duas incertezas. A tabela nova da NR-4 pode mudar tudo no meio.

### 12. Venda adicional para quem já é cliente
- **Problema:** cliente que contratou um serviço e precisaria de outro só ouve falar na renovação.
- **Hoje:** os serviços estão no texto do contrato, e ninguém os compara.
- **Como funcionaria:** lê os serviços dos contratos ativos e lista "tem PGR e não tem PCMSO", com a mensagem pronta.
- **Benefício:** vender para quem já confia.
- **Exemplo:** "17 clientes com PGR e sem PCMSO."
- **Impacto na produtividade:** baixo. **Impacto comercial:** alto, se os dados forem bons.
- **Viabilidade:** depende da qualidade do texto. **Compatibilidade:** leitura pesada, um contrato por vez. Teria de ser feita aos poucos.
- **Dependências:** a 7, que liga contrato e cliente. **Complexidade:** alta. **Esforço:** grande. **Prioridade:** 12. **Custo:** nenhum.
- **Limitações:** contrato fora do padrão não é lido.
- **Aceito quando:** 9 de cada 10 sugestões fazem sentido para você.
- **Como validar:** amostra de 30 contratos antes de construir.
- **Por que nesta posição:** muito valor possível, mas em cima de um dado que ninguém conferiu ainda.

### 13. Melhor hora para falar
- **Problema:** ligar às 14h ou às 17h é chute.
- **Hoje:** o histórico comercial guarda a hora de cada tentativa e de cada resposta desde dezembro de 2026.
- **Como funcionaria:** depois de uns três meses, Resultados mostra em que faixas do dia respondem mais, por canal.
- **Benefício:** as tentativas mais difíceis vão para a melhor hora.
- **Exemplo:** "WhatsApp entre 9h e 11h: 34% respondem. Depois das 16h: 18%." (números inventados)
- **Impacto na produtividade:** baixo. **Impacto comercial:** baixo a médio.
- **Viabilidade:** alta. **Compatibilidade:** nenhum pedido. **Dependências:** a 4, para não perder os registros, e tempo.
- **Complexidade:** baixa. **Esforço:** pequeno. **Prioridade:** 13. **Custo:** nenhum.
- **Limitações:** com poucos registros engana. Só mostrar com 50 ou mais por faixa.
- **Aceito quando:** a tela diz quantos registros sustentam cada número.
- **Como validar:** separar os dados em duas metades e ver se as duas dizem o mesmo.
- **Por que nesta posição:** hoje não há dados suficientes.

---

## Ideias experimentais

Merecem um teste curto antes de virar plano.

| Ideia | O que seria | O teste que decide |
|---|---|---|
| Cliente respondeu | "Fulano respondeu no WhatsApp" no topo de Hoje | O CRM sinaliza conversa não lida no card ou na lista? Meia hora de leitura. |
| Ligar pelo computador | Clicar no telefone e o celular ligar, pelo Vincular ao Celular do Windows | Funciona no seu computador e no seu celular? Dez minutos. |
| Resumo do card | Três linhas com o que já foi combinado, feitas pelo próprio Chrome, sem sair do computador | A função do Chrome [não lista português](https://developer.chrome.com/docs/ai/summarizer-api) e pede 22 GB livres. Esperar o português. |
| Mesmo cliente em dois cards | Avisar nomes iguais ou quase iguais no funil | Contar quantos há hoje. Se forem menos de 5, não vale. |
| Teclas para atender | Teclas para Não respondeu, Respondeu e Próximo, só em Atender um por um | Uma semana de uso. Se houver um registro errado, sai. |
| Versão de teste lado a lado | Um segundo endereço para testar antes de publicar, sem trocar o instalado | Duas instalações conseguem nunca ligar juntas? |

## Ideias descartadas

| Ideia | Por quê |
|---|---|
| Enviar WhatsApp sozinho ou em massa | Risco de bloqueio do número e de incomodar cliente. O envio continua sendo seu. |
| Robô que trabalha com o computador desligado | Precisa de servidor e tem custo mensal. |
| Inteligência artificial paga por uso | Custo recorrente e dados de cliente saindo do computador. |
| Gravar vários cards ao mesmo tempo | O CRM atende um por vez. Medido: não acelera. |
| Tirar conferências para ganhar velocidade | Economizaria perto de meio segundo por card e abriria a porta para gravar errado. |
| Aplicativo de celular | O Tampermonkey não roda no Chrome do celular. |
| Sincronizar com o Google | Retirado por você em dezembro. |
| Limite de contatos por dia, campo "Me conte o que aconteceu", dois registros quando o canal muda, encerrar a vencida ao perder em lote | Você já decidiu que não quer. |

---

## As 5 mais importantes

1. **Aviso de lead novo na hora.** Maior retorno pelo menor esforço, com um dado que o CRM já entrega.
2. **Contratos esperando assinatura.** Venda quase feita que hoje depende da memória.
3. **Mensagem enviada já vira tentativa.** Tira o passo mais repetido do dia.
4. **Uma fila só para o dia.** Acaba com a dúvida de quem é o próximo.
5. **Contrato vencendo sem card de renovação.** Dinheiro que pode estar saindo sem ninguém ver, e que se confirma com uma leitura.

## Por onde começar

**Pelo aviso de lead novo.** Três motivos:

- a parte difícil, saber que chegou lead, o CRM já faz sozinho a cada 30 segundos com o Kanban à vista;
- não grava nada, então o risco é quase zero;
- o efeito aparece no primeiro dia.

Antes dele, só uma coisa: a 0.12 publicada e usada por alguns dias. Recurso novo sobre uma base ainda não confirmada no CRM real misturaria os problemas.
