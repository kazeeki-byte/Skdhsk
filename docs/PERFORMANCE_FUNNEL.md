# Desempenho e funil

Criado na 0.9.5.0. Conferido em 25/12/2026 e válido para a 0.12.0.0.

No painel antigo fica em **Mais ▾ → Desempenho**, completo. Na interface nova, **Resultados** mostra o caminho do contato até a venda, com as mesmas contas. Complementa a Central de Insights Comerciais do CRM, que já mostra receita, ganhos x perdas por mês, conversão por período, funil por etapa (fotografia), consultor, produto e origem. Aqui ficam o que a Central não tem: card único, coorte, taxas entre ações do atendimento, tempo em cada etapa e a lista de cards por trás de cada número.

## De onde vêm os dados

1. **Histórico comercial do Gerenciador** (0.9.3, IndexedDB deste navegador): tentativas, atendimentos, compromissos, cadência, "Respondeu", proposta, negociação, cobranças, ganho e perda.
2. **Histórico de etapas do próprio CRM.** A linha do tempo do card tem o filtro "Alterações do sistema" (`/opportunity_center/timeline/ID?type=system_change`). Cada mudança de etapa aparece ali com etapa de origem, etapa de destino e a data real, inclusive o que foi arrastado direto no Kanban (conferido em 21/12/2026; vai pelo menos até julho de 2026). A leitura da 0.9.4 tinha olhado só o filtro padrão, que não mostra isso.

Na decisão de 21/12 a escolha foi "eventos + foto da etapa". Como o CRM já guarda cada mudança com a data, a "foto" vem do próprio CRM, com data real e não aproximada, e cobre também o passado.

### Leitura do CRM (só leitura)

Botão **Ler histórico do CRM (só leitura)**, depois **Atualizar com o CRM**:

- lê as listas `opportunities?status=open|won|lost` (já filtradas para o usuário; confere também a coluna Responsável);
- para cada card novo, ou que mudou de etapa ou de situação desde a última leitura, lê o histórico de etapas;
- ganho novo: lê o card para pegar `won_at` e o valor final;
- perda ainda não importada: lê o card e grava o motivo pelo mesmo caminho da 0.9.4, agora com a etapa antes da perda;
- guarda o que já leu em `sphubs-funil-importacao-v1` (id, funil, situação e etapa atual de cada card). Não guarda nome de empresa;
- pode parar e retomar; não roda junto com a importação de Perdas.

Primeira leitura: 3 a 9 páginas de lista e 1 histórico por card (cerca de 800 cards em 21/12/2026, alguns minutos). Depois: só as listas e os cards que mudaram.

## Indicadores

Filtros: hoje, ontem, 7 dias, 30 dias, mês atual, mês anterior, período personalizado; Comercial, Renovação ou ambos. Todo número é um botão que abre a lista dos cards (id, funil, etapa atual, link para o card).

| Bloco | O que mostra | Conta |
|---|---|---|
| Produtividade | Cards trabalhados (e o período anterior), tentativas, atendimentos, propostas, negociações, compromissos, cadências, respostas marcadas | Ações do Gerenciador no período. Cards trabalhados = cards com ao menos uma ação, cada card uma vez |
| Funil dos trabalhados | Trabalhados → com tentativa → respondeu → proposta → negociação → ganho / perdido / em andamento | Coorte: cards trabalhados no período, situação até hoje |
| Taxas | Tentativa → resposta, resposta → proposta, proposta → negociação, proposta → ganho, negociação → ganho, geral, recuperação pela cadência | Sempre com a conta à mostra (ex.: 4/12). Denominador = os que chegaram ao passo anterior |
| Funil por etapas do CRM | Por funil: criados no período, quantos chegaram a cada etapa, %, entradas no período e mediana do tempo na etapa | Coorte: cards criados no período. Chegar = entrar ou passar pela etapa; ganho conta como todas |
| Ganhos e perdas | Ganhos e perdidos no período (e anterior), taxa de ganho, mediana de dias até ganhar e até perder, até a primeira resposta, etapa antes da perda | Fechamentos dentro do período. Duplicidade fica fora |

### Regras de qualidade

- Resposta só conta quando você marca "Respondeu". Proposta não é resposta.
- Negociação = resultado "Em negociação" **ou** entrada na etapa Negociação do CRM.
- Sem ações registradas, a tela diz "sem dados", não zero.
- Se o período começa antes da primeira ação registrada, aparece "parcial".
- Card reaberto (volta de Ganho/Perdido para etapa aberta) fica em andamento.
- Tempos contam da criação do card no CRM.
- Sem receita: não há fonte confiável de valor recebido. O valor ganho está na Central do CRM.

## Limites conhecidos

- Ações do Gerenciador existem só neste navegador e só desde a 0.9.3 (20/12/2026). As etapas, ganhos e perdas vêm do CRM e cobrem o passado.
- Um card que saiu e voltou para a mesma etapa entre duas atualizações é relido só se a etapa ou a situação na lista mudar; a próxima mudança traz o histórico completo de novo.
- As etapas usadas (ordem e nomes) são as lidas em 21/12/2026: Comercial 1, 5, 15, 2, 3 (ganho 7, perdido 8); Renovação 9, 10, 11, 12 (ganho 13, perdido 14). Se o CRM criar etapa nova, ela não aparece na tabela até atualizar `DS_STAGES`.

## Onde fica guardado

Os eventos (`etapa_alterada`, `oportunidade_criada`, `venda_ganha` importado) ficam no histórico comercial deste navegador. O que já foi lido do CRM fica em `sphubs-funil-importacao-v1`; apagar essa chave só faz a próxima leitura começar do zero.
