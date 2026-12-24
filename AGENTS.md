# Bingo LAN — instruções do projeto

Simulador de bingo local via LAN: o operador sorteia pedras pelo PC e participantes entram por código/QR para receber cartela digital preenchida em tempo real. Regras canônicas em `docs/REGRAS.md`; arquitetura e contratos em `docs/ARQUITETURA.md`.

## Comandos

- `npm run dev` — servidor (3000) + Vite (5173) com proxy `/api`.
- `npm run build` — compila o front em `dist/`.
- `npm start` — `node server/index.js` em `0.0.0.0:3000` (imprime URLs local e LAN).
- `npm run open` — igual ao start, abrindo o navegador local.
- `npm test` — testes do domínio/servidor com `node --test`.
- `npm run typecheck` — `tsc --noEmit`.
- `npm run build:win` — gera `BingoLAN.exe` (Node SEA) e o instalador NSIS em `release/` (ver README).

## Regras pétreas

1. **Servidor zero dependências de runtime**: `server/` importa só módulos nativos do Node (`node:*`). Não adicionar `express`, `better-sqlite3`, `socket.io` etc. O servidor precisa rodar no Windows só com Node + `dist/`.
2. **Cross-platform**: `node:path`, sem comandos Unix no fluxo do servidor; scripts npm devem funcionar no Windows.
3. **Autoridade no servidor**: sorteio, cartelas, vitória, contagens e reset vivem em `server/game.js`. O front não decide regra.
4. **Nunca expor** `participantId` ou cartelas de terceiros em `publicSession`/SSE/histórico resumido. Só `join` e `GET /api/participants/:id` devolvem a cartela do próprio participante.
5. **Persistência atômica** em `data/state.json`; toda mutação salva. Nada de estado só em memória ou `localStorage` como fonte da verdade (localStorage guarda apenas a credencial do participante).
6. **SSE** é o canal de tempo real; todo evento carrega a sessão pública completa.
7. **Premiação (`config.pattern`, modo `cards`)**: `terno` (3 casas), `quadra` (4) e `quina` (5) vencem ao atingir o limiar em qualquer linha ativa conforme a direção `winMode` (`horizontal`, `vertical` ou `both`). **`full` (cartela cheia)** vence só com 25 casas (24 números + coringa), ignora a direção (`winMode` canonicalizado para `both`) e **não gerencia terno/quadra/quina** (`lines: []`). No modo `draw`, premiação/direção/metas são ignoradas.
8. **Coringa**: centro da cartela (índice 12) é `null`, sempre marcado, conta em linhas horizontais/verticais e no total da cartela cheia.
9. **Metas e etapas (`winnersTarget`, `continueToFull`, `fullWinnersTarget`, `stage`)**: cada jogo começa em `stage = "primary"`. **Meta efetiva** = `cardsCount > 0 ? min(metaConfigurada, cardsCount) : metaConfigurada` (`effectiveStageTarget`); a etapa conclui quando `stageWinnersCount >= metaEfetiva` (meta atingida ou todas as cartelas venceram). Meta inicial = `winnersTarget`; na etapa `"full"` (quando `continueToFull = true` e `pattern !== "full"`) = `fullWinnersTarget`; `pattern = "full"` direto é etapa única com padrão efetivo `full` e meta `winnersTarget`. **Auto-avanço:** se a meta configurada for maior que o número de cartelas (`metaConfigurada > cardsCount > 0`), houver próxima etapa (`hasNextStage`) e todas as cartelas vencerem, `drawBall` chama `advanceStage` no mesmo sorteio (o `draw` já retorna `stage = "full"`, sem pausar em `STAGE_COMPLETE`). Caso contrário, com a etapa concluída `drawBall` retorna `STAGE_COMPLETE` (409). `advanceStage` manual só com `hasNextStage` + etapa concluída, mantém cartelas/pedras e já declara cartelas com 25 casas como vencedoras `full`. Cartelas vencem uma vez por etapa (quem venceu a inicial pode vencer a cartela cheia). `stats.stageTarget` = meta efetiva. `startNewGame` volta `stage = "primary"`.
10. **Novo jogo (`POST /api/session/new-game`)**: mantém `session.id`, `code`, `config` e os participantes (mesmo `participantId`); gera cartelas novas únicas e diferentes de todas as do jogo anterior; novo `gameId`, `gameNumber + 1`, `gameStartedAt`, `drawn = []`, `winners = []`, `stage = "primary"`. Arquiva o jogo anterior se teve resultado (`drawn.length > 0 || winners.length > 0`, `endReason = "new_game"`); jogo sem pedras sorteadas não vai ao histórico. As páginas `/cartela` detectam novo `gameId`, refazem `GET /api/participants/:id` e trocam a cartela sem reload/QR (com aviso "Novo jogo iniciado").
11. **Recomeçar** arquiva o jogo atual (se teve resultado, `endReason = "reset"`) e cria **nova sala** (`id` novo, novo código no modo `cards`, `gameNumber = 1`, `stage = "primary"`), preservando `mode`, `maxNumber`, `winMode`, `pattern`, `winnersTarget`, `continueToFull`, `fullWinnersTarget`. Criar bingo arquiva o jogo ativo (se teve resultado) com `endReason = "new_session"`. Registros antigos sem `pattern`/metas/gameId/stage são lidos como `quina`, metas 1, `continueToFull = false`, `gameId = id`, `gameNumber = 1`, `stage = "primary"`, `endReason = "reset"`.
12. **Histórico**: um registro por jogo arquivado com `id = gameId`, `roomId = session.id`, `code`, `gameNumber`, config completa, `startedAt` (início do jogo), `endedAt`, `endReason`, `drawn`, `stats`, `winners` (com `pattern`, `stage`, `lines`, `cardNumbers`) e `participants`. Resumo leve sem `cardNumbers`/`drawn`; detalhe normalizado; busca/filtro por premiação na UI.
13. **`nearBingoCount` / status `near`**: cartelas não vencedoras **da etapa atual** a exatamente 1 pedra do padrão efetivo da etapa — melhor linha ativa com 2/3/4 casas (terno/quadra/quina) ou 24 casas totais (cartela cheia).
14. **Anúncio de BINGO**: ao aumentar a quantidade de vencedores (inclusive na virada de etapa), tocar `playBingoChime()` (Web Audio API, sem assets) e montar `ConfettiBurst` no operador e nas páginas dos participantes; nunca tocar no carregamento inicial. Banners: próprio vencedor, vencedor atual para os demais e "Você já garantiu ..." para quem venceu etapa anterior.
15. **Português do Brasil** em UI, mensagens de erro e docs.
16. **Título (`title`) e `drawnAt`**: `title` é campo da sessão (não de `config`), normalizado por `normalizeTitle` (espaços colapsados, 1..60 chars, vazio/inválido → `"Bingo"`), definido em `POST /api/sessions`, editável em `POST /api/session/title` (`updateTitle` → `broadcastState`), preservado em Novo jogo/Recomeçar/histórico (`title` no resumo e no detalhe; antigos sem título → `"Bingo"`). `drawnAt` é um array de timestamps ISO alinhado a `drawn` (push em `drawBall`, mantido ao avançar etapa, zerado no Novo jogo, arquivado no detalhe do histórico; antigos sem `drawnAt` → `[]`).
17. **Feed e tema**: `OccurrencesFeed` é derivado só do estado público (não criar endpoint extra); Home, entrar, cartela, operador e histórico seguem o tema azul-marinho/dourado/vermelho sem enfeites natalinos, com boa legibilidade e responsividade.

## Frontend

- Vite + React + TypeScript + Tailwind v4 (`@tailwindcss/vite`; CSS `@import "tailwindcss";` + `@theme`; sem PostCSS improvisado).
- Visual: tema premium **azul-marinho profundo** (`#050d1b` + brilhos radiais discretos), **dourado** (`#f5c451`) e **vermelho** (`#d7263e`), inspirado nas imagens de referência do Humberto, **sem enfeites natalinos/feriados**. Cards em vidro azul-escuro (`.card`/`.card-gold`) com borda dourada, títulos em degradê dourado (`.gold-text`), botão principal vermelho em pílula (`.btn-primary`), botão dourado (`.btn-gold`), chips escuros/dourados (`.chip-dark`/`.chip-gold`), inputs escuros (`.field`). Componentes compactos, sombras suaves. Cores B-I-N-G-O: B vermelho, I âmbar, N verde, G azul, O violeta.
- Painel do operador: layout compacto sem sidebar — cabeçalho com título editável inline (`EditableTitle` → `POST /api/session/title`), chips e ações; linha superior com estatísticas + `AccessPanel` ("Participe pelo celular": QR branco com glow dourado + link + código + LAN); grade principal com participantes à esquerda, `StagePanel` + mesa no centro e `BallCard` ("Pedra atual"/"Controles do sorteio", botão **Sortear próxima pedra**, "Últimas pedras" `RecentBall`), `WinnersPanel` e feed `OccurrencesFeed` ("Últimas ocorrências": pedras com `drawnAt`, vitórias `QUINA!`/`QUADRA!`/`TERNO!`/`BINGO!`, entradas, início do jogo; máx. 14; "Ver histórico completo") à direita, com wrappers `contents lg:flex` e `order-*` para a ordem responsiva no mobile. Home tem campo `#bingo-title`; cartela mostra o título do jogo; histórico mostra título e busca por título.
- Animações com `motion/react` (entrada da pedra, casa marcada, modal, confetes de BINGO em `ConfettiBurst`). Suaves e curtas. Som do BINGO via Web Audio API (`src/lib/sound.ts`), sem arquivos externos; disparado por `useBingoAnnouncement(winnerCount)` quando a contagem de vencedores aumenta.
- Responsivo: operador em desktop/tablet; cartela do participante pensada para celular (max-width ~460px).
- Acessibilidade: labels em inputs, botões com `aria-label` quando só ícone, foco visível, modal com Esc/backdrop.
- Cores dinâmicas por coluna via estilo inline (`src/lib/bingo.ts`), não classes Tailwind montadas dinamicamente.

## Agentes do projeto (`.opencode/agent/`)

- `bingo-regras` — guarda `docs/REGRAS.md`, critérios de aceite e revisão de conformidade.
- `bingo-arquitetura` — contratos, modelo de dados, decisões estruturais.
- `bingo-ux-ui` — telas, design system, responsividade, animações.
- `bingo-backend` — servidor, domínio, persistência, testes.
- `bingo-frontend` — React/TS, SSE, animações, build.

Antes de mudança relevante, conferir a regra correspondente em `docs/REGRAS.md`. Depois de alterar regra, atualizar `server/game.js`, testes, `docs/REGRAS.md` e UI juntos.
