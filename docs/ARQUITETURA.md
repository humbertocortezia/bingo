# Arquitetura — Bingo LAN

## Visão geral

Aplicação web local servida pelo próprio PC. Um único processo Node serve API + SSE + front compilado; celulares na mesma rede acessam pelo IP LAN via link/QR.

```
PC (operador)  ──HTTP/SSE──┐
                           ├─ Node (0.0.0.0:3000)  — se ocupada, tenta 3001, 3002…
Celulares (participantes) ─┘   ├─ server/index.js  (HTTP, rotas, SSE, estáticos, IP LAN)
                               ├─ server/game.js   (regras puras, sem I/O)
                               ├─ server/network.js (IPs LAN)
                               ├─ server/store.js  (data/state.json atômico)
                               └─ dist/            (front Vite/React compilado)
```

## Stack

- **Front**: Vite + React 19 + TypeScript + Tailwind CSS v4 + Motion (`motion/react`) + lucide-react + qrcode.react + react-router-dom. Som do BINGO via Web Audio API (sem assets).
- **Servidor**: Node ESM puro — só módulos nativos (`node:http`, `node:fs`, `node:os`, `node:crypto`, `node:path`, `node:url`, `node:child_process`, `node:sea`). **Zero dependências de runtime** (Windows só precisa de Node + `dist/`).
- **Realtime**: Server-Sent Events (`GET /api/events`); ações por POST. Sem WebSocket.
- **Persistência**: `data/state.json` atômico (tmp + rename). Sem banco nativo.
- **QR code**: gerado no cliente com `qrcode.react` a partir do link LAN (IP + porta real + código).

## Estrutura de pastas

```
.opencode/agent/        5 agentes de projeto (regras, arquitetura, ux-ui, backend, frontend)
docs/                   REGRAS.md (canônico) + ARQUITETURA.md
server/
  index.js              HTTP + rotas + SSE + estáticos + start + fallback de porta
  game.js               domínio puro: sala/jogo/etapa, cartela, sorteio, premiação, metas, histórico
  store.js              persistência JSON atômica
  network.js            detecção/ranking de IPs LAN (oculta virtuais quando há físico)
  test/                 testes com node:test (game, api, rede, store)
scripts/dev.mjs         sobe servidor + Vite juntos em dev (cross-platform)
src/
  main.tsx / App.tsx    rotas SPA
  index.css             Tailwind v4 + tokens + utilitários (.card, .btn, .field)
  lib/                  types, api, bingo (cores/helpers de premiação/etapa), hooks SSE,
                        storage, clipboard, sound (Web Audio), useBingoAnnouncement
  components/           Layout, Ball, Board, MiniCard, Modal, Segmented, ConfettiBurst
  pages/                HomePage, OperatorPage, JoinPage, CardPage, HistoryPage
data/                   runtime (state.json) — não versionar
dist/                   build do front — servido pelo Node
iniciar.bat             atalho Windows: node server/index.js --open
installer/              bingo-lan.nsi (instalador NSIS) + bingo-lan.ico
scripts/build-win.mjs   vite build → esbuild (CJS) → blob SEA → node.exe + postject → ícone/versão (resedit) → makensis
release/                saída do build:win (não versionado)
```

## Modelo de dados (`data/state.json`)

```jsonc
{
  "current": { /* Session | null */ },
  "history": [ /* ArchivedGame[] — mais recente primeiro, máx 100 */ ]
}
```

Session (sala + jogo atual):
```jsonc
{
  "id": "uuid-da-sala", "code": "ABC123",       // code null no modo draw; fixos entre jogos da sala
  "title": "Bingo da Confraternização",          // título do evento (1..60 chars; vazio => "Bingo")
  "mode": "draw" | "cards", "status": "active",
  "createdAt": "ISO",                            // criação da sala
  "gameId": "uuid-do-jogo", "gameNumber": 1, "gameStartedAt": "ISO",
  "stage": "primary" | "full",                   // etapa atual do jogo
  "config": {
    "maxNumber": 75, "winMode": "both", "pattern": "quina",  // pattern: terno|quadra|quina|full
    "winnersTarget": 2, "continueToFull": true, "fullWinnersTarget": 1
  },
  "drawn": [12, 40, 3],                          // ordem de saída no jogo atual (mantida ao avançar etapa)
  "drawnAt": ["ISO", "ISO", "ISO"],              // horário de cada pedra, alinhado a drawn (zerado no Novo jogo)
  "participants": [ { "id": "uuid-secreto", "name": "Ana", "joinedAt": "ISO",
                      "card": { "id": "uuid", "numbers": [ /* 25, null no índice 12 */ ] } } ],
  "winners": [ { "participantId": "uuid", "participantName": "Ana", "cardId": "uuid",
                 "cardNumbers": [ /* 25 */ ], "at": "ISO", "ballNumber": 12, "ballLetter": "B",
                 "pattern": "quina", "stage": "primary",
                 "lines": [ { "type": "horizontal", "index": 2 } ] } ]  // full => lines []
}
```

Regras de estado:
- `pattern = "full"` → `winMode` canonicalizado `"both"`, `continueToFull = false`, `fullWinnersTarget = winnersTarget`. Etapa única com padrão efetivo `full` e meta `winnersTarget`.
- `continueToFull = true` (com `pattern` de linha) → duas etapas: `primary` (meta `winnersTarget`, padrão `config.pattern`) e `full` (meta `fullWinnersTarget`, padrão efetivo `full`). `config.pattern` continua sendo a premiação inicial.
- `startNewGame`: novo `gameId`, `gameNumber + 1`, `gameStartedAt`, `stage = "primary"`, `drawn = []`, `winners = []`; no modo `cards` cada participante (mesmo `id`) ganha nova `card` (`id` novo, números únicos e diferentes de todas as cartelas do jogo anterior).
- `advanceStage`: muda `stage` para `"full"`; mantém cartelas, participantes, `drawn` e `winners`; cartelas já com 25 casas marcadas viram vencedoras `full` na hora.

ArchivedGame (um por jogo arquivado, sem tokens/cartelas de não vencedores):
```jsonc
{
  "id": "gameId", "roomId": "session.id", "code": "ABC123", "title": "Bingo da Confraternização",
  "gameNumber": 1,
  "mode": "cards",
  "config": { "maxNumber": 75, "winMode": "both", "pattern": "quina", "columnSize": 15,
              "winnersTarget": 2, "continueToFull": true, "fullWinnersTarget": 1 },
  "startedAt": "ISO", "endedAt": "ISO",
  "endReason": "new_game" | "reset" | "new_session",
  "drawn": [ /* ordem completa */ ],
  "drawnAt": [ /* horários ISO alinhados a drawn */ ],
  "stats": { /* snapshot incluindo winnersCount total, stageWinnersCount, stageTarget efetivo, stageComplete, canAdvanceStage */ },
  "winners": [ /* público + cardNumbers; pattern, stage, lines */ ],
  "participants": [ { "name": "Ana", "joinedAt": "ISO", "status": "won|near|playing" } ]
}
```
Jogos sem nenhuma pedra sorteada não são arquivados. Registros antigos sem `pattern`/metas/`gameId`/`gameNumber`/`stage`/`endReason`/`startedAt` são normalizados por `normalizeArchived` (quina, metas 1, `continueToFull=false`, `gameNumber=1`, `roomId=id`, `startedAt=createdAt`, `endReason="reset"`, `stage="primary"`).

## API HTTP

| Método | Rota | Body | Resposta | Erros principais |
|---|---|---|---|---|
| GET | `/api/health` | — | `{ ok: true }` | — |
| GET | `/api/network` | — | `{ port, hostname, addresses: [{ address, interface, preferred }] }` | — |
| GET | `/api/session` | — | `{ session: PublicSession \| null }` | — |
| GET | `/api/events` | — | SSE (`state`, `draw`) | — |
| POST | `/api/sessions` | `{ mode, maxNumber, title?, winMode?, pattern?, winnersTarget?, continueToFull?, fullWinnersTarget? }` | 201 `{ session }` | `INVALID_*` 400 |
| POST | `/api/session/title` | `{ title }` | `{ session }` (título normalizado; SSE `state`) | `NO_ACTIVE_SESSION` 404 |
| POST | `/api/session/draw` | `{}` | `{ session, ball, newWinners }` | `NO_ACTIVE_SESSION` 404, `STAGE_COMPLETE` 409, `ALL_DRAWN` 409 |
| POST | `/api/session/advance-stage` | `{}` | `{ session, newWinners }` | `NO_ACTIVE_SESSION` 404, `NOT_CARDS_SESSION` 400, `NO_NEXT_STAGE` 409, `STAGE_NOT_COMPLETE` 409 |
| POST | `/api/session/new-game` | `{}` | `{ session }` | `NO_ACTIVE_SESSION` 404 |
| POST | `/api/session/reset` | `{}` | `{ session }` (nova sala) | `NO_ACTIVE_SESSION` 404 |
| POST | `/api/session/join` | `{ code, name, participantId? }` | `{ participantId, participant, cardId, numbers, code, gameId, gameNumber, session }` | `CODE_NOT_FOUND` 404, `NAME_TAKEN` 409, `INVALID_NAME` 400 |
| GET | `/api/participants/:id` | — | `{ participant, cardId, numbers, code, gameId, gameNumber, session }` | `PARTICIPANT_NOT_FOUND` 404 |
| GET | `/api/history` | — | `{ sessions: HistorySummary[] }` | — |
| GET | `/api/history/:id` | — | `{ session: ArchivedGame }` (id = gameId) | `HISTORY_NOT_FOUND` 404 |

Erros: `{ error: { code, message } }`.

### SSE

`GET /api/events` envia:
- ao conectar: `event: state`, `data: { session }` (snapshot atual, mesmo `null`)
- em criar/resetar/novo jogo/entrar/avançar etapa: `event: state`, `data: { session }`
- após sorteio: `event: draw`, `data: { session, ball, newWinners }`
- heartbeat: comentário `: ping` a cada 15s

Todo payload leva a sessão pública completa; o front nunca depende de eventos perdidos (ao reconectar recebe o snapshot). EventSource reconecta sozinho.

### Fluxos de jogo

- **Sorteio**: `draw` (POST) → `game.drawBall` → pausa com `409 STAGE_COMPLETE` se a etapa atual já está concluída (`stageWinnersCount >= meta efetiva`, onde `meta efetiva = cardsCount > 0 ? min(metaConfigurada, cardsCount) : metaConfigurada`). Se a meta configurada for inalcançável (`metaConfigurada > cardsCount > 0`), houver próxima etapa (`continueToFull`, `stage = "primary"`) e todas as cartelas vencerem a etapa, `drawBall` chama `advanceStage` no mesmo sorteio e o `draw` já retorna `session.stage = "full"` (auto-avanço), sem ficar preso em `STAGE_COMPLETE`.
- `stats.stageTarget` expõe a meta efetiva; `isTargetUnreachable(session)` e `effectiveStageTarget(session)` ficam em `game.js`.
- **Avançar etapa**: `advance-stage` (POST) → `game.advanceStage` valida `hasNextStage` e `isStageComplete`, muda `stage = "full"`, avalia cartelas já completas como vencedoras `full`, salva e faz `broadcastState`.
- **Novo jogo**: `new-game` (POST) → se o jogo tem resultado (`drawn.length > 0 || winners.length > 0`), arquiva com `endReason = "new_game"`; `game.startNewGame` renova cartelas (mantendo `participantId`), incrementa `gameNumber`, gera novo `gameId`, zera `drawn`/`winners` e volta `stage = "primary"`; salva e faz `broadcastState`. As páginas `/cartela` detectam `liveSession.gameId !== data.gameId` com a mesma sala, buscam `GET /api/participants/:id` e trocam a cartela sem reload; mostram o aviso "Novo jogo iniciado".
- **Recomeçar**: `reset` (POST) → arquiva o jogo atual (se tiver resultado, `endReason = "reset"`) e cria nova sala/sessão (novo `id`, novo código no modo `cards`, `gameNumber = 1`, `stage = "primary"`, mesma config incluindo metas/`continueToFull`). Participantes antigos recebem `404` e a página mostra "Esta rodada foi encerrada".

## Frontend

- **Identidade visual**: tema premium azul-marinho profundo (`#050d1b` + brilhos radiais discretos) com dourado (`#f5c451`) e vermelho (`#d7263e`), sem enfeites natalinos — inspirado nas imagens de referência. `index.css` define `--color-brand` dourado, `.card`/`.card-gold` (vidro azul-escuro com borda dourada), `.btn-primary` (pílula vermelha com borda dourada), `.btn-gold`, `.btn-outline`/`.btn-ghost`/`.btn-danger-outline` escuros, `.field` escuro, `.chip-dark`/`.chip-gold`, `.gold-text`, `.section-title`. Componentes reestilizados: `Layout` (header translúcido escuro), `Board` (cabeçalhos em degradê da coluna e casas escuras; sorteadas viram bolinhas coloridas), `MiniCard`, `Modal`, `Segmented`.
- Rotas: `/` (Home), `/operador`, `/entrar` e `/entrar/:code`, `/cartela`, `/historico`.
- `useLiveSession`: GET `/api/session` + EventSource `/api/events`; expõe `{ session, loading, connected, error, lastDraw, refresh }`. `session.gameId` identifica o jogo atual; `session.stage` a etapa.
- Home: campo **Título do bingo** (`#bingo-title`, opcional, 60 chars), modo, máximo 75/90, **Premiação** (Terno/Quadra/Quina/Cartela cheia — grid 2×2 no mobile / 4 colunas no desktop), **Direção** (só para linha), **meta de ganhadores** (`NumberStepper` 1..99), switch **Continuar para cartela cheia** e meta da etapa final (`fullWinnersTarget`) quando ligado. Em cartela cheia a direção/continuação somem.
- Operador: layout compacto sem sidebar — cabeçalho em uma linha com `EditableTitle` (título do evento inline com lápis → input + salvar/cancelar via `POST /api/session/title`, Enter salva/Esc cancela; operador e participantes recebem via SSE), chips de modo/jogo/premiação/direção, status "Tempo real" e botões "Novo jogo" (só cards) e "Recomeçar"; linha superior com 4 cartões de estatística compactos (`StatCard`: Pedras sorteadas com barra, Participantes, Cartelas e Perto do bingo; 3 no modo sorteio: Pedras sorteadas, Restantes e Total de casas) e `AccessPanel` horizontal (`Participe pelo celular`: QR branco 76px com glow dourado + código + link + LAN + seletor de IP); grade principal `lg:grid-cols-[240px_minmax(0,1fr)_310px] xl:grid-cols-[270px_minmax(0,1fr)_340px]` (no modo sorteio, duas colunas) com **Participantes à esquerda** (avatares em degradê), **centro = `StagePanel` compacto (meta efetiva, próxima etapa, CTAs "Continuar para cartela cheia" / "Novo jogo") + Mesa de bingo** (`Board` escuro com casas de 32/36px e números maiores) e **direita = `BallCard` "Pedra atual"** (bola grande 176/208px com halo/anel dourado e animação spring; botão pílula vermelho **Sortear próxima pedra** ou CTA correspondente quando `stageComplete`; status "Sorteio em andamento"/"Etapa concluída"/"Jogo concluído"; `X de Y pedras`; "Últimas pedras" com `RecentBall` brancas de contorno colorido), **`WinnersPanel`** (quando há vencedores) e feed `OccurrencesFeed` ("Últimas ocorrências (Ao vivo)") com scroll interno e "Ver histórico completo". Modais distintos de **Novo jogo** (mantém pessoas/código, cartelas novas automáticas) e **Recomeçar** (nova sala/código). No mobile a ordem é: cabeçalho → estatísticas → acesso/QR → etapa → pedra atual/controles → mesa → participantes → vencedores → ocorrências (via wrappers `contents lg:flex` + `order-*`).
- `OccurrencesFeed`: derivado só do estado público (`drawnAt`, `drawn`, `participants.joinedAt`, `winners`, `gameStartedAt`, `title`, `config`) — entradas: início do jogo, entradas de participantes, pedras sorteadas (letra + número), vitórias (`QUINA!`/`QUADRA!`/`TERNO!`/`BINGO!` + nome + linha/cartela cheia); ordena por horário desc (empate pelo índice), exibe até 14 com `HH:mm` e link para `/historico`.
- Participante: `localStorage` (`bingo.participant.v1` = `{ code, id, name }`); `GET /api/participants/:id`; etapa atual define padrão efetivo (`effectiveStagePattern`) e progresso (`computeCardProgress`); título do evento em destaque acima do nome; chips de sala/jogo/etapa/premiação; cartela escura (não marcadas com tom da coluna, marcadas com degradê da coluna, coringa com estrela, destaque dourado nas linhas vencedoras/cartela cheia); ao detectar novo `gameId` na mesma sala refaz `GET /api/participants/:id` e atualiza a cartela automaticamente (sem reload/QR); vencedores por etapa (`winner.stage`), aviso de vitória anterior ("BINGO! Você já garantiu ...! Agora a disputa é pela cartela cheia."), anúncio de vencedor atual, banner de vitória própria.
- Histórico: título do jogo em destaque, chip dourado `Jogo N`, data, chips de modo/pedras/config/código, resumo "Encerrado em ...", busca por título/participante/código/prêmio/data (normalizada sem acento/caixa) e filtro por premiação (`Só sorteio`, `Terno`, `Quadra`, `Quina`, `Cartela cheia`); detalhe expansível escuro com vencedores (`describePrize`, `MiniCard` com `full` destacando 25 casas), pedras na ordem e participantes.
- **Anúncio de BINGO**: `useBingoAnnouncement(winnerCount)` compara a contagem de vencedores com o valor anterior (ignora o carregamento inicial); ao aumentar, chama `playBingoChime()` (Web Audio API, 5 notas ascendentes, sem assets) e incrementa um contador que monta `ConfettiBurst` (32 confetes animados com Motion, `pointer-events-none`). Usado no operador (`session.stats.winnersCount`, cobre inclusive virada de etapa) e na página do participante (`liveSession.winners.length`).
- Link LAN: `window.location.protocol` + IP escolhido (`/api/network` ou hostname atual se já for IP LAN) + `network.port` + `/entrar/${code}`.

## Decisões

- **SSE em vez de WebSocket**: só o servidor empurra estado; ações são POSTs. EventSource reconecta nativo, menos código e zero dependências.
- **JSON atômico em vez de SQLite**: uma sessão ativa + histórico pequeno, uma máquina, um processo. Evita módulo nativo (compilação no Windows) e mantém runtime do servidor com zero dependências.
- **Servidor zero-dep**: no Windows basta Node + pasta do projeto (com `dist/`). Sem `npm install` em produção.
- **`dist/` é artefato servido pelo Node**: `npm start`/`iniciar.bat` não sobem Vite.
- **Autoridade no servidor**: sorteio, geração de cartela, premiação, metas, etapas, vitória e contagens ficam em `game.js`; o front só desenha.
- **`participantId` como credencial estável da sala**: UUID aleatório sobrevive ao Novo jogo (a cartela é renovada no mesmo participante); nunca vai para estado público.
- **Jogo x sala**: `session.id`/`code` representam a sala; `gameId`/`gameNumber` representam o jogo dentro dela. Isso permite manter pessoas e código no Novo jogo e arquivar cada jogo separadamente (`id` do histórico = `gameId`).
- **Histórico é snapshot por jogo**: guarda config completa, resultados, vencedores com `stage` e `cardNumbers`; resumo leve para listagem; normalização na leitura garante compatibilidade com dados antigos.
- **Som sem arquivos**: fanfarra sintetizada com Web Audio API; se o navegador bloquear autoplay, permanece silenciosa sem quebrar a animação/banner.

## Dev e produção

- `npm run dev`: servidor (3000) + Vite (5173, proxy `/api`). Para testar link LAN de verdade, usar build: `npm run build && npm start`.
- `npm run build`: gera `dist/`.
- `npm start`: `node server/index.js` (0.0.0.0:3000; se ocupada tenta 3001…3002 até 20) e imprime URLs local/LAN.
- `node server/index.js --open`: abre o navegador local ao subir (usado pelo `iniciar.bat`).
- `npm run build:win`: gera `release/BingoLAN/` (exe + `dist/`) e `release/BingoLAN-Setup-<versão>.exe`. `server/paths.js` resolve `dist/` e a pasta de dados nos dois modos (projeto ou executável, via `node:sea`). `esbuild`, `postject` e `resedit` são só ferramentas de build (devDependencies), e o servidor continua sem dependências de runtime.
- `npm test`: `node --test server/test/*.test.js`.
- `npm run typecheck`: `tsc --noEmit`.
