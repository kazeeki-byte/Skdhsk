# Teste do atendimento no card

A suíte executa o userscript completo no Chromium com um Kanban fictício. O Playwright intercepta a navegação e bloqueia a rede externa. A área de transferência também é simulada. Os testes não exigem login ou acesso ao CRM.

## Execução

Use Node.js 20 ou mais recente. Na raiz do repositório, execute os comandos abaixo. Só o ambiente de testes usa estas dependências.

```sh
npm install --no-save --package-lock=false playwright jquery@3
npx playwright install chromium
node tests/atendimento.cjs
```

Para usar um Chromium e um jQuery 3 já instalados no Linux, informe os caminhos dos arquivos.

```sh
CHROMIUM_PATH=/usr/bin/chromium JQUERY_PATH=/usr/share/javascript/jquery/jquery.min.js node tests/atendimento.cjs
```

O último cenário aguarda o prazo real de confirmação do registro. Ele verifica se uma resposta inconclusiva mantém o card atual bloqueado, com apenas um clique de gravação.

## Conferência manual antes de usar em volume

1. Em **Carteira**, ative a seleção no Kanban. Marque dois cards de teste em ordem inversa à da tela e clique em **Atender marcados**.
2. Confira se o primeiro card é o primeiro que você marcou. Em **Mensagens**, edite e copie um modelo. Confira o texto colando em um editor. O envio fica com você.
3. Escolha **Não atendeu** e confira o número do card, o canal, a observação e a data. Clique em **Cancelar**. O histórico deve ficar intacto.
4. Em um atendimento real que corresponda ao resultado, confira a prévia e use **Confirmar e próximo**. O CRM deve ter um único novo registro no card de origem. O segundo card deve abrir sem nenhum registro novo.
5. Abra novamente o primeiro card e escolha um resultado. Se o gerenciador já registrou o atendimento de hoje nesse navegador, a prévia indica classificação local. Cancele a prévia. O contador deve permanecer igual.
6. Em caso de pendência, confira o histórico e a aba **Pendências** antes de continuar. Não repita a gravação.
