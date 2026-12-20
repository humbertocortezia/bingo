# Regras de negócio — Bingo LAN

Fonte canônica das regras. Código, UI, testes e histórico devem seguir isto.
Implementação de referência: `server/game.js` + `server/test/game.test.js` + `server/test/api.test.js`.

## 1. Modos

| Modo | Valor | Quem usa | Tem cartelas? | Tem código/QR? |
|---|---|---|---|---|
| Só sorteio | `draw` | Operador | Não | Não |
| Com cartelas | `cards` | Operador + participantes | Sim | Sim |

Ambos sorteiam pedras e mantêm mesa, última pedra, ordem de saída e histórico.
Premiação, direção, metas e etapas só se aplicam ao modo `cards`. No modo `draw`, a configuração é canonicalizada e ignorada: `pattern = "quina"`, `winMode = "horizontal"`, `winnersTarget = 1`, `continueToFull = false`, `fullWinnersTarget = 1`, `stage = "primary"`.

## 2. Configuração da sessão (`config`)

- `mode`: `draw` | `cards`.
- `title` (título do evento, campo da sessão — não de `config`): texto simples com espaços colapsados, até 60 caracteres; vazio/inválido vira `"Bingo"` (`normalizeTitle`). Pode ser definido na criação (`POST /api/sessions`) e editado pelo operador a qualquer momento via `POST /api/session/title` (`{ title }`), sincronizado via SSE. Preservado em Novo jogo, Recomeçar e no histórico (`title` no resumo e no detalhe; registros antigos sem título são lidos como `"Bingo"`).
- `maxNumber`: total de pedras. A UI oferece **75** (clássico) e **90** (cheio). O motor aceita qualquer múltiplo de 5 entre 25 e 100.
- `pattern` (premiação inicial, só `cards`): `terno` | `quadra` | `quina` | `full` (cartela cheia). Default `quina`. Inválido → `INVALID_PATTERN`.
- `winMode` (direção, só `cards` e apenas para `terno`/`quadra`/`quina`): `horizontal` | `vertical` | `both`. Default `both`. Inválido → `INVALID_WIN_MODE`. Em `pattern = "full"` é canonicalizado para `both`.
- `winnersTarget` (meta de ganhadores): inteiro de **1 a 99**, default `1`. É a meta da premiação inicial (ou da cartela cheia quando `pattern = "full"`). Inválido → `INVALID_WINNERS_TARGET`.
- `continueToFull` (continuar para cartela cheia): booleano, default `false`. Só pode ser `true` quando `pattern !== "full"`; com `pattern = "full"` é canonicalizado para `false`.
- `fullWinnersTarget`: inteiro de **1 a 99**, default `1`. Meta da etapa final de cartela cheia, usada apenas quando `continueToFull = true`. Inválido quando aplicável → `INVALID_FULL_WINNERS_TARGET`. Canonicalização: se `continueToFull = false` e `pattern !== "full"` → `1`; se `pattern = "full"` → igual a `winnersTarget`.
- `columnSize = maxNumber / 5`. Colunas sempre **B, I, N, G, O**, nesta ordem.
- O número `n` pertence à coluna `floor((n - 1) / columnSize)`; a coluna `c` (0-based) cobre `[c*columnSize + 1, (c+1)*columnSize]`.

Exemplos: 75 → B 1–15, I 16–30, N 31–45, G 46–60, O 61–75. 90 → B 1–18, I 19–36, N 37–54, G 55–72, O 73–90.

## 3. Cartela (modo `cards`)

- Grade 5×5 (25 casas, row-major, índice `row*5 + col`).
- **Casa central (índice 12, linha 3, coluna N) é o coringa**: armazenada como `null` e **sempre conta como marcada** em qualquer linha/coluna e no total da cartela cheia.
- Cada coluna tem 5 números distintos da sua faixa (na coluna N sobram 4 números reais + coringa).
- **Cartelas únicas** dentro do jogo (garantido por assinatura; regenera em colisão).
- **1 cartela por participante** por jogo. No **Novo jogo**, cada participante recebe uma cartela nova, única entre as novas e diferente de todas as cartelas do jogo anterior.

## 4. Participante

- Entra com **código da sessão + nome**.
- Código: 6 caracteres maiúsculos de `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (sem `I`, `O`, `0`, `1`), único entre sessão atual e histórico; comparação case-insensitive e sem espaços nas pontas.
- Nome: 1 a 40 caracteres após `trim` e colapso de espaços; **único na sala** comparando sem acento e sem diferenciar maiúsculas/minúsculas (`NAME_TAKEN`).
- `participantId` é um UUID secreto do dispositivo (salvo no `localStorage`). Reenviar `participantId` válido da sessão atual devolve a **cartela atual** daquele participante (inclusive depois de um Novo jogo). Nunca aparece em estado público/SSE.
- Sem sessão `cards` ativa com o código informado → `CODE_NOT_FOUND`.
- Participante que entra no meio de um jogo em andamento recebe cartela nova e participa da etapa atual (e das seguintes).

## 5. Sorteio de pedras

- Escolhe uniformemente ao acaso uma pedra ainda não sorteada usando `crypto.randomInt`.
- **Nunca repete** pedra no mesmo jogo (a sequência `drawn` é mantida ao avançar de etapa; é zerada no Novo jogo/Recomeçar).
- `drawnAt`: array de timestamps ISO alinhado a `drawn` (um por pedra sorteada no jogo atual), registrado em `drawBall`; mantido ao avançar de etapa, zerado no Novo jogo e arquivado no detalhe do histórico. Sessões/registros antigos sem `drawnAt` retornam `[]`.
- Cada pedra tem `{ number, letter }`.
- **Sorteio pausado:** com etapa concluída (`stageComplete`), `POST /api/session/draw` retorna **409 `STAGE_COMPLETE`** até o operador avançar de etapa (quando permitido) ou iniciar outro jogo.
- `ALL_DRAWN` (409) quando todas as pedras já saíram (modo `draw` ou situação sem etapa concluída).

## 6. Premiação, direção, metas e etapas (modo `cards`)

### 6.1 Premiação e direção

A sessão escolhe uma **premiação** (`config.pattern`). Para `terno`, `quadra` e `quina`, a **direção** (`config.winMode`) define quais linhas contam. O **coringa central sempre conta como casa marcada**.

| Premiação | `pattern` | Condição para vencer | Linhas consideradas |
|---|---|---|---|
| Terno | `terno` | 3 casas marcadas em uma linha/coluna ativa | conforme `winMode` |
| Quadra | `quadra` | 4 casas marcadas em uma linha/coluna ativa | conforme `winMode` |
| Quina | `quina` | 5 casas marcadas em uma linha/coluna ativa (linha/coluna completa) | conforme `winMode` |
| Cartela cheia | `full` | 25 casas marcadas (24 números + coringa) | nenhuma — direção ignorada |

- `horizontal`: linhas 0..4. `vertical`: colunas 0..4. `both`: todas as 10.
- **Cartela cheia não gerencia terno, quadra ou quina**: mesmo que linhas fiquem com 3/4/5 casas marcadas, nenhum vencedor é registrado antes das 25 casas. Só há bingo com a cartela completa.
- Em `terno`/`quadra`/`quina`, a linha vence ao **atingir o limiar** (≥ 3, ≥ 4, ≥ 5 casas marcadas, respectivamente).

### 6.2 Etapas (`stage`) e meta de ganhadores

Cada jogo tem `stage`: `primary` (etapa inicial) ou `full` (etapa final de cartela cheia). Todo jogo começa em `primary`.

- **Padrão efetivo da etapa:** `full` se `config.pattern = "full"` ou `stage = "full"`; senão `config.pattern`. `config.pattern` continua guardando a premiação inicial (ex.: `quina`).
- **Meta da etapa:**
  - `stage = "primary"` → `config.winnersTarget`;
  - `stage = "full"` → `config.fullWinnersTarget` (quando a etapa final veio de `continueToFull`);
  - `pattern = "full"` direto → etapa única `primary` com padrão efetivo `full` e meta `winnersTarget`.
- **Contagem por etapa:** `stageWinnersCount` = vencedores registrados na etapa atual. Cartelas que já venceram a **etapa atual** não vencem de novo na mesma etapa. Cartelas que venceram a etapa inicial **podem vencer a cartela cheia** na etapa final (cada cartela pode ter 1 vitória na inicial + 1 na final no mesmo jogo).
- **Meta efetiva:** `metaEfetiva = cardsCount > 0 ? min(metaConfigurada, cardsCount) : metaConfigurada`. A meta nunca exige mais ganhadores do que o número de cartelas existentes (ex.: meta 5 com 2 participantes vale 2). `stats.stageTarget` e a UI expõem a meta efetiva.
- **Conclusão da etapa (`stageComplete`):** `stageWinnersCount >= metaEfetiva` — ou seja, a meta configurada foi atingida ou todas as cartelas já venceram a etapa.
- Na pedra que atinge a meta, **todas** as cartelas que completarem o padrão naquela pedra são registradas (a contagem pode ultrapassar a meta).
- **Meta inalcançável com continuação (auto-avanço):** quando a meta configurada é maior que o número de cartelas (`metaConfigurada > cardsCount > 0`), `continueToFull = true`, `pattern !== "full"` e `stage = "primary"`, ao vencerem todas as cartelas o sistema **avança automaticamente para a cartela cheia no próprio sorteio** (mesmas regras de `advanceStage`: mantém cartelas/pedras, muda `stage = "full"` e declara cartelas já completas). O jogo não fica preso à meta configurada nem em `STAGE_COMPLETE`.
- Com a etapa concluída (meta atingida normalmente ou sem próxima etapa), o sorteio pausa (`STAGE_COMPLETE`). O operador então:
  - clica em **Continuar para cartela cheia** (`POST /api/session/advance-stage`), quando `config.pattern !== "full"`, `config.continueToFull = true`, `stage = "primary"` e a etapa está concluída (meta alcançável atingida); ou
  - clica em **Novo jogo** (ver seção 8) quando não há próxima etapa (jogo concluído) — ou a qualquer momento, se quiser encerrar antes.
- `canAdvanceStage` = existe próxima etapa (`pattern !== "full"`, `continueToFull = true`, `stage = "primary"`) **e** etapa atual concluída.
- **Avançar de etapa (`advanceStage`):**
  - muda `stage` para `"full"`; mantém sessão, código, config, cartelas, participantes e pedras já sorteadas;
  - não registra nada de terno/quadra/quina na etapa final; cartelas que **já estejam com as 25 casas marcadas** no momento da virada são registradas como vencedoras da cartela cheia na hora (`lines = []`; referência de pedra = última pedra sorteada);
  - erros: sem sessão → `NO_ACTIVE_SESSION` 404; modo `draw` → `NOT_CARDS_SESSION` 400; sem próxima etapa → `NO_NEXT_STAGE` 409; meta ainda não atingida → `STAGE_NOT_COMPLETE` 409.
- **Registro do vencedor:** `{ participantId, participantName, cardId, cardNumbers, at, ballNumber, ballLetter, pattern, stage, lines }`.
  - Em `terno`/`quadra`/`quina`, `lines` lista todas as linhas ativas que atingiram o limiar naquela pedra.
  - Em `full`, `lines` é sempre `[]`.
- A sessão continua ativa após o bingo; o operador decide o próximo passo (continuar etapa, avançar ou iniciar outro jogo).

## 7. Contagem "próxima de bingo" (`nearBingoCount`)

- Número de cartelas **não vencedoras da etapa atual** a **exatamente 1 pedra** de fechar o padrão efetivo da etapa:
  - `terno`: melhor linha ativa com **2** casas marcadas (falta 1 para 3);
  - `quadra`: melhor linha ativa com **3** casas marcadas (falta 1 para 4);
  - `quina`: melhor linha ativa com **4** casas marcadas (falta 1 para 5);
  - `full`: **24** casas marcadas (23 números + coringa; falta 1 pedra para as 25).
- Status público do participante na etapa atual: `won` (venceu a etapa atual), `near` (conforme acima) ou `playing`.
- `participantsCount` = participantes na sala; `cardsCount` = total de cartelas (igual a participantes).

## 8. Persistência, jogo, Novo jogo e Recomeçar

- Estado em `data/state.json` (ou `BINGO_DATA_DIR/state.json`): `{ current, history }`, escrita **atômica** (tmp + rename) a cada mutação.
- Arquivo ausente → estado vazio. Corrompido → renomeado para `state.corrupt-<timestamp>.json` e começa vazio (sem crashar).
- `current` sobrevive a F5, fechar navegador e reiniciar o servidor.
- **Campos de jogo na sessão:** `id` (sala, fixo entre jogos), `code` (fixo na sala), `createdAt` (criação da sala), `gameId` (UUID do jogo atual), `gameNumber` (começa em 1, incrementa a cada Novo jogo), `gameStartedAt`, `stage` (`primary`/`full`), `config`, `drawn`, `participants`, `winners`.
- **Novo jogo** (`POST /api/session/new-game`): mantém a sala e as pessoas.
  - Exige sessão ativa (`NO_ACTIVE_SESSION` 404).
  - Se o jogo atual tem resultado (`drawn.length > 0` ou `winners.length > 0`), arquiva-o no histórico com `endReason = "new_game"`; jogos sem nenhuma pedra sorteada **não** vão para o histórico.
  - Mantém `id`, `code`, `config` e os participantes (mesmo `id` secreto, nome e `joinedAt`); gera **cartela nova** para cada participante (única no novo jogo e diferente de todas as cartelas do jogo anterior); novo `gameId`; `gameNumber + 1`; `gameStartedAt = agora`; `stage = "primary"`; `drawn = []`; `winners = []`.
  - O dispositivo do participante continua com o mesmo `participantId` e recebe a cartela nova automaticamente: o SSE entrega o novo `gameId`; a página `/cartela` detecta a mudança, busca `GET /api/participants/:id` e atualiza sem reload e sem novo QR code. Também toca o anúncio visual "Novo jogo iniciado".
  - `POST /api/session/new-game` funciona também no modo `draw` (zera mesa e avança `gameNumber`; sem cartelas).
- **Recomeçar** (`POST /api/session/reset`): arquiva o jogo atual (se tiver resultado) com `endReason = "reset"` e cria uma **nova sala** (`id` novo; no modo `cards`, **novo código**; `gameNumber = 1`; `stage = "primary"`; mesmas configurações, incluindo `pattern`, `winMode`, `winnersTarget`, `continueToFull`, `fullWinnersTarget`); participantes precisam entrar de novo com o novo código.
- **Criar bingo** (`POST /api/sessions`) com sessão ativa arquiva o jogo atual (se tiver resultado; `endReason = "new_session"`) antes de criar a nova sala.
- Histórico mantém no máximo 100 jogos arquivados (mais recente primeiro). `endedAt` = instante do arquivamento.
- **Compatibilidade:** sessões/arquivos antigos sem `pattern`/metas/gameId/`gameNumber`/`stage` são lidos como `quina`, `winnersTarget = 1`, `continueToFull = false`, `fullWinnersTarget = 1`, `gameId = id` (ou `id` do próprio registro), `gameNumber = 1`, `stage = "primary"`, `endReason = "reset"`, `startedAt = createdAt`. `normalizeArchived` padroniza o histórico.

## 9. Histórico (um registro por jogo)

- Sessão arquivada contém: `id` (= `gameId` do jogo, único inclusive entre jogos da mesma sala), `roomId` (= `session.id`), `code`, `gameNumber`, `mode`, `config` normalizado (`maxNumber`, `winMode`, `pattern`, `columnSize`, `winnersTarget`, `continueToFull`, `fullWinnersTarget`), `startedAt` (= início do jogo), `endedAt`, `endReason` (`new_game` | `reset` | `new_session`), `drawn` (ordem de saída), `stats`, `winners` (com `pattern`, `stage`, `lines` e `cardNumbers`) e `participants` (`name`, `joinedAt`, `status`).
- `GET /api/history` devolve resumos leves (sem `drawn` nem `cardNumbers`), com os mesmos metadados e vencedores públicos (`pattern`, `stage`, `lines`).
- `GET /api/history/:id` devolve a sessão arquivada completa normalizada (busca por `id` = `gameId`).
- A UI de histórico (`/historico`) lista os jogos com número (`Jogo N`), data, premiação/direção (inclusive `+ Cartela cheia` quando havia continuação), sala, contagem de pedras/participantes/vencedores, busca por nome/código/premiação/data (sem acento/caixa) e filtro por premiação (`Só sorteio`, `Terno`, `Quadra`, `Quina`, `Cartela cheia`).

## 10. Privacidade / contrato público

- `publicSession` (usado em `/api/session`, respostas de mutação e SSE) **não** expõe `participantId`, cartelas nem tokens.
- Campos públicos da sessão: `id`, `code`, `title`, `mode`, `status`, `createdAt`, `gameId`, `gameNumber`, `gameStartedAt`, `stage`, `config` (`maxNumber`, `winMode`, `pattern`, `columnSize`, `winnersTarget`, `continueToFull`, `fullWinnersTarget`), `drawn`, `drawnAt`, `stats`, `winners`, `participants`.
- Histórico: `title` e `drawnAt` fazem parte do registro arquivado; o resumo leve inclui `title` (sem `drawnAt`/`drawn`/`cardNumbers`).
- `stats`: `drawnCount`, `totalNumbers`, `remaining`, `participantsCount`, `cardsCount`, `nearBingoCount`, `winnersCount` (total do jogo em todas as etapas), `stageWinnersCount` (etapa atual), `stageTarget` (meta **efetiva** da etapa, limitada ao número de cartelas quando há cartelas), `stageComplete`, `canAdvanceStage`.
- Participantes no estado público: `{ name, joinedAt, status: 'won' | 'near' | 'playing' }` relativo à etapa atual.
- Vencedores públicos: `{ participantName, cardId, at, ballNumber, ballLetter, pattern, stage, lines }` (sem `participantId`/`cardNumbers`).
- A cartela só é devolvida em `POST /api/session/join` e `GET /api/participants/:id` (com o UUID secreto). Ambos incluem `gameId` e `gameNumber` atuais; somente o `join` devolve `participantId`.

## 11. Anúncio de BINGO (UI)

- Quando a quantidade de vencedores aumenta (nova vitória, inclusive na virada de etapa), o **operador** e as **páginas dos participantes** recebem anúncio com:
  - **som** sintetizado via Web Audio API (fanfarra curta, sem arquivos externos; silencioso se o navegador bloquear áudio);
  - **animação** de confetes (`ConfettiBurst`) e entrada animada dos vencedores no painel;
  - **banners**: operador vê o painel "Bingo! Tem vencedor(es)" com premiação/linhas; o participante vencedor vê "BINGO! Parabéns, {nome}!", e os demais veem o anúncio do vencedor atual e, na etapa final, o aviso de quem já garantiu a premiação anterior.
- O anúncio não toca no carregamento inicial da página (só quando há aumento de vencedores em tempo real).

## 11.1 Identidade visual e feed (UI)

- Tema premium **azul-marinho profundo + dourado + vermelho** (inspirado nas imagens de referência do Humberto), **sem enfeites natalinos/feriados**: fundo `#050d1b` com brilhos radiais discretos, cards em vidro azul-escuro com bordas douradas, títulos em degradê dourado, botão principal vermelho em pílula com borda dourada, bolas brancas com contorno colorido em "Últimas pedras".
- **Painel do operador**: layout compacto sem sidebar — cabeçalho em uma linha (título do evento editável inline, chips de modo/jogo/premiação/direção, status "Tempo real" e ações "Novo jogo"/"Recomeçar"), linha superior com 4 cartões de estatística (3 no modo só sorteio) e `Participe pelo celular` à direita (QR + código + link + LAN), grade principal com participantes à esquerda, painel de etapa + mesa no centro e "Pedra atual"/"Controles do sorteio" (botão "Sortear próxima pedra", status, "Últimas pedras") + vencedores + feed **"Últimas ocorrências"** (com scroll interno e "Ver histórico completo") à direita.
- **Feed de ocorrências** (derivado do estado público, sem endpoint extra): pedras sorteadas (com `drawnAt`), vitórias (`QUINA!`/`QUADRA!`/`TERNO!`/`BINGO!` + nome + linha ou "cartela cheia"), entradas de participantes e início do jogo, ordenados do mais recente para o mais antigo (máx. 14), com horário `HH:mm` e botão "Ver histórico completo".
- Demais telas (Home, entrar, cartela, histórico) seguem o mesmo tema escuro premium; a cartela do participante usa células não marcadas com tom da coluna sobre fundo escuro e marcadas com degradê da coluna; título do evento aparece na cartela e no histórico.
- Responsivo: no mobile os blocos empilham na ordem cabeçalho → estatísticas → acesso/QR → etapa → pedra atual/controles → mesa → participantes → vencedores → ocorrências; a mesa usa casas compactas e a bola atual é ampliada em `sm`/`xl`.

## 12. LAN e Windows

- Servidor em `0.0.0.0` (porta padrão 3000, sobrescrevível por `PORT`). Porta ocupada → tenta 3001, 3002… (até 20); `/api/network`, link/QR e log usam a porta real.
- IPs LAN via `os.networkInterfaces()` (IPv4, não interno, sem `169.254.*`), priorizando adaptadores físicos e faixas privadas; virtuais (`vEthernet`, WSL, Hyper-V, Docker, `br-*`, VirtualBox, VMware, Tailscale, VPN etc.) são ocultados da UI quando há ao menos um físico.
- Link de entrada: `${protocolo}//${ip}:${porta}/entrar/${code}`; o QR code codifica exatamente esse link.
- **Windows**: runtime do servidor = somente módulos nativos do Node (zero dependências de runtime); `node:path`; front servido de `dist/` já compilado; sem shell Unix.

## 13. Critérios de aceite

1. Sorteio nunca repete pedra no mesmo jogo e cobre 1..maxNumber; a mesa posiciona cada pedra na sua coluna/faixa.
2. Cartela tem centro coringa (`null`, sempre marcado), 5 números distintos por coluna na faixa correta e nenhuma casa repetida.
3. **Terno** vence com 3 casas marcadas em linha/coluna ativa; **quadra** com 4; **quina** com 5; o coringa conta em todos e a direção é respeitada.
4. **Cartela cheia** ignora a direção, não registra terno/quadra/quina e só declara vencedor com 25 casas marcadas (`lines = []`).
5. `nearBingoCount` e status `near` contam só cartelas não vencedoras da etapa atual a exatamente 1 pedra do padrão efetivo: 2/3/4 casas na linha (terno/quadra/quina) ou 24 casas totais (cartela cheia).
6. Múltiplos vencedores na mesma pedra são registrados; cada cartela vence uma vez por etapa; a sessão continua ativa.
7. **Meta de ganhadores:** a meta efetiva é `min(metaConfigurada, cardsCount)` (quando há cartelas). Ao atingi-la, `stageComplete = true` e o sorteio retorna `STAGE_COMPLETE` (409). Se a meta configurada for maior que o número de cartelas e houver continuação (`continueToFull = true`, `stage = "primary"`), ao vencerem todas as cartelas o sistema **avança automaticamente para a etapa `full`** naquele sorteio, sem pausar em `STAGE_COMPLETE`; sem continuação, a etapa conclui e o sorteio pausa. `advanceStage` manual só funciona com próxima etapa configurada e etapa concluída.
8. **Continuar para cartela cheia:** após `advanceStage`, `stage = "full"`, mesmas cartelas/pedras, cartelas já completas viram vencedoras na hora, cartelas que venceram a etapa inicial podem vencer a cartela cheia; meta = `fullWinnersTarget`; depois de concluída não há nova etapa (`NO_NEXT_STAGE`).
9. **Novo jogo:** arquiva o jogo com resultado (`endReason = "new_game"`; jogo sem pedras sorteadas não é arquivado), mantém `id`/`code`/config/participantes e `participantId`, gera cartelas novas únicas e diferentes das anteriores, `gameNumber + 1`, novo `gameId`, `stage = "primary"`, `drawn = []`, `winners = []`; páginas `/cartela` abertas recebem a cartela nova sem reload/QR e sem perder o vínculo; jogos novos não repetem cartelas do jogo anterior.
10. **Recomeçar:** arquiva o jogo (se tiver resultado), cria nova sala (novo `id`, novo código no modo `cards`, `gameNumber = 1`, `stage = "primary"`), preservando `pattern`, `winMode`, metas e `continueToFull`; participantes antigos recebem 404 e a tela avisa que a rodada foi encerrada.
11. **Persistência:** F5 e restart do servidor mantêm sessão, jogo, etapa, pedras, participantes e cartelas.
12. **Histórico:** lista jogos arquivados com `id`/`roomId`/`gameNumber`/`startedAt`/`endedAt`/`endReason`/config/estatísticas/vencedores e detalhe com pedras, mini-cartelas (25 casas destacadas na cartela cheia) e participantes; busca e filtro por premiação funcionam; registros antigos sem `pattern` são lidos como quina.
13. **Anúncio:** novo vencedor dispara som (quando permitido), confetes e banners no operador e nas páginas dos participantes; não dispara no carregamento inicial.
14. **Privacidade:** `participantId` só sai no `join`; estado público/SSE/histórico resumido nunca contêm `participantId` nem cartelas alheias.
15. **LAN/Windows:** link usa IP acessível pelos celulares, servidor em `0.0.0.0` com fallback de porta, e roda no Windows só com Node + `dist/`.
16. **Título e `drawnAt`:** `title` pode ser criado/editado via API, sincronizado por SSE, preservado em Novo jogo/Recomeçar/histórico; vazio/inválido vira `"Bingo"`; registros antigos sem título são lidos como `"Bingo"`. `drawnAt` fica alinhado a `drawn`, é zerado no Novo jogo e aparece no detalhe do histórico.
17. **Feed e tema:** painel do operador segue o tema azul-marinho/dourado/vermelho sem enfeites natalinos, em layout compacto sem sidebar, com título editável, hero da pedra atual, "Últimas pedras" e feed "Últimas ocorrências" coerente com o estado público (pedras, vencedores, entradas, início de jogo) e link para o histórico completo; Home, entrar, cartela e histórico usam o mesmo tema.
