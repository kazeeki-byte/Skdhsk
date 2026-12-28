# SPHubs · Gerenciador de Carteira

Programa que roda no Chrome, pelo Tampermonkey, em cima do Kanban do CRM SPHubs. Mostra quem atender hoje, registra o atendimento, marca o próximo contato e faz ações em lote nos funis Comercial e Renovações. Não usa servidor, não tem custo e não muda nada no CRM além do que você mandar gravar.

**Instalar ou atualizar:** abra [este endereço](https://raw.githubusercontent.com/kazeeki-byte/Skdhsk/main/sphubs-gerenciador.user.js) com o Tampermonkey instalado. Depois disso ele se atualiza sozinho.

## Contatos no Z-PRO

`sphubs-zpro.user.js` é um script separado, que roda no Z-PRO. Ao lado da conversa aberta, procura o telefone no CRM, mostra a empresa e põe a empresa no nome do contato com um clique ("Joana | Hotel Beira Rio"). No CRM ele só lê. É um arquivo só, sem montagem: edite direto e rode `node tests/zpro.cjs`.

## Onde está cada coisa

| Quero saber | Documento |
|---|---|
| Como retomar o trabalho e as regras do projeto | [Continuidade](docs/auditoria-2026-12/CONTINUIDADE.md) |
| Como o programa funciona por dentro | [Arquitetura](docs/ARCHITECTURE.md) |
| O que cada função faz | [Inventário](docs/auditoria-2026-12/INVENTARIO.md) |
| O que mudou em cada versão | [Histórico de versões](docs/HISTORICO-VERSOES.md) |
| O que vem depois | [Roadmap](docs/ROADMAP.md) |
| O que foi achado e corrigido em dezembro de 2026 | [Relatório final da auditoria](docs/auditoria-2026-12/RELATORIO-FINAL.md) |
| O que ainda falta e os limites | [Limitações e pendências](docs/auditoria-2026-12/LIMITACOES.md) |
| Como testar | [Testes](tests/README.md) |

Textos de versões antigas, só para consulta, em [docs/arquivo](docs/arquivo).

## Para quem mexe no código

O arquivo que o Tampermonkey baixa é montado a partir dos pedaços de `src/`. Edite em `src/`, rode `node tools/montar.cjs` e os testes. O que entra na `main` chega sozinho ao navegador de quem usa: publicar é decisão do Caio.
