# Bingo LAN

Simulador de bingo local: o operador sorteia as pedras pelo PC e os participantes entram pela rede local (link, QR code ou código da sala) para receber uma cartela digital marcada automaticamente em tempo real.

![Painel do operador do Bingo LAN](docs/assets/painel-operador.jpg)

Dois modos na mesma aplicação:

- **Com cartelas** — gera código, link LAN e QR code; os participantes informam o nome e recebem uma cartela única 5×5; o servidor valida a vitória conforme a premiação e a direção escolhidas, com coringa no centro.
- **Só sorteio** — apenas a mesa de pedras, o sorteio e o histórico do operador.

Não precisa de Electron nem internet: é um app web servido pelo próprio PC, com visual premium azul-marinho, dourado e vermelho.

## Funcionalidades

- Sorteio de 75 ou 90 pedras (mesa B-I-N-G-O, pedra atual, últimas pedras e contagem de restantes).
- Cartelas digitais únicas por participante, com coringa central sempre marcado e marcação ao vivo via SSE.
- Premiações: **Terno** (3 casas), **Quadra** (4), **Quina** (5) e **Cartela cheia** (25 casas), com direção horizontal, vertical ou ambas para terno/quadra/quina.
- Metas de ganhadores por etapa e opção de continuar para a cartela cheia mantendo as mesmas cartelas e pedras.
- **Novo jogo** mantém a sala, o código e os participantes, distribuindo cartelas novas automaticamente; **Recomeçar** cria uma sala nova.
- Histórico por jogo com busca, filtro por premiação, pedras na ordem, vencedores com mini-cartela e participantes.
- Título do evento editável em tempo real e feed de últimas ocorrências.
- Anúncio de BINGO com som sintetizado (Web Audio API), confetes e banners no operador e nos participantes.
- Interface responsiva: painel compacto para o operador e cartela pensada para o celular.

## Requisitos

- **Node.js 20.19 ou mais novo** (testado no Node 24, Windows e Linux).
- Para rodar no Windows: **somente Node + a pasta do projeto** (com `server/`, `dist/`, `package.json` e `iniciar.bat`; `node_modules` não é necessário). O servidor não tem nenhuma dependência de runtime.
- Para desenvolver ou compilar o front: `npm install` (uma vez) no Linux/WSL ou no Windows.

## Como rodar

### No Windows com o instalador (recomendado)

1. Gere o instalador com `npm run build:win` (no Linux/WSL ou no Windows). Ele sai em `release/BingoLAN-Setup-<versão>.exe`, junto com a pasta portátil `release/BingoLAN/`.
2. No Windows, execute o `BingoLAN-Setup-<versão>.exe` e confirme o pedido de administrador. Como o executável não tem assinatura digital, o SmartScreen pode mostrar "O Windows protegeu o computador". Clique em **Mais informações → Executar assim mesmo**.
3. O instalador:
   - instala em `C:\Program Files\Bingo LAN` (`BingoLAN.exe` + `dist/`, sem precisar do Node instalado);
   - cria atalhos no menu Iniciar e (opcional) na área de trabalho;
   - libera o `BingoLAN.exe` no **Firewall do Windows** para redes **privadas e de domínio**, em qualquer porta. A opção "Liberar também em redes públicas" vem desmarcada;
   - registra o desinstalador em **Configurações → Aplicativos**. Ele remove programa, atalhos e regras do firewall.
4. Abra pelo atalho **Bingo LAN**: uma janela mostra os endereços e o navegador abre o painel. Deixe a janela aberta durante o bingo. Clicar no atalho de novo com o bingo aberto só reabre o painel.

Jogos e histórico ficam em `%LOCALAPPDATA%\BingoLAN\data\state.json` e são preservados ao atualizar ou desinstalar.

Se os celulares não conectarem, confira se o Wi-Fi do PC está como **Rede privada** (Configurações → Rede e Internet → propriedades da rede). O Windows costuma marcar redes novas como públicas.

O `npm run build:win` baixa o `node.exe` oficial da mesma versão do Node usado no build (com conferência do SHA-256) para `.cache/`, empacota o servidor com `esbuild` como Single Executable Application e gera o instalador com o NSIS (`makensis`). No Windows, instale o [NSIS](https://nsis.sourceforge.io). No Linux/WSL sem sudo dá para extrair o pacote em `.cache/nsis` (`apt-get download nsis nsis-common` + `dpkg -x <pacote>.deb .cache/nsis`), ou apontar `MAKENSIS` para o executável. Sem NSIS, o build gera só a pasta portátil.

### No Windows com Node (sem instalador)

1. Dê dois cliques em **`iniciar.bat`**. Na primeira execução, se `dist/` ainda não existir, ele roda `npm install` e `npm run build` e depois abre o navegador no endereço mostrado no terminal (normalmente `http://localhost:3000`; se a porta estiver ocupada, usa 3001, 3002…).
2. Ou abra o Prompt/PowerShell na pasta e rode:

   ```bat
   node server\index.js
   ```

Para rodar sem `node_modules` no Windows, copie a pasta já compilada do WSL/Linux (com `server/`, `dist/`, `package.json` e `iniciar.bat`) — não precisa copiar `node_modules`.

Na primeira execução o Windows Firewall pode perguntar se o Node pode receber conexões. Marque **Redes privadas** e permita — é o que deixa os celulares acessarem o link. O terminal mostra a URL local e a URL da rede LAN (Wi-Fi/Ethernet).

### No Linux/WSL (a partir do clone)

```bash
npm install        # instala Vite/React/Tailwind (só necessário para compilar/desenvolver)
npm run build      # compila o front em dist/
npm start          # http://localhost:3000 (e mostra o IP da LAN no terminal)
npm run open       # igual ao start, abrindo o navegador
```

### Desenvolvimento

```bash
npm run dev        # servidor :3000 + Vite :5173 (proxy /api)
npm run build      # compila o front em dist/
npm test           # testes do domínio, API e rede (node --test)
npm run typecheck  # TypeScript estrito
```

> Para testar o link LAN de verdade em desenvolvimento, use o build: `npm run build && npm start` (o `npm run dev` usa o Vite na 5173 e o link aponta para a 3000).

Variáveis opcionais: `PORT` (padrão `3000`), `HOST` (padrão `0.0.0.0`), `BINGO_DATA_DIR` (pasta do `state.json`).

## Como usar

1. **Operador** — abra `http://localhost:3000` no PC (ou a porta indicada no terminal, se a 3000 estiver ocupada). Dê um **título** ao bingo (opcional, ex.: *Bingo da Confraternização* — dá para editar depois no painel), escolha *Com cartelas* ou *Só sorteio*, o número máximo (75 ou 90 pedras) e, no modo com cartelas: **premiação** (Terno, Quadra, Quina ou Cartela cheia), **direção** (Horizontal, Vertical ou Ambas — só para terno/quadra/quina), **quantidade de ganhadores** (meta) e se, ao bater a meta, o jogo **continua para cartela cheia** (com a meta de ganhadores da etapa final). Clique em criar.
2. **Tela do operador** (`/operador`) — tema azul-marinho/dourado/vermelho em layout compacto, sem sidebar:
   - **Cabeçalho** com **título editável** (lápis → editar → Enter salva; os participantes veem a mudança em tempo real), chips de modo, jogo, premiação, direção e status "Tempo real", além dos botões **Novo jogo** (modo com cartelas) e **Recomeçar**.
   - **Linha superior** com os cartões de estatística — pedras sorteadas (com barra), participantes, cartelas e **Perto do bingo** (cartelas a 1 pedra da premiação); no modo só sorteio são pedras sorteadas, restantes e total de casas — e, ao lado, o **Participe pelo celular** com QR code, link LAN, código da sala e seletor de rede/IP.
   - **Coluna central** com o **Painel da etapa** (premiação atual, meta efetiva `X de Y`, próxima etapa e botão **Continuar para cartela cheia** ao bater a meta) e a **Mesa de bingo** 5 colunas **B-I-N-G-O**; cada pedra sorteada vira uma bolinha colorida na casa da sua letra. O sorteio pausa ao concluir a etapa até o operador continuar ou iniciar outro jogo (se a meta configurada for maior que o número de participantes e houver continuação, o avanço para a cartela cheia é automático ao vencerem todas as cartelas).
   - **Coluna direita** com a **Pedra atual** (bola grande com halo dourado e animação) + **Controles do sorteio** (botão vermelho em pílula **Sortear próxima pedra**, status e **Últimas pedras** em bolinhas brancas), **Vencedores** (quando houver, com premiação/linha, **som + confete + animação** a cada novo BINGO) e o feed **Últimas ocorrências (Ao vivo)** com início do jogo, entradas de participantes, pedras sorteadas (letra + número) e vitórias (`QUINA!`, `QUADRA!`, `TERNO!`, `BINGO!`) com horário + botão **Ver histórico completo**.
   - **Coluna esquerda** com os **Participantes** (avatares coloridos e status *Jogando / A 1 pedra / Bingo!* na etapa atual).
   - No mobile os blocos empilham na ordem: cabeçalho, estatísticas, acesso/QR, etapa, pedra atual/controles, mesa, participantes, vencedores e ocorrências.
   - **Novo jogo**: finaliza o jogo atual no histórico, **mantém os participantes e o mesmo código/QR** e distribui **cartelas novas automaticamente** (as telas dos participantes atualizam sozinhas, sem ler o QR de novo), voltando para a etapa inicial.
   - **Recomeçar**: cria uma **nova sala** com novo código (os participantes precisam entrar de novo), mantendo as configurações.
3. **Participante** — aponte a câmera para o QR code ou abra o link, informe o nome e receba a cartela. O código também pode ser digitado em `http://IP-DO-PC:3000` → *Entrar em um bingo*, ou diretamente em `/entrar`.
   - A cartela escura premium tem o título do bingo e o nome do participante em destaque, cabeçalho B-I-N-G-O colorido, chips de jogo/etapa/premiação no topo e **coringa com estrela no centro** (conta sempre como marcado).
   - As casas são preenchidas sozinhas conforme o operador sorteia; aviso quando falta 1 número para a premiação, banner de **BINGO!** com validação automática, som e confete a cada novo vencedor (na cartela cheia, só com as 25 casas marcadas).
   - Ao avançar para a cartela cheia, quem já venceu a premiação inicial vê "Você já garantiu ...! Agora a disputa é pela cartela cheia."; no **Novo jogo**, a página aberta recebe a **nova cartela automaticamente**, sem reload e sem novo QR code.
   - Recarregar a página mantém a cartela; se o operador recomeçar a sala, a tela avisa que a rodada foi encerrada.
4. **Histórico** (`/historico`) — um registro por **jogo** arquivado (`Jogo N`), com título do bingo, data, premiação/direção, sala, contagem de pedras/participantes/vencedores, **busca** por título/nome/código/premiação e **filtro por premiação**; ao expandir mostra pedras sorteadas na ordem, vencedores de todas as etapas com mini-cartela (25 casas destacadas na cartela cheia) e participantes.

### Persistência do estado

O estado fica em `data/state.json` (escrita atômica). F5, fechar o navegador ou reiniciar o servidor mantêm a sala, o jogo atual, a etapa, as cartelas e as pedras. O jogo só sai do estado ativo quando o operador clica em **Novo jogo**, **Recomeçar** ou cria outro bingo — aí ele vai para o histórico.

## Regras resumidas

- Colunas B-I-N-G-O: `columnSize = maxNumber / 5`. Com 75: B 1–15, I 16–30, N 31–45, G 46–60, O 61–75. Com 90: 18 números por coluna.
- Cartela 5×5, uma por participante, única na sala; centro (linha 3, coluna N) é o coringa (`null`), sempre marcado.
- Sorteio uniforme (`crypto.randomInt`), sem repetição.
- **Premiação** (modo com cartelas):
  - **Terno**: 3 casas marcadas na mesma linha/coluna ativa.
  - **Quadra**: 4 casas marcadas na mesma linha/coluna ativa.
  - **Quina**: 5 casas marcadas — a linha/coluna completa.
  - **Cartela cheia**: todas as 24 casas + o coringa (25 casas). Nesse modo a direção não se aplica e o sistema **não** registra terno, quadra ou quina — só há bingo com a cartela completa.
- **Direção** (apenas para Terno, Quadra e Quina): Horizontal (linhas), Vertical (colunas) ou Ambas. O coringa no centro conta como marcado em qualquer linha e no total.
- **Meta de ganhadores e etapas**: cada jogo tem uma meta (`winnersTarget`, 1–99) para a premiação inicial, mas a **meta efetiva nunca passa do número de cartelas** (meta 5 com 2 participantes vale 2). Ao atingir a meta efetiva, o sorteio **pausa** e o operador pode **Continuar para cartela cheia** (se configurado): as mesmas cartelas e pedras seguem para a etapa final, com meta `fullWinnersTarget`; quem já venceu a premiação inicial pode vencer a cartela cheia. **Se a meta configurada for maior que o número de participantes e a continuação estiver ligada, ao vencerem todas as cartelas o sistema avança sozinho para a cartela cheia** — e o jogo termina com quem completar a cartela cheia primeiro (meta da etapa final 1). Sem continuação (ou na cartela cheia direta), o jogo é concluído e o operador inicia outro com **Novo jogo**.
- **Novo jogo**: arquiva o jogo atual (se houve sorteio), mantém a sala, o código e os participantes, e distribui cartelas novas (únicas e diferentes de todas as anteriores) automaticamente em tempo real — sem novo QR code. **Recomeçar** cria uma nova sala/código e zera participantes. Jogos sem nenhuma pedra sorteada não vão para o histórico.
- **Anúncio de BINGO**: a cada novo vencedor, operador e participantes recebem **som** (fanfarra sintetizada no navegador), **confetes animados** e banners; o som não toca no carregamento inicial.
- "Perto do bingo" = cartelas ainda não vencedoras da etapa atual a 1 pedra de fechar o padrão efetivo (2/3/4 casas na linha para terno/quadra/quina, ou 24 casas na cartela cheia).
- Vitória validada no servidor; vários participantes podem vencer na mesma pedra; cada cartela vence uma vez por etapa; registros antigos sem premiação são lidos como quina.
- **Histórico**: um registro por jogo arquivado (`id` = `gameId`, `roomId`, `gameNumber`, `title`, config completa, `startedAt`, `endedAt`, `endReason`, pedras + `drawnAt`, vencedores com `stage`/`cardNumbers` e participantes), com busca (título, nome, código, prêmio, data) e filtro por premiação na tela `/historico`.
- **Título do evento**: campo `title` da sessão (até 60 caracteres; vazio vira "Bingo"), definido na criação ou editado pelo operador (`POST /api/session/title`), sincronizado em tempo real e preservado em Novo jogo/Recomeçar/histórico. Registros antigos sem título são lidos como "Bingo".
- **Feed "Últimas ocorrências"**: derivado do estado público (`drawnAt`, pedras, vencedores, entradas de participantes e início do jogo), sem endpoint extra; mostra até 14 eventos com horário e link para o histórico completo.
- Nome único na sala (sem diferenciar maiúsculas/acentos), 1 a 40 caracteres.
- Código da sala: 6 caracteres maiúsculos sem `I`, `O`, `0`, `1`.

Detalhes completos em [`docs/REGRAS.md`](docs/REGRAS.md) e [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md).

## Se os celulares não abrirem o link

- PC e celular precisam estar na **mesma rede** (Wi-Fi/roteador). Redes de convidados às vezes isolam dispositivos.
- No Windows, permita o Node.js no firewall para **redes privadas** (ou, em um PowerShell como administrador: `netsh advfirewall firewall add rule name="Bingo LAN" dir=in action=allow protocol=TCP localport=3000`).
- Confira o IP na seção **Acesso dos participantes**: se houver mais de um, escolha o da rede física (Wi-Fi/Ethernet) — adaptadores virtuais (WSL, Hyper-V, Docker, VPN) são ocultados quando há um físico.
- Se a porta 3000 estiver ocupada, o servidor tenta sozinho a próxima livre (3001, 3002…); o endereço certo aparece no terminal e no QR code. Para fixar uma porta: `set PORT=4000 && node server\index.js` no Windows; `PORT=4000 npm start` no Linux.

## Estrutura

```
server/           Node puro (HTTP, SSE, regras, JSON store, IP LAN) — zero dependências de runtime
  game.js         domínio puro: sala/jogo/etapa, cartelas, sorteio, premiação, metas, histórico
  index.js        rotas HTTP, SSE, estáticos e fallback de porta
  store.js        persistência atômica em JSON
  network.js      detecção/ranking de IPs LAN
  test/           testes com node:test (domínio, API e rede)
src/              Front React + TypeScript + Tailwind v4 + Motion (páginas, componentes, lib)
  pages/          Home, Operador, Entrar, Cartela, Histórico
  components/     Layout, Ball, Board, MiniCard, Modal, Segmented, ConfettiBurst
  lib/            API, tipos, regras de UI, SSE, armazenamento, som e anúncio
docs/             REGRAS.md (canônico), ARQUITETURA.md e assets
scripts/dev.mjs   sobe servidor + Vite juntos em desenvolvimento
.opencode/agent/  5 agentes de projeto: bingo-regras, bingo-arquitetura, bingo-ux-ui, bingo-backend, bingo-frontend
data/             state.json em runtime (não versionado)
dist/             front compilado, servido pelo Node (não versionado)
iniciar.bat       atalho Windows: compila se preciso e abre o navegador
installer/        script NSIS do instalador e ícone (bingo-lan.ico)
scripts/build-win.mjs   gera BingoLAN.exe + instalador em release/ (npm run build:win)
scripts/make-icon.mjs   regenera installer/bingo-lan.ico a partir do favicon
```

## Stack

- **Front**: Vite + React 19 + TypeScript + Tailwind CSS v4 + Motion + lucide-react + qrcode.react + react-router-dom; som do BINGO via Web Audio API (sem assets).
- **Servidor**: Node ESM sem dependências de runtime (HTTP + SSE + JSON atômico + detecção de IP LAN).
- **Testes**: `node --test` para domínio, API e rede; `tsc --noEmit` para o TypeScript.

## Documentação

- [`docs/REGRAS.md`](docs/REGRAS.md) — regras de negócio canônicas, critérios de aceite e contrato público.
- [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md) — arquitetura, modelo de dados, API HTTP/SSE, fluxos de jogo e decisões técnicas.
- [`AGENTS.md`](AGENTS.md) — instruções e regras pétreas do projeto para agentes de desenvolvimento.
