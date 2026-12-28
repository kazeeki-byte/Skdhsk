# Motivos de perda

Criado na 0.9.4.0. Conferido em 25/12/2026 e válido para a 0.12.0.0. Desde então, a perda de um card de **outra pessoa**, feita pelo lote, não entra nos seus números, nem depois de recarregar a página (P21 da auditoria).

Complementa a Central de Insights Comerciais do CRM, que já tem os gráficos "Motivos de perda" e "Valor perdido por período". Não repete esses gráficos.

## O que o CRM guarda (leitura de 20/12/2026, sem gravar nada)

- **Lista de motivos** (`bootstrap.loss_reasons`), igual nos dois funis: 1 Preço, 2 Sem orçamento, 3 Fechou com concorrente, 4 Sem retorno, 5 Serviço não atendido, 6 Prazo, 7 Desistência, 8 Duplicidade, 9 Outro.
- **Card perdido** (`bootstrap.opportunity`):
  - `status=lost` e `lost_at`;
  - `loss_reason_snapshot`: o **nome** do motivo, sem id;
  - `loss_reason_other`: texto obrigatório quando o motivo é Outro;
  - `closing_notes`: a Observação;
  - `lost_value`: igual ao valor do card;
  - `closed_owner_id`.
  - O campo Concorrente da janela não volta nos dados do card.
- **Etapa:** o histórico do card não registra mudança de etapa e o card perdido fica numa etapa própria. Por isso a etapa *antes* da perda só é conhecida no momento da perda.
- **Proposta:** `bootstrap.proposals` veio vazio nas amostras. Não há valor de proposta confiável.
- **Comercial e Renovação:** o Comercial usa mais Sem retorno e Duplicidade. A Renovação usa muito "Outro" com texto ("empresa baixada", "renovou com outra", "laudo ainda válido").

## Classificação

`lossClassify(motivo, outro, observação)` é pura, fica no bloco `// <pure:perdas>` e tem testes em `tests/unit.cjs`.

1. **Duplicidade** fica fora dos indicadores: não é perda comercial.
2. **Motivos claros** valem como estão:
   - Preço e Sem orçamento → Preço;
   - Fechou com concorrente → Concorrente;
   - Sem retorno → Sem retorno;
   - Prazo → Prazo de entrega.
3. **Motivos vagos** (Outro, Desistência, Serviço não atendido): o texto (descrição e observação) é comparado com regras por palavra, na ordem:
   1. empresa encerrada;
   2. sem atividade;
   3. concorrente;
   4. interno;
   5. plano/assessoria;
   6. insatisfação;
   7. sem necessidade;
   8. preço;
   9. prazo;
   10. contato inválido;
   11. mudança de responsável;
   12. decisão adiada;
   13. sem retorno.

   Sem regra reconhecida: Desistência → Sem necessidade atual, Serviço não atendido → Outros, Outro com texto → Outros, Outro sem texto → Motivo não identificado.
4. O motivo original (nome da lista do CRM) é guardado junto da categoria. O texto livre e a observação são lidos para classificar e **descartados**, porque podem ter nome de empresa ou de pessoa.

## Registro

- Evento `motivo_perda_identificado` no histórico comercial, com:
  - `lossReason` (nome da lista do CRM);
  - `lossCategory`;
  - `lossVia` (nativo, texto ou sem_texto);
  - `stageName` (quando conhecido);
  - `amount` (valor do card);
  - `occurredAt` = `lost_at` do CRM.
- Chave: data e hora da perda. Ler o mesmo card de novo não duplica, e um card reaberto e perdido de novo gera outro evento.
- **Ao vivo:** quando o CRM confirma a perda (pelo Gerenciador ou direto no CRM), o Gerenciador lê o card uma vez, ou duas se o motivo ainda não chegou, e anota a etapa em que o card estava.
- **Perdas antigas:** a área Perdas tem "Importar perdas antigas (só leitura)", que funciona assim:
  - lê a lista `/admin/crm_kanban360/opportunities?status=lost` e depois cada card;
  - fica só com os cards do próprio usuário (`owner_id`);
  - grava também `oportunidade_perdida` com a data real;
  - pode parar e retomar;
  - não lê de novo o que já leu (`sphubs-perdas-importacao-v1`).

## Indicadores (painel antigo, Mais ▾ → Perdas)

Na interface nova, **Resultados** mostra o resumo em "Por que você perdeu". Desde a 0.12.1.0 ele agrupa pelo motivo escolhido no botão de Perdido (`lossReason`), com o nome do botão, e mostra embaixo a categoria que veio do texto (`lossVia` = texto). As categorias abaixo continuam valendo no painel antigo.

Para os últimos 30 dias, 90 dias, 12 meses ou todo o histórico, comparando com o período anterior de mesmo tamanho:

- Perdas por categoria: Comercial, Renovação, total, % e período anterior.
- Depois de proposta enviada: há `proposta_enviada` no mesmo card antes da perda.
- Sem retorno, e quantas dessas passaram pela cadência.
- Para concorrente.
- Etapa antes da perda, só para as perdas novas.
- Valor potencial: soma do valor do card, por funil. É **valor potencial, não receita perdida**. Não há valor de proposta confiável no CRM.

## Limites conhecidos

- As perdas importadas não têm a etapa anterior, e "depois de proposta" só conta propostas registradas pelo Gerenciador desde a 0.9.3.
- As regras por palavra podem errar num texto ambíguo.

## Onde fica guardado

No histórico comercial deste navegador. Ver [COMMERCIAL_EVENTS.md](COMMERCIAL_EVENTS.md).
