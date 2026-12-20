// Domínio puro do Bingo LAN: sem I/O, sem dependências externas.
// Regras canônicas em docs/REGRAS.md.
import crypto from 'node:crypto'

export const LETTERS = ['B', 'I', 'N', 'G', 'O']
export const MODES = ['draw', 'cards']
export const WIN_MODES = ['horizontal', 'vertical', 'both']
// Premiações do modo cards: terno (3), quadra (4), quina (5) e cartela cheia (25 casas).
export const PATTERNS = ['terno', 'quadra', 'quina', 'full']
export const PATTERN_THRESHOLD = { terno: 3, quadra: 4, quina: 5, full: 25 }
export const STAGES = ['primary', 'full']
export const END_REASONS = ['reset', 'new_game', 'new_session']
export const FREE_INDEX = 12 // centro da cartela 5x5 (linha 3, coluna N)
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const CODE_LENGTH = 6
const MAX_NAME_LENGTH = 40
const MAX_TITLE_LENGTH = 60
const DEFAULT_TITLE = 'Bingo'
const MAX_TARGET = 99
const DEFAULT_PATTERN = 'quina'

// Título do evento: texto simples, espaços colapsados, 1..60 chars; vazio/inválido vira "Bingo".
export function normalizeTitle(value) {
  const raw = typeof value === 'string' ? value : ''
  const title = raw.trim().replace(/\s+/g, ' ')
  return (title || DEFAULT_TITLE).slice(0, MAX_TITLE_LENGTH)
}

export function updateTitle(session, value) {
  if (!session) throw new GameError('NO_ACTIVE_SESSION', 'Nenhum bingo em andamento.', 404)
  session.title = normalizeTitle(value)
  return session.title
}

export class GameError extends Error {
  constructor(code, message, status = 400) {
    super(message)
    this.name = 'GameError'
    this.code = code
    this.status = status
  }
}

const nowIso = () => new Date().toISOString()
const randomInt = (max) => crypto.randomInt(max)

function shufflePick(pool, count, rand = randomInt) {
  const copy = [...pool]
  const picked = []
  for (let i = 0; i < count; i++) {
    const idx = rand(copy.length)
    if (!Number.isInteger(idx) || idx < 0 || idx >= copy.length) {
      throw new Error('RNG retornou índice inválido')
    }
    picked.push(copy.splice(idx, 1)[0])
  }
  return picked
}

export function columnSize(maxNumber) {
  return maxNumber / 5
}

function targetValue(value, fallback = 1) {
  const number = Number(value)
  return Number.isInteger(number) && number >= 1 && number <= MAX_TARGET ? number : fallback
}

// Configurações antigas (sem pattern/meta) são tratadas como quina com meta 1.
export function patternOf(config) {
  return PATTERNS.includes(config?.pattern) ? config.pattern : DEFAULT_PATTERN
}

export function winModeOf(config) {
  return WIN_MODES.includes(config?.winMode) ? config.winMode : 'both'
}

export function validateConfig({
  mode,
  maxNumber,
  winMode,
  pattern,
  winnersTarget,
  continueToFull,
  fullWinnersTarget,
}) {
  if (!MODES.includes(mode)) {
    throw new GameError('INVALID_MODE', 'Modo inválido. Use "draw" (só sorteio) ou "cards" (com cartelas).')
  }
  const max = Number(maxNumber)
  if (!Number.isInteger(max) || max < 25 || max > 100 || max % 5 !== 0) {
    throw new GameError('INVALID_MAX_NUMBER', 'O número máximo deve ser um múltiplo de 5 entre 25 e 100.')
  }

  if (mode === 'draw') {
    // No modo sorteio premiação/direção/metas não se aplicam; valores canônicos mantêm o payload estável.
    return {
      mode,
      maxNumber: max,
      winMode: 'horizontal',
      pattern: DEFAULT_PATTERN,
      winnersTarget: 1,
      continueToFull: false,
      fullWinnersTarget: 1,
    }
  }

  const resolvedPattern = pattern ?? DEFAULT_PATTERN
  if (!PATTERNS.includes(resolvedPattern)) {
    throw new GameError('INVALID_PATTERN', 'Premiação inválida. Use "terno", "quadra", "quina" ou "full" (cartela cheia).')
  }

  const target = Number(winnersTarget ?? 1)
  if (!Number.isInteger(target) || target < 1 || target > MAX_TARGET) {
    throw new GameError(
      'INVALID_WINNERS_TARGET',
      `A quantidade de ganhadores deve ser um número inteiro entre 1 e ${MAX_TARGET}.`,
    )
  }

  // Cartela cheia: direção não se aplica e não há segunda etapa.
  if (resolvedPattern === 'full') {
    return {
      mode,
      maxNumber: max,
      winMode: 'both',
      pattern: resolvedPattern,
      winnersTarget: target,
      continueToFull: false,
      fullWinnersTarget: target,
    }
  }

  const resolvedWinMode = winMode ?? 'both'
  if (!WIN_MODES.includes(resolvedWinMode)) {
    throw new GameError('INVALID_WIN_MODE', 'Direção inválida. Use "horizontal", "vertical" ou "both".')
  }

  const wantsFull = continueToFull === true
  const fullTarget = Number(fullWinnersTarget ?? 1)
  if (wantsFull && (!Number.isInteger(fullTarget) || fullTarget < 1 || fullTarget > MAX_TARGET)) {
    throw new GameError(
      'INVALID_FULL_WINNERS_TARGET',
      `A quantidade de ganhadores da cartela cheia deve ser um número inteiro entre 1 e ${MAX_TARGET}.`,
    )
  }

  return {
    mode,
    maxNumber: max,
    winMode: resolvedWinMode,
    pattern: resolvedPattern,
    winnersTarget: target,
    continueToFull: wantsFull,
    fullWinnersTarget: wantsFull ? fullTarget : 1,
  }
}

// Coluna (0..4) à qual a pedra pertence, conforme a faixa de cada letra.
export function columnOf(number, maxNumber) {
  return Math.floor((number - 1) / columnSize(maxNumber))
}

export function letterFor(number, maxNumber) {
  return LETTERS[columnOf(number, maxNumber)]
}

export function generateCode(existingCodes = new Set()) {
  for (let attempt = 0; attempt < 2000; attempt++) {
    let code = ''
    for (let i = 0; i < CODE_LENGTH; i++) {
      code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)]
    }
    if (!existingCodes.has(code)) return code
  }
  throw new GameError('CODE_GENERATION_FAILED', 'Não foi possível gerar um código único.', 500)
}

function cardSignature(numbers) {
  return numbers.filter((n) => n !== null).join('-')
}

// Gera cartela 5x5 nova e única: 5 números por coluna (4 + coringa na N), centro null.
export function generateCard(maxNumber, usedSignatures = new Set(), rand = randomInt) {
  const size = columnSize(maxNumber)
  for (let attempt = 0; attempt < 500; attempt++) {
    const numbers = new Array(25).fill(null)
    for (let col = 0; col < 5; col++) {
      const pool = Array.from({ length: size }, (_, i) => col * size + i + 1)
      const picked = shufflePick(pool, 5, rand)
      for (let row = 0; row < 5; row++) {
        numbers[row * 5 + col] = picked[row]
      }
    }
    numbers[FREE_INDEX] = null
    const signature = cardSignature(numbers)
    if (!usedSignatures.has(signature)) {
      usedSignatures.add(signature)
      return numbers
    }
  }
  throw new GameError('CARD_GENERATION_FAILED', 'Não foi possível gerar uma cartela única.', 500)
}

export function createSession(input, { existingCodes = new Set() } = {}) {
  const config = validateConfig(input ?? {})
  const createdAt = nowIso()
  return {
    id: crypto.randomUUID(),
    code: config.mode === 'cards' ? generateCode(existingCodes) : null,
    title: normalizeTitle(input?.title),
    mode: config.mode,
    status: 'active',
    createdAt, // criação da sala
    gameId: crypto.randomUUID(), // identifica o jogo atual dentro da sala
    gameNumber: 1,
    gameStartedAt: createdAt,
    stage: 'primary', // etapa atual: 'primary' (premiação inicial) | 'full' (cartela cheia)
    config: {
      maxNumber: config.maxNumber,
      winMode: config.winMode,
      pattern: config.pattern,
      winnersTarget: config.winnersTarget,
      continueToFull: config.continueToFull,
      fullWinnersTarget: config.fullWinnersTarget,
    },
    drawn: [],
    participants: [],
    winners: [],
  }
}

// Campos de jogo com fallback para sessões antigas sem gameId/gameNumber/gameStartedAt/stage.
export function gameIdOf(session) {
  return session?.gameId ?? session?.id ?? null
}

export function gameNumberOf(session) {
  const number = session?.gameNumber
  return Number.isInteger(number) && number >= 1 ? number : 1
}

export function gameStartedAtOf(session) {
  return session?.gameStartedAt ?? session?.createdAt ?? null
}

export function stageOf(session) {
  return session?.stage === 'full' ? 'full' : 'primary'
}

export function winnerStage(winner) {
  return winner?.stage === 'full' ? 'full' : 'primary'
}

// Padrão efetivamente em disputa na etapa: cartela cheia direta ou etapa final de continuação.
export function effectivePattern(config, stage = 'primary') {
  const pattern = patternOf(config)
  return pattern === 'full' || stage === 'full' ? 'full' : pattern
}

export function stageTarget(config, stage = 'primary') {
  const base = patternOf(config)
  if (base === 'full') return targetValue(config?.winnersTarget, 1)
  if (stage === 'full') return targetValue(config?.fullWinnersTarget, 1)
  return targetValue(config?.winnersTarget, 1)
}

export function hasTwoStages(config) {
  return patternOf(config) !== 'full' && config?.continueToFull === true
}

// Config pública normalizada (inclui metas e fallbacks para sessões antigas).
export function publicConfig(config) {
  const pattern = patternOf(config)
  const winMode = pattern === 'full' ? 'both' : winModeOf(config)
  const continueToFull = pattern !== 'full' && config?.continueToFull === true
  const winnersTarget = pattern === 'full' ? targetValue(config?.winnersTarget, 1) : targetValue(config?.winnersTarget, 1)
  const fullWinnersTarget = continueToFull
    ? targetValue(config?.fullWinnersTarget, 1)
    : pattern === 'full'
      ? winnersTarget
      : 1
  const maxNumber = config?.maxNumber
  return {
    maxNumber,
    winMode,
    pattern,
    columnSize: maxNumber ? columnSize(maxNumber) : 0,
    winnersTarget,
    continueToFull,
    fullWinnersTarget,
  }
}

// Só vale histórico quando houve resultado (pelo menos uma pedra sorteada).
export function hasGameResult(session) {
  return Boolean(session && ((session.drawn?.length ?? 0) > 0 || (session.winners?.length ?? 0) > 0))
}

// Novo jogo na mesma sala: mantém id/código/config e, no modo cards, os participantes
// (mesmo participantId) com cartelas novas, únicas e diferentes das do jogo anterior.
export function startNewGame(session, { rand = randomInt } = {}) {
  if (!session) throw new GameError('NO_ACTIVE_SESSION', 'Nenhum bingo em andamento.', 404)
  if (session.mode === 'cards') {
    const used = new Set(session.participants.map((p) => cardSignature(p.card.numbers)))
    for (const participant of session.participants) {
      participant.card = {
        id: crypto.randomUUID(),
        numbers: generateCard(session.config.maxNumber, used, rand),
      }
    }
  }
  session.gameId = crypto.randomUUID()
  session.gameNumber = gameNumberOf(session) + 1
  session.gameStartedAt = nowIso()
  session.stage = 'primary'
  session.drawn = []
  session.drawnAt = []
  session.winners = []
  return session
}

export function findParticipant(session, participantId) {
  if (!session || session.mode !== 'cards' || typeof participantId !== 'string' || !participantId) return null
  return session.participants.find((p) => p.id === participantId) ?? null
}

const normalizeName = (name) =>
  name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

export function joinSession(session, rawName, { participantId } = {}) {
  if (!session) throw new GameError('NO_ACTIVE_SESSION', 'Nenhum bingo em andamento.', 404)
  if (session.mode !== 'cards') {
    throw new GameError('NOT_CARDS_SESSION', 'Este bingo é apenas de sorteio e não distribui cartelas.', 400)
  }

  // Dispositivo que já tem cartela nesta sessão recebe a mesma de volta.
  const existing = findParticipant(session, participantId)
  if (existing) return existing

  const name = String(rawName ?? '').trim().replace(/\s+/g, ' ')
  if (name.length < 1 || name.length > MAX_NAME_LENGTH) {
    throw new GameError('INVALID_NAME', `Informe seu nome (1 a ${MAX_NAME_LENGTH} caracteres).`)
  }
  const normalized = normalizeName(name)
  if (session.participants.some((p) => normalizeName(p.name) === normalized)) {
    throw new GameError('NAME_TAKEN', 'Já existe um participante com esse nome neste bingo. Escolha outro nome.', 409)
  }

  const used = new Set(session.participants.map((p) => cardSignature(p.card.numbers)))
  const card = { id: crypto.randomUUID(), numbers: generateCard(session.config.maxNumber, used) }
  const participant = { id: crypto.randomUUID(), name, joinedAt: nowIso(), card }
  session.participants.push(participant)
  return participant
}

const isMarked = (numbers, index, drawnSet) =>
  index === FREE_INDEX || (numbers[index] !== null && drawnSet.has(numbers[index]))

// Linhas ativas conforme winMode com quantas casas cada uma tem marcadas.
export function getCardLines(numbers, drawnSet, winMode) {
  const lines = []
  if (winMode === 'horizontal' || winMode === 'both') {
    for (let row = 0; row < 5; row++) {
      let marked = 0
      for (let col = 0; col < 5; col++) {
        if (isMarked(numbers, row * 5 + col, drawnSet)) marked++
      }
      lines.push({ type: 'horizontal', index: row, marked, complete: marked === 5 })
    }
  }
  if (winMode === 'vertical' || winMode === 'both') {
    for (let col = 0; col < 5; col++) {
      let marked = 0
      for (let row = 0; row < 5; row++) {
        if (isMarked(numbers, row * 5 + col, drawnSet)) marked++
      }
      lines.push({ type: 'vertical', index: col, marked, complete: marked === 5 })
    }
  }
  return lines
}

// Avalia a cartela para a premiação configurada.
// Linhas: terno = 3, quadra = 4, quina = 5 casas marcadas em linha/coluna ativa.
// Cartela cheia: 25 casas marcadas (24 números + coringa), ignorando direção e linhas.
// "near" = falta exatamente 1 casa/pedra para completar a premiação.
export function evaluateCard(numbers, drawnSet, config) {
  const pattern = patternOf(config)
  const marked = numbers.map((_, index) => isMarked(numbers, index, drawnSet))
  const totalMarked = marked.filter(Boolean).length

  if (pattern === 'full') {
    const complete = totalMarked === 25
    return {
      pattern,
      complete,
      near: !complete && totalMarked === 24,
      winningLines: [],
      totalMarked,
      bestLine: null,
    }
  }

  const threshold = PATTERN_THRESHOLD[pattern]
  const lines = getCardLines(numbers, drawnSet, winModeOf(config))
  const winningLines = lines
    .filter((line) => line.marked >= threshold)
    .map(({ type, index }) => ({ type, index }))
  const bestLine = lines.reduce((max, line) => Math.max(max, line.marked), 0)
  const complete = winningLines.length > 0
  return {
    pattern,
    complete,
    near: !complete && bestLine === threshold - 1,
    winningLines,
    totalMarked,
    bestLine,
  }
}

// Vencedores da etapa atual (cartelas podem vencer a premiação inicial e depois a cartela cheia).
export function stageWinners(session) {
  const stage = stageOf(session)
  return (session?.winners ?? []).filter((winner) => winnerStage(winner) === stage)
}

// Config de avaliação da etapa atual: padrão efetivo + direção.
export function stageEvalConfig(session) {
  return { ...session.config, pattern: effectivePattern(session.config, stageOf(session)) }
}

// Etapa concluída quando a meta efetiva (limitada ao número de cartelas) é atingida.
export function isStageComplete(session) {
  if (!session || session.mode !== 'cards') return false
  return stageWinners(session).length >= effectiveStageTarget(session)
}

// Meta efetiva da etapa: nunca maior que o número de cartelas (meta inalcançável é limitada às cartelas existentes).
export function effectiveStageTarget(session) {
  const configured = stageTarget(session?.config, stageOf(session))
  const cardsCount = session?.participants?.length ?? 0
  return cardsCount > 0 ? Math.min(configured, cardsCount) : configured
}

export function isTargetUnreachable(session) {
  if (!session || session.mode !== 'cards') return false
  const cardsCount = session.participants.length
  return cardsCount > 0 && stageTarget(session.config, stageOf(session)) > cardsCount
}

export function hasNextStage(session) {
  return Boolean(session && session.mode === 'cards' && hasTwoStages(session.config) && stageOf(session) === 'primary')
}

export function canAdvanceStage(session) {
  return hasNextStage(session) && isStageComplete(session)
}

function participantStatus(participant, drawnSet, wonCardIds, evalConfig) {
  if (wonCardIds.has(participant.card.id)) return 'won'
  return evaluateCard(participant.card.numbers, drawnSet, evalConfig).near ? 'near' : 'playing'
}

// Cartelas ainda não vencedoras da etapa atual a exatamente 1 pedra de fechar a premiação.
export function nearBingoCount(session) {
  if (!session || session.mode !== 'cards' || !session.participants.length) return 0
  const drawnSet = new Set(session.drawn)
  const wonCardIds = new Set(stageWinners(session).map((w) => w.cardId))
  const evalConfig = stageEvalConfig(session)
  let count = 0
  for (const participant of session.participants) {
    if (wonCardIds.has(participant.card.id)) continue
    if (evaluateCard(participant.card.numbers, drawnSet, evalConfig).near) count++
  }
  return count
}

// Sorteia uma pedra nova e registra vencedores da etapa atual (modo cards). Muta a sessão.
export function drawBall(session, { rand = randomInt } = {}) {
  if (!session) throw new GameError('NO_ACTIVE_SESSION', 'Nenhum bingo em andamento.', 404)

  if (session.mode === 'cards' && isStageComplete(session)) {
    const message = canAdvanceStage(session)
      ? 'A meta desta etapa foi atingida. Continue para a cartela cheia para seguir.'
      : 'A meta de ganhadores foi atingida. Inicie um novo jogo para continuar.'
    throw new GameError('STAGE_COMPLETE', message, 409)
  }

  const { maxNumber } = session.config
  if (session.drawn.length >= maxNumber) {
    throw new GameError('ALL_DRAWN', 'Todas as pedras já foram sorteadas. Recomece para jogar de novo.', 409)
  }

  const drawnSet = new Set(session.drawn)
  const remaining = []
  for (let n = 1; n <= maxNumber; n++) if (!drawnSet.has(n)) remaining.push(n)

  const number = remaining[rand(remaining.length)]
  const drawnAt = nowIso()
  if (!Array.isArray(session.drawnAt)) session.drawnAt = []
  session.drawn.push(number)
  session.drawnAt.push(drawnAt)
  const ball = { number, letter: letterFor(number, maxNumber) }

  const newWinners = []
  if (session.mode === 'cards' && session.participants.length) {
    const currentDrawn = new Set(session.drawn)
    const stage = stageOf(session)
    const evalConfig = stageEvalConfig(session)
    const wonCardIds = new Set(stageWinners(session).map((w) => w.cardId))
    for (const participant of session.participants) {
      if (wonCardIds.has(participant.card.id)) continue
      const evaluation = evaluateCard(participant.card.numbers, currentDrawn, evalConfig)
      if (!evaluation.complete) continue
      const winner = {
        participantId: participant.id,
        participantName: participant.name,
        cardId: participant.card.id,
        cardNumbers: [...participant.card.numbers],
        at: drawnAt,
        ballNumber: number,
        ballLetter: ball.letter,
        pattern: evaluation.pattern,
        stage,
        lines: evaluation.winningLines,
      }
      session.winners.push(winner)
      newWinners.push(winner)
      wonCardIds.add(participant.card.id)
    }
  }

  // Meta maior que o número de cartelas: quando todas já venceram a etapa inicial,
  // o jogo avança sozinho para a cartela cheia em vez de ficar preso à meta configurada.
  if (session.mode === 'cards' && canAdvanceStage(session) && isTargetUnreachable(session)) {
    const advanced = advanceStage(session)
    if (advanced.newWinners.length) newWinners.push(...advanced.newWinners)
  }

  return { ball, newWinners }
}

// Avança para a etapa final de cartela cheia (quando configurado), mantendo cartelas e pedras.
export function advanceStage(session) {
  if (!session) throw new GameError('NO_ACTIVE_SESSION', 'Nenhum bingo em andamento.', 404)
  if (session.mode !== 'cards') {
    throw new GameError('NOT_CARDS_SESSION', 'Este bingo não tem etapas de premiação.', 400)
  }
  if (!hasNextStage(session)) {
    throw new GameError('NO_NEXT_STAGE', 'Este jogo não tem uma próxima etapa configurada.', 409)
  }
  if (!isStageComplete(session)) {
    throw new GameError('STAGE_NOT_COMPLETE', 'A meta de ganhadores desta etapa ainda não foi atingida.', 409)
  }

  session.stage = 'full'
  const newWinners = []

  // Cartelas que já estejam com as 25 casas marcadas entram como vencedoras da cartela cheia.
  if (session.participants.length) {
    const currentDrawn = new Set(session.drawn)
    const evalConfig = { ...session.config, pattern: 'full' }
    const wonCardIds = new Set()
    const lastNumber = session.drawn.length ? session.drawn[session.drawn.length - 1] : null
    const ballLetter = lastNumber !== null ? letterFor(lastNumber, session.config.maxNumber) : null
    for (const participant of session.participants) {
      if (wonCardIds.has(participant.card.id)) continue
      const evaluation = evaluateCard(participant.card.numbers, currentDrawn, evalConfig)
      if (!evaluation.complete) continue
      const winner = {
        participantId: participant.id,
        participantName: participant.name,
        cardId: participant.card.id,
        cardNumbers: [...participant.card.numbers],
        at: nowIso(),
        ballNumber: lastNumber,
        ballLetter,
        pattern: 'full',
        stage: 'full',
        lines: [],
      }
      session.winners.push(winner)
      newWinners.push(winner)
      wonCardIds.add(participant.card.id)
    }
  }

  return { newWinners }
}

// Vencedor sem dados privados (para estado público e SSE).
export function publicWinner(winner, fallbackPattern = DEFAULT_PATTERN) {
  const fallback = PATTERNS.includes(fallbackPattern) ? fallbackPattern : DEFAULT_PATTERN
  return {
    participantName: winner.participantName,
    cardId: winner.cardId,
    at: winner.at,
    ballNumber: winner.ballNumber,
    ballLetter: winner.ballLetter,
    pattern: PATTERNS.includes(winner.pattern) ? winner.pattern : fallback,
    stage: winnerStage(winner),
    lines: (winner.lines ?? []).map((line) => ({ type: line.type, index: line.index })),
  }
}

// Estado público: sem participantId, sem cartelas, sem segredos.
export function publicSession(session) {
  if (!session) return null
  const { maxNumber } = session.config
  const stage = stageOf(session)
  const pattern = effectivePattern(session.config, stage)
  const winMode = pattern === 'full' ? 'both' : winModeOf(session.config)
  const drawn = [...session.drawn]
  const drawnSet = new Set(drawn)
  const isCards = session.mode === 'cards'
  const currentStageWinners = isCards ? stageWinners(session) : []
  const wonCardIds = new Set(currentStageWinners.map((w) => w.cardId))
  const evalConfig = { ...session.config, pattern, winMode }
  const config = publicConfig(session.config)

  return {
    id: session.id,
    code: session.code,
    title: normalizeTitle(session.title),
    mode: session.mode,
    status: 'active',
    createdAt: session.createdAt,
    gameId: gameIdOf(session),
    gameNumber: gameNumberOf(session),
    gameStartedAt: gameStartedAtOf(session),
    stage,
    config,
    drawn,
    drawnAt: Array.isArray(session.drawnAt) ? [...session.drawnAt] : [],
    stats: {
      drawnCount: drawn.length,
      totalNumbers: maxNumber,
      remaining: maxNumber - drawn.length,
      participantsCount: isCards ? session.participants.length : 0,
      cardsCount: isCards ? session.participants.reduce((total, p) => total + (p.card ? 1 : 0), 0) : 0,
      nearBingoCount: isCards ? nearBingoCount(session) : 0,
      winnersCount: session.winners.length, // total do jogo (todas as etapas)
      stageWinnersCount: currentStageWinners.length,
      stageTarget: isCards ? effectiveStageTarget(session) : 0, // meta efetiva (limitada ao número de cartelas)
      stageComplete: isCards ? isStageComplete(session) : false,
      canAdvanceStage: isCards ? canAdvanceStage(session) : false,
    },
    winners: session.winners.map((winner) => publicWinner(winner, patternOf(session.config))),
    participants: isCards
      ? session.participants.map((p) => ({
          name: p.name,
          joinedAt: p.joinedAt,
          status: participantStatus(p, drawnSet, wonCardIds, evalConfig),
        }))
      : [],
  }
}

// Payload entregue somente ao próprio participante (join e /api/participants/:id).
export function participantPayload(session, participant) {
  return {
    participant: { name: participant.name },
    cardId: participant.card.id,
    numbers: [...participant.card.numbers],
    code: session.code,
    gameId: gameIdOf(session),
    gameNumber: gameNumberOf(session),
    session: publicSession(session),
  }
}

// Instantâneo arquivado no histórico: um registro por jogo, sem tokens nem cartelas de não vencedores.
export function archiveSession(session, endedAt = nowIso(), endReason = 'reset') {
  const publicState = publicSession(session)
  const drawnSet = new Set(session.drawn)
  const wonCardIds = new Set(stageWinners(session).map((w) => w.cardId))
  const evalConfig = stageEvalConfig(session)
  return {
    id: gameIdOf(session), // id do jogo arquivado (único inclusive entre jogos da mesma sala)
    roomId: session.id,
    code: session.code,
    title: normalizeTitle(session.title),
    gameNumber: gameNumberOf(session),
    mode: session.mode,
    config: publicState.config,
    startedAt: gameStartedAtOf(session),
    endedAt,
    endReason: END_REASONS.includes(endReason) ? endReason : 'reset',
    drawn: [...session.drawn],
    drawnAt: Array.isArray(session.drawnAt) ? [...session.drawnAt] : [],
    stats: publicState.stats,
    winners: session.winners.map((winner) => ({
      ...publicWinner(winner, publicState.config.pattern),
      cardNumbers: [...winner.cardNumbers],
    })),
    participants:
      session.mode === 'cards'
        ? session.participants.map((p) => ({
            name: p.name,
            joinedAt: p.joinedAt,
            status: participantStatus(p, drawnSet, wonCardIds, evalConfig),
          }))
        : [],
  }
}

// Normaliza sessão arquivada (inclusive registros antigos sem pattern/gameNumber/metas) para leitura no histórico.
export function normalizeArchived(archived) {
  if (!archived || typeof archived !== 'object') return archived
  const basePattern = patternOf(archived.config)
  const config = { ...publicConfig(archived.config), pattern: basePattern }
  const id = archived.id ?? archived.gameId ?? archived.roomId ?? null
  return {
    ...archived,
    id,
    roomId: archived.roomId ?? id,
    code: archived.code ?? null,
    title: normalizeTitle(archived.title),
    gameNumber: Number.isInteger(archived.gameNumber) && archived.gameNumber >= 1 ? archived.gameNumber : 1,
    mode: archived.mode,
    config,
    startedAt: archived.startedAt ?? archived.createdAt ?? archived.endedAt ?? null,
    endedAt: archived.endedAt ?? null,
    endReason: END_REASONS.includes(archived.endReason) ? archived.endReason : 'reset',
    drawn: Array.isArray(archived.drawn) ? [...archived.drawn] : [],
    drawnAt: Array.isArray(archived.drawnAt) ? [...archived.drawnAt] : [],
    stats: archived.stats ?? {},
    winners: (archived.winners ?? []).map((winner) => ({
      ...publicWinner(winner, basePattern),
      cardNumbers: Array.isArray(winner.cardNumbers) ? [...winner.cardNumbers] : [],
    })),
    participants: Array.isArray(archived.participants) ? archived.participants : [],
  }
}

export function historySummary(archived) {
  const normalized = normalizeArchived(archived)
  return {
    id: normalized.id,
    roomId: normalized.roomId,
    code: normalized.code,
    title: normalized.title,
    gameNumber: normalized.gameNumber,
    mode: normalized.mode,
    config: normalized.config,
    startedAt: normalized.startedAt,
    endedAt: normalized.endedAt,
    endReason: normalized.endReason,
    stats: normalized.stats,
    winners: normalized.winners.map((winner) => publicWinner(winner, normalized.config.pattern)),
    participants: normalized.participants.map((p) => p.name),
  }
}
