# Limitações e pendências

Situação em 27/12/2026, no dia em que a 0.12.0.0 foi publicada.

## Limitações, por origem

### Do CRM
- Atende **um pedido por vez** para cada login. Doze leituras juntas demoram o mesmo que doze em fila (medido). Nenhuma versão do Gerenciador muda isso.
- Faz as próprias consultas a cada 30 segundos em cada aba à vista, e a mais pesada segura a fila por 2,3 a 3,9 segundos (medido). Fechar abas do Kanban que você não usa ajuda.
- Entrega no máximo **100 cards por etapa** em cada pedido. Renovações tem mais de 200 numa etapa só, e a lista do dia leva perto de 10 segundos para aparecer depois do F5 (medido). No Comercial são 2. Se essa etapa diminuir, o tempo cai junto.
- Ao abrir o Kanban, faz as próprias consultas antes de responder ao Gerenciador: quadro, avisos, compromissos, leads novos e situação dos cards, de 1 a 4,5 segundos cada (medido).
- Não tem perda, etapa ou reagendamento em massa. O lote grava card a card.
- Ao perder um card, cancela só a tarefa futura. A vencida continua aberta (visto em dois lotes seus).
- Cards de outras pessoas não aparecem na leitura em bloco, e o CRM pode recusar mudanças neles.
- Pode mudar sem aviso. A Sentinela percebe quando uma peça some da tela, mas não quando uma regra muda por dentro.

### Do navegador e do Tampermonkey
- O programa só trabalha com o Kanban aberto. Fechou o navegador, a fila espera.
- Os dados guardados (cadência, resultados, histórico comercial) ficam **neste navegador**. Limpar os dados do site apaga. As tentativas voltam das notas do CRM, e as vendas e perdas podem ser trazidas de novo em Resultados. O resto do histórico comercial se perde.
- O navegador decide quando avisar que há gravação esperando ao fechar a página, e o texto do aviso é dele.

### Da arquitetura atual
- O painel antigo continua montado por trás da janela nova. É a maior dívida técnica.
- Nomes de atendentes e tags estão escritos no programa. Pessoa nova exige uma versão nova.
- A tabela de etapas do **Desempenho**, no painel antigo, usa os nomes lidos em 21/12/2026. Etapa nova criada no CRM funciona no resto do programa, mas não aparece nessa tabela.
- Se você voltar para a 0.11.1.1 com gravações na fila, a versão antiga não as mostra. Elas ficam guardadas e só andam quando a 0.12 for ligada de novo. Antes de voltar, espere a fila esvaziar.
- O lote confere até 20 cards por vez, e a conferência vale 15 segundos. Uma mudança feita por **outra pessoa** nesse intervalo não é percebida na hora.

### Só da simulação
- Poucos tempos de gravação foram medidos no CRM real: 14 clientes, num domingo à noite. Com o CRM mais ocupado podem ser outros.
- Depois de um lote, o total no topo do Kanban pode subir até você recarregar a página (de 687 para 696 em 27/12). A função do CRM que atualiza o card na tela soma de novo os que o quadro ainda não tinha carregado. É só visual. Pelo código, as versões anteriores faziam o mesmo.
- Ao reagendar vários, cada cliente mantém a hora só se ela estiver livre na agenda. Se não, vai para o próximo horário livre, de 15 em 15 minutos. Em 27/12, 6 de 12 mudaram de hora.

## Pendências

| O quê | De quem depende | Por que importa |
|---|---|---|
| Concluir o compromisso anterior, mudar etapa e perder no CRM real | uso normal do Caio | Entrar na cadência, tag e reagendar já funcionaram lá em 27/12. Se o CRM recusar o envio direto, o caminho antigo assume sozinho, mais lento. |
| Ver a resposta de adiar, perder, tag, responsável e etapa | gravação real | Se vier completa, o programa dispensa uma leitura por card. |
| Ver como o CRM responde quando a sessão acaba | acontecer no uso | O programa reconhece os três jeitos conhecidos. Dois foram vistos. |
| Carnaval e Corpus Christi como dia útil | escolha do Caio | São ponto facultativo. Hoje contam como dia útil. |
| Outra ação encerra o Desfazer do lote antes dos 6 segundos | escolha do Caio | É a regra atual. |
| Teste no login do Paulo | Paulo e Caio | Só testado em simulação. |
| Aposentar o painel antigo | o Caio dizer se ainda usa algo dele | Diminuiria bem o programa e o risco de defeito. |
