// Teste de integração: sobe o servidor real em porta livre e exercita a API HTTP + SSE.
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import net from 'node:net'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const SERVER = path.resolve(__dirname, '..', 'index.js')

let child
let base
let dataDir

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.once('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address()
      srv.close(() => resolve(port))
    })
  })
}

async function api(method, route, body) {
  const res = await fetch(`${base}${route}`, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const json = await res.json().catch(() => null)
  return { status: res.status, json }
}

before(async () => {
  const port = await freePort()
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bingo-api-'))
  base = `http://127.0.0.1:${port}`
  child = spawn(process.execPath, [SERVER], {
    env: { ...process.env, PORT: String(port), BINGO_DATA_DIR: dataDir, HOST: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  child.stderr.on('data', (chunk) => {
    output += chunk.toString()
  })
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Servidor não subiu: ${output}`)), 8000)
    child.stdout.on('data', (chunk) => {
      output += chunk.toString()
      if (output.includes('no ar')) {
        clearTimeout(timer)
        resolve()
      }
    })
    child.once('exit', (code) => {
      clearTimeout(timer)
      reject(new Error(`Servidor saiu cedo (${code}): ${output}`))
    })
  })
})

after(() => {
  if (child && !child.killed) child.kill()
  if (dataDir) fs.rmSync(dataDir, { recursive: true, force: true })
})

test('health, network e sessão inicial vazia', async () => {
  assert.deepEqual((await api('GET', '/api/health')).json, { ok: true, app: 'bingo-lan' })
  const network = await api('GET', '/api/network')
  assert.equal(network.status, 200)
  assert.equal(typeof network.json.port, 'number')
  assert.ok(Array.isArray(network.json.addresses))
  const session = await api('GET', '/api/session')
  assert.equal(session.status, 200)
  assert.equal(session.json.session, null)
  // Sem sessão ativa, novo jogo também retorna 404.
  assert.equal((await api('POST', '/api/session/new-game', {})).status, 404)
})

test('fluxo completo: criar cards, entrar, sortear, SSE, reset e histórico', async () => {
  const created = await api('POST', '/api/sessions', { mode: 'cards', maxNumber: 75, winMode: 'both' })
  assert.equal(created.status, 201)
  const session = created.json.session
  assert.equal(session.mode, 'cards')
  assert.match(session.code, /^[A-HJ-NP-Z2-9]{6}$/)
  assert.equal(session.config.columnSize, 15)
  assert.equal(session.config.pattern, 'quina')
  assert.equal(session.config.winMode, 'both')

  // SSE recebe snapshot e evento draw.
  const controller = new AbortController()
  const sseRes = await fetch(`${base}/api/events`, { signal: controller.signal })
  assert.equal(sseRes.headers.get('content-type').split(';')[0], 'text/event-stream')
  const reader = sseRes.body.getReader()
  const decoder = new TextDecoder()
  let sseBuffer = ''
  const readUntil = async (predicate) => {
    for (;;) {
      if (predicate(sseBuffer)) return sseBuffer
      const { value, done } = await reader.read()
      if (done) throw new Error('SSE encerrado')
      sseBuffer += decoder.decode(value, { stream: true })
    }
  }
  await readUntil((b) => b.includes('event: state'))
  assert.ok(sseBuffer.includes(session.id))

  // Entrar com nome e receber cartela.
  const joined = await api('POST', '/api/session/join', { code: session.code.toLowerCase(), name: 'Ana' })
  assert.equal(joined.status, 200)
  assert.equal(joined.json.participant.name, 'Ana')
  assert.equal(joined.json.numbers.length, 25)
  assert.equal(joined.json.numbers[12], null)
  assert.equal(joined.json.code, session.code)
  assert.equal(typeof joined.json.participantId, 'string')
  assert.ok(joined.json.participantId.length > 20)
  // O estado público não traz ids secretos nem cartelas.
  const publicText = JSON.stringify(joined.json.session)
  assert.ok(!publicText.includes('participantId'))
  assert.ok(!publicText.includes(joined.json.participantId))
  assert.ok(!publicText.includes('"numbers"'))

  // Buscar a própria cartela pelo participantId; id inválido → 404.
  const mine = await api('GET', `/api/participants/${joined.json.participantId}`)
  assert.equal(mine.status, 200)
  assert.equal(mine.json.cardId, joined.json.cardId)
  assert.deepEqual(mine.json.numbers, joined.json.numbers)
  assert.equal(mine.json.participant.name, 'Ana')
  assert.equal((await api('GET', '/api/participants/nao-existe')).status, 404)

  // Reenviar o participantId devolve a mesma cartela; nome repetido → 409; código errado → 404.
  const again = await api('POST', '/api/session/join', { code: session.code, name: 'Outro', participantId: joined.json.participantId })
  assert.equal(again.status, 200)
  assert.equal(again.json.cardId, joined.json.cardId)
  assert.equal(again.json.participantId, joined.json.participantId)
  assert.equal((await api('POST', '/api/session/join', { code: session.code, name: 'ana' })).status, 409)
  assert.equal((await api('POST', '/api/session/join', { code: 'ZZZZZZ', name: 'Bia' })).status, 404)

  // Bia entra normalmente com participantId inválido (descartado, gera cartela nova).
  const bia = await api('POST', '/api/session/join', { code: session.code, name: 'Bia', participantId: 'nao-existe' })
  assert.equal(bia.status, 200)
  assert.equal(bia.json.participant.name, 'Bia')
  assert.notEqual(bia.json.cardId, joined.json.cardId)

  // Sortear uma pedra → broadcast draw.
  const draw = await api('POST', '/api/session/draw', {})
  assert.equal(draw.status, 200)
  assert.equal(draw.json.session.drawn.length, 1)
  assert.equal(draw.json.ball.number, draw.json.session.drawn[0])
  await readUntil((b) => b.includes('event: draw'))
  assert.ok(sseBuffer.includes('event: draw'))
  assert.ok(sseBuffer.includes('"ball"'))
  controller.abort()

  // F5: estado persiste.
  const reload = await api('GET', '/api/session')
  assert.equal(reload.json.session.id, session.id)
  assert.deepEqual(reload.json.session.drawn, draw.json.session.drawn)
  assert.equal(reload.json.session.stats.participantsCount, 2)
  assert.equal(reload.json.session.stats.cardsCount, 2)

  // Recomeçar: arquiva, novo código, zera pedras/participantes.
  const reset = await api('POST', '/api/session/reset', {})
  assert.equal(reset.status, 200)
  assert.equal(reset.json.session.drawn.length, 0)
  assert.equal(reset.json.session.stats.participantsCount, 0)
  assert.notEqual(reset.json.session.code, session.code)
  assert.equal(reset.json.session.config.maxNumber, 75)
  assert.equal(reset.json.session.config.winMode, 'both')
  // Participante da rodada anterior não é mais encontrado.
  assert.equal((await api('GET', `/api/participants/${joined.json.participantId}`)).status, 404)

  // Histórico: lista resumida + detalhe completo.
  const history = await api('GET', '/api/history')
  assert.equal(history.status, 200)
  assert.equal(history.json.sessions.length, 1)
  const summary = history.json.sessions[0]
  assert.equal(summary.id, session.gameId) // id do jogo arquivado
  assert.equal(summary.roomId, session.id)
  assert.equal(summary.gameNumber, 1)
  assert.equal(summary.endReason, 'reset')
  assert.ok(typeof summary.startedAt === 'string')
  assert.ok(typeof summary.endedAt === 'string')
  assert.equal(summary.stats.participantsCount, 2)
  assert.ok(!JSON.stringify(summary).includes('cardNumbers'))
  const detail = await api('GET', `/api/history/${session.gameId}`)
  assert.equal(detail.status, 200)
  assert.deepEqual(detail.json.session.drawn, draw.json.session.drawn)
  assert.deepEqual(detail.json.session.participants.map((p) => p.name), ['Ana', 'Bia'])
  assert.equal(detail.json.session.id, session.gameId)
  assert.equal(detail.json.session.roomId, session.id)
  assert.equal(detail.json.session.gameNumber, 1)
  assert.equal((await api('GET', '/api/history/nao-existe')).status, 404)
  assert.equal((await api('POST', '/api/session/new-game', {})).status, 200)

  // Estado público da nova sessão não contém os códigos antigos.
  assert.ok(!JSON.stringify(reset.json.session).includes(session.code))
})

test('modo draw: cria sem código, sorteia e reset mantém modo', async () => {
  const created = await api('POST', '/api/sessions', { mode: 'draw', maxNumber: 90 })
  assert.equal(created.status, 201)
  assert.equal(created.json.session.mode, 'draw')
  assert.equal(created.json.session.code, null)
  assert.equal(created.json.session.config.columnSize, 18)
  const draw = await api('POST', '/api/session/draw', {})
  assert.equal(draw.status, 200)
  assert.ok(draw.json.ball.number >= 1 && draw.json.ball.number <= 90)
  // Não existe join em sessão de sorteio.
  const join = await api('POST', '/api/session/join', { code: 'ABC234', name: 'Ana' })
  assert.equal(join.status, 404)
  const reset = await api('POST', '/api/session/reset', {})
  assert.equal(reset.json.session.mode, 'draw')
  assert.equal(reset.json.session.config.maxNumber, 90)
  assert.equal(reset.json.session.drawn.length, 0)

  // Validação de configuração.
  assert.equal((await api('POST', '/api/sessions', { mode: 'cards', maxNumber: 74 })).status, 400)
  assert.equal((await api('POST', '/api/sessions', { mode: 'cards', maxNumber: 75, winMode: 'x' })).status, 400)
  assert.equal((await api('GET', '/api/rota-inexistente')).status, 404)
})

test('premiações: API aceita terno/quadra/quina/full, normaliza cartela cheia e mantém no reset/histórico', async () => {
  const full = await api('POST', '/api/sessions', {
    mode: 'cards',
    maxNumber: 75,
    winMode: 'vertical',
    pattern: 'full',
  })
  assert.equal(full.status, 201)
  assert.equal(full.json.session.config.pattern, 'full')
  assert.equal(full.json.session.config.winMode, 'both') // direção ignorada na cartela cheia
  assert.equal(full.json.session.config.columnSize, 15)

  // Sorteia uma pedra para o jogo ter resultado antes de recomeçar.
  assert.equal((await api('POST', '/api/session/draw', {})).status, 200)
  const reset = await api('POST', '/api/session/reset', {})
  assert.equal(reset.status, 200)
  assert.equal(reset.json.session.config.pattern, 'full')
  assert.equal(reset.json.session.config.winMode, 'both')
  assert.equal(reset.json.session.gameNumber, 1)
  assert.notEqual(reset.json.session.id, full.json.session.id)

  const history = await api('GET', '/api/history')
  const archivedSummary = history.json.sessions.find((item) => item.id === full.json.session.gameId)
  assert.ok(archivedSummary)
  assert.equal(archivedSummary.config.pattern, 'full')
  assert.equal(archivedSummary.endReason, 'reset')
  const archivedDetail = await api('GET', `/api/history/${full.json.session.gameId}`)
  assert.equal(archivedDetail.json.session.config.pattern, 'full')
  assert.equal(archivedDetail.json.session.config.winMode, 'both')

  const quadra = await api('POST', '/api/sessions', {
    mode: 'cards',
    maxNumber: 90,
    winMode: 'horizontal',
    pattern: 'quadra',
  })
  assert.equal(quadra.status, 201)
  assert.equal(quadra.json.session.config.pattern, 'quadra')
  assert.equal(quadra.json.session.config.winMode, 'horizontal')
  assert.equal(quadra.json.session.config.columnSize, 18)

  const terno = await api('POST', '/api/sessions', {
    mode: 'cards',
    maxNumber: 75,
    winMode: 'vertical',
    pattern: 'terno',
  })
  assert.equal(terno.status, 201)
  assert.equal(terno.json.session.config.pattern, 'terno')
  assert.equal(terno.json.session.config.winMode, 'vertical')

  assert.equal((await api('POST', '/api/sessions', { mode: 'cards', maxNumber: 75, pattern: 'diagonal' })).status, 400)
  assert.equal((await api('POST', '/api/sessions', { mode: 'cards', maxNumber: 75, winMode: 'diagonal', pattern: 'quadra' })).status, 400)
  assert.equal((await api('POST', '/api/sessions', { mode: 'cards', maxNumber: 75, pattern: 'quina' })).status, 201)
})

test('novo jogo mantém participantes/código, distribui cartelas novas e arquiva o jogo anterior no histórico', async () => {
  const created = await api('POST', '/api/sessions', {
    mode: 'cards',
    maxNumber: 75,
    winMode: 'horizontal',
    pattern: 'quina',
  })
  assert.equal(created.status, 201)
  const s1 = created.json.session
  assert.equal(s1.gameNumber, 1)
  assert.equal(typeof s1.gameId, 'string')

  const ana = await api('POST', '/api/session/join', { code: s1.code, name: 'Ana' })
  const bia = await api('POST', '/api/session/join', { code: s1.code, name: 'Bia' })
  assert.equal(ana.status, 200)
  assert.equal(bia.status, 200)

  // Novo jogo sem nenhuma pedra sorteada: não arquiva nada, mas renova cartelas e avança o número do jogo.
  const emptyNew = await api('POST', '/api/session/new-game', {})
  assert.equal(emptyNew.status, 200)
  const s2 = emptyNew.json.session
  assert.equal(s2.id, s1.id)
  assert.equal(s2.code, s1.code)
  assert.equal(s2.gameNumber, 2)
  assert.notEqual(s2.gameId, s1.gameId)
  assert.equal(s2.stats.participantsCount, 2)
  assert.deepEqual(s2.participants.map((p) => p.name), ['Ana', 'Bia'])
  const historyAfterEmpty = await api('GET', '/api/history')
  assert.ok(!historyAfterEmpty.json.sessions.some((item) => item.id === s1.gameId))

  // Mesmo participantId continua válido e recebe cartela nova automaticamente.
  const ana2 = await api('GET', `/api/participants/${ana.json.participantId}`)
  assert.equal(ana2.status, 200)
  assert.equal(ana2.json.participant.name, 'Ana')
  assert.equal(ana2.json.gameId, s2.gameId)
  assert.equal(ana2.json.gameNumber, 2)
  assert.notEqual(ana2.json.cardId, ana.json.cardId)
  assert.notEqual(ana2.json.numbers.join('-'), ana.json.numbers.join('-'))
  assert.equal(ana2.json.session.gameNumber, 2)

  // Sorteia uma pedra e inicia outro jogo: o jogo 2 vai para o histórico.
  assert.equal((await api('POST', '/api/session/draw', {})).status, 200)
  const newGame = await api('POST', '/api/session/new-game', {})
  assert.equal(newGame.status, 200)
  const s3 = newGame.json.session
  assert.equal(s3.id, s1.id)
  assert.equal(s3.code, s1.code)
  assert.equal(s3.gameNumber, 3)
  assert.notEqual(s3.gameId, s2.gameId)
  assert.deepEqual(s3.drawn, [])
  assert.equal(s3.stats.winnersCount, 0)
  assert.equal(s3.stats.participantsCount, 2)
  assert.equal(s3.config.pattern, 'quina')
  assert.equal(s3.config.winMode, 'horizontal')

  const ana3 = await api('GET', `/api/participants/${ana.json.participantId}`)
  const bia3 = await api('GET', `/api/participants/${bia.json.participantId}`)
  assert.equal(ana3.status, 200)
  assert.equal(bia3.status, 200)
  assert.equal(ana3.json.participant.name, 'Ana')
  assert.equal(bia3.json.participant.name, 'Bia')
  assert.equal(ana3.json.gameId, s3.gameId)
  assert.notEqual(ana3.json.cardId, ana2.json.cardId)
  assert.notEqual(ana3.json.numbers.join('-'), bia3.json.numbers.join('-'))
  assert.notEqual(ana3.json.numbers.join('-'), ana2.json.numbers.join('-'))

  const history = await api('GET', '/api/history')
  const archived = history.json.sessions.find((item) => item.id === s2.gameId)
  assert.ok(archived, 'jogo 2 deveria estar no histórico')
  assert.equal(archived.roomId, s1.id)
  assert.equal(archived.gameNumber, 2)
  assert.equal(archived.endReason, 'new_game')
  assert.equal(archived.code, s1.code)
  assert.deepEqual([...archived.participants].sort(), ['Ana', 'Bia'])
  assert.equal(archived.stats.drawnCount, 1)
  assert.ok(typeof archived.startedAt === 'string')
  assert.ok(!JSON.stringify(archived).includes('cardNumbers'))

  const detail = await api('GET', `/api/history/${s2.gameId}`)
  assert.equal(detail.status, 200)
  assert.equal(detail.json.session.id, s2.gameId)
  assert.equal(detail.json.session.gameNumber, 2)
  assert.equal(detail.json.session.endReason, 'new_game')
  assert.equal(detail.json.session.roomId, s1.id)
  assert.ok(typeof detail.json.session.startedAt === 'string')
})

test('API de etapas: metas, pausa ao bater a meta, continuar para cartela cheia e novo jogo resetando etapa', async () => {
  // Configuração inválida de metas.
  assert.equal((await api('POST', '/api/sessions', { mode: 'cards', maxNumber: 75, winnersTarget: 0 })).status, 400)
  assert.equal((await api('POST', '/api/sessions', { mode: 'cards', maxNumber: 75, winnersTarget: 100 })).status, 400)
  assert.equal(
    (await api('POST', '/api/sessions', { mode: 'cards', maxNumber: 75, continueToFull: true, fullWinnersTarget: 0 })).status,
    400,
  )

  // Sessão inicial: quina horizontal, meta 2 e continuação para cartela cheia com meta 1.
  const created = await api('POST', '/api/sessions', {
    mode: 'cards',
    maxNumber: 75,
    winMode: 'horizontal',
    pattern: 'quina',
    winnersTarget: 2,
    continueToFull: true,
    fullWinnersTarget: 1,
  })
  assert.equal(created.status, 201)
  const s1 = created.json.session
  assert.equal(s1.config.winnersTarget, 2)
  assert.equal(s1.config.continueToFull, true)
  assert.equal(s1.config.fullWinnersTarget, 1)
  assert.equal(s1.stage, 'primary')
  assert.equal(s1.stats.stageTarget, 2)
  assert.equal(s1.stats.stageWinnersCount, 0)
  assert.equal(s1.stats.stageComplete, false)
  assert.equal(s1.stats.canAdvanceStage, false)

  const ana = await api('POST', '/api/session/join', { code: s1.code, name: 'Ana' })
  const bia = await api('POST', '/api/session/join', { code: s1.code, name: 'Bia' })
  assert.equal(ana.status, 200)
  assert.equal(bia.status, 200)

  // Antes da meta, continuar para a cartela cheia falha.
  const early = await api('POST', '/api/session/advance-stage', {})
  assert.equal(early.status, 409)
  assert.equal(early.json.error.code, 'STAGE_NOT_COMPLETE')

  // Sorteia até 2 cartelas baterem quina horizontal (no máximo 75 pedras).
  let stageComplete = false
  for (let i = 0; i < 80; i++) {
    const draw = await api('POST', '/api/session/draw', {})
    assert.equal(draw.status, 200)
    if (draw.json.session.stats.stageWinnersCount >= 2) {
      stageComplete = true
      break
    }
  }
  assert.equal(stageComplete, true)
  const paused = (await api('GET', '/api/session')).json.session
  assert.equal(paused.stage, 'primary')
  assert.equal(paused.stats.stageWinnersCount, 2)
  assert.equal(paused.stats.stageComplete, true)
  assert.equal(paused.stats.canAdvanceStage, true)
  assert.equal(paused.winners.every((w) => w.pattern === 'quina' && w.stage === 'primary'), true)

  // Sorteio pausado enquanto a meta está atingida.
  const blocked = await api('POST', '/api/session/draw', {})
  assert.equal(blocked.status, 409)
  assert.equal(blocked.json.error.code, 'STAGE_COMPLETE')

  const drawnBefore = paused.drawn.length
  const cardsBefore = {
    a: (await api('GET', `/api/participants/${ana.json.participantId}`)).json.cardId,
    b: (await api('GET', `/api/participants/${bia.json.participantId}`)).json.cardId,
  }
  const advanced = await api('POST', '/api/session/advance-stage', {})
  assert.equal(advanced.status, 200)
  const sFull = advanced.json.session
  assert.equal(sFull.stage, 'full')
  assert.equal(sFull.gameId, s1.gameId)
  assert.equal(sFull.gameNumber, 1)
  assert.equal(sFull.code, s1.code)
  assert.equal(sFull.drawn.length, drawnBefore) // mesmas pedras
  assert.equal(sFull.config.pattern, 'quina') // premiação inicial preservada
  assert.equal(sFull.stats.stageTarget, 1)
  assert.equal(sFull.stats.canAdvanceStage, false)
  assert.equal(
    sFull.stats.stageWinnersCount,
    sFull.winners.filter((winner) => winner.stage === 'full').length,
  )
  const cardsAfter = {
    a: (await api('GET', `/api/participants/${ana.json.participantId}`)).json.cardId,
    b: (await api('GET', `/api/participants/${bia.json.participantId}`)).json.cardId,
  }
  assert.deepEqual(cardsAfter, cardsBefore) // mesmas cartelas

  // Avançar de novo não é permitido.
  const again = await api('POST', '/api/session/advance-stage', {})
  assert.equal(again.status, 409)
  assert.equal(again.json.error.code, 'NO_NEXT_STAGE')

  // Sorteia até 1 cartela completar (cartela cheia) ou acabarem as pedras.
  let fullComplete = sFull.stats.stageComplete
  for (let i = 0; i < 80 && !fullComplete; i++) {
    const draw = await api('POST', '/api/session/draw', {})
    if (draw.status === 409) break
    assert.equal(draw.status, 200)
    if (draw.json.session.stats.stageComplete) fullComplete = true
  }
  assert.equal(fullComplete, true)
  const finished = (await api('GET', '/api/session')).json.session
  assert.equal(finished.stage, 'full')
  assert.equal(finished.stats.stageComplete, true)
  assert.equal(finished.stats.canAdvanceStage, false)
  assert.ok(finished.winners.some((w) => w.pattern === 'full' && w.stage === 'full' && w.lines.length === 0))
  assert.ok(finished.winners.some((w) => w.pattern === 'quina' && w.stage === 'primary'))
  const totalWinners = finished.stats.winnersCount
  assert.equal(totalWinners, finished.winners.length)

  // Novo jogo: mantém participantes/código, cartelas novas, volta para a etapa inicial e arquiva o jogo 1.
  const newGame = await api('POST', '/api/session/new-game', {})
  assert.equal(newGame.status, 200)
  const s2 = newGame.json.session
  assert.equal(s2.id, s1.id)
  assert.equal(s2.code, s1.code)
  assert.equal(s2.gameNumber, 2)
  assert.notEqual(s2.gameId, s1.gameId)
  assert.equal(s2.stage, 'primary')
  assert.deepEqual(s2.drawn, [])
  assert.equal(s2.stats.winnersCount, 0)
  assert.equal(s2.stats.stageWinnersCount, 0)
  assert.equal(s2.stats.stageComplete, false)
  assert.equal(s2.stats.canAdvanceStage, false)
  assert.equal(s2.stats.participantsCount, 2)
  assert.equal(s2.config.winnersTarget, 2)
  assert.equal(s2.config.continueToFull, true)
  assert.equal(s2.config.fullWinnersTarget, 1)

  const anaNew = await api('GET', `/api/participants/${ana.json.participantId}`)
  const biaNew = await api('GET', `/api/participants/${bia.json.participantId}`)
  assert.equal(anaNew.status, 200)
  assert.equal(biaNew.status, 200)
  assert.equal(anaNew.json.participant.name, 'Ana')
  assert.equal(biaNew.json.participant.name, 'Bia')
  assert.equal(anaNew.json.gameId, s2.gameId)
  assert.equal(anaNew.json.gameNumber, 2)
  assert.equal(anaNew.json.session.stage, 'primary')
  assert.notEqual(anaNew.json.numbers.join('-'), biaNew.json.numbers.join('-'))

  const history = await api('GET', '/api/history')
  const archived = history.json.sessions.find((item) => item.id === s1.gameId)
  assert.ok(archived)
  assert.equal(archived.roomId, s1.id)
  assert.equal(archived.gameNumber, 1)
  assert.equal(archived.endReason, 'new_game')
  assert.equal(archived.stats.winnersCount, totalWinners)
  assert.equal(archived.config.continueToFull, true)
  const detail = await api('GET', `/api/history/${s1.gameId}`)
  assert.equal(detail.status, 200)
  assert.ok(detail.json.session.winners.some((w) => w.stage === 'full' && w.pattern === 'full'))
  assert.ok(detail.json.session.winners.some((w) => w.stage === 'primary' && w.pattern === 'quina'))
})

test('meta maior que as cartelas: API avança sozinha para cartela cheia e encerra no primeiro que completar', async () => {
  const created = await api('POST', '/api/sessions', {
    mode: 'cards',
    maxNumber: 75,
    winMode: 'horizontal',
    pattern: 'quina',
    winnersTarget: 5,
    continueToFull: true,
    fullWinnersTarget: 1,
  })
  assert.equal(created.status, 201)
  const s1 = created.json.session
  // Sem participantes ainda, a meta configurada aparece; com 2 cartelas, a meta efetiva vira 2.
  assert.equal(s1.config.winnersTarget, 5)
  const code = s1.code
  assert.equal((await api('POST', '/api/session/join', { code, name: 'Ana' })).status, 200)
  assert.equal((await api('POST', '/api/session/join', { code, name: 'Bia' })).status, 200)
  let s = (await api('GET', '/api/session')).json.session
  assert.equal(s.stats.stageTarget, 2)

  // Sorteia até as 2 cartelas vencerem a quina: o estágio deve virar 'full' sozinho.
  for (let i = 0; i < 80 && s.stage === 'primary'; i++) {
    const draw = await api('POST', '/api/session/draw', {})
    assert.equal(draw.status, 200)
    s = draw.json.session
  }
  assert.equal(s.stage, 'full')
  assert.equal(s.gameId, s1.gameId)
  assert.equal(s.gameNumber, 1)
  assert.equal(s.stats.stageTarget, 1)
  assert.equal(s.stats.canAdvanceStage, false)
  assert.equal(s.stats.stageWinnersCount, 0)
  assert.equal(s.winners.filter((w) => w.stage === 'primary').length, 2)

  // Jogo segue direto na cartela cheia; encerra no primeiro que completar (meta 1).
  let fullDone = s.stats.stageComplete
  for (let i = 0; i < 80 && !fullDone; i++) {
    const draw = await api('POST', '/api/session/draw', {})
    if (draw.status === 409) break
    assert.equal(draw.status, 200)
    s = draw.json.session
    if (s.stats.stageComplete) fullDone = true
  }
  assert.equal(fullDone, true)
  assert.equal(s.stage, 'full')
  assert.equal(s.stats.canAdvanceStage, false)
  assert.equal(s.stats.stageComplete, true)
  const fullWinners = s.winners.filter((w) => w.stage === 'full')
  assert.ok(fullWinners.length >= 1)
  assert.ok(fullWinners.every((w) => w.pattern === 'full' && w.lines.length === 0))
  const blocked = await api('POST', '/api/session/draw', {})
  assert.equal(blocked.status, 409)
  assert.equal(blocked.json.error.code, 'STAGE_COMPLETE')
})

test('título editável e drawnAt: criar, atualizar em tempo real, preservar no reset e no histórico', async () => {
  const created = await api('POST', '/api/sessions', {
    mode: 'cards',
    maxNumber: 75,
    title: '  Bingo da Confraternização  ',
  })
  assert.equal(created.status, 201)
  const s1 = created.json.session
  assert.equal(s1.title, 'Bingo da Confraternização')
  assert.deepEqual(s1.drawnAt, [])

  const updated = await api('POST', '/api/session/title', { title: '  Sexta   da Firma ' })
  assert.equal(updated.status, 200)
  assert.equal(updated.json.session.title, 'Sexta da Firma')
  const reloaded = (await api('GET', '/api/session')).json.session
  assert.equal(reloaded.title, 'Sexta da Firma')

  // Título vazio/inválido volta ao padrão; participantes continuam vendo o título atual.
  assert.equal((await api('POST', '/api/session/title', { title: '   ' })).json.session.title, 'Bingo')
  assert.equal((await api('POST', '/api/session/title', { title: 'Noite de Bingo' })).json.session.title, 'Noite de Bingo')

  assert.equal((await api('POST', '/api/session/join', { code: s1.code, name: 'Ana' })).status, 200)
  const d1 = await api('POST', '/api/session/draw', {})
  assert.equal(d1.status, 200)
  assert.equal(d1.json.session.drawnAt.length, 1)
  assert.ok(!Number.isNaN(Date.parse(d1.json.session.drawnAt[0])))
  await api('POST', '/api/session/draw', {})
  const sNow = (await api('GET', '/api/session')).json.session
  assert.equal(sNow.drawnAt.length, 2)
  assert.ok(sNow.drawnAt[0] <= sNow.drawnAt[1])

  // Recomeçar preserva o título na nova sala.
  const reset = await api('POST', '/api/session/reset', {})
  assert.equal(reset.status, 200)
  assert.equal(reset.json.session.title, 'Noite de Bingo')
  assert.deepEqual(reset.json.session.drawnAt, [])

  const history = await api('GET', '/api/history')
  const archived = history.json.sessions.find((item) => item.id === s1.gameId)
  assert.ok(archived)
  assert.equal(archived.title, 'Noite de Bingo')
  const detail = await api('GET', `/api/history/${s1.gameId}`)
  assert.equal(detail.json.session.title, 'Noite de Bingo')
  assert.equal(detail.json.session.drawnAt.length, 2)
  assert.deepEqual(detail.json.session.drawnAt, sNow.drawnAt)
})

test('SPA fallback e proteção contra path traversal', async () => {
  // Sem build em dist? o teste tolera 503 (front não compilado) ou 200 (index.html).
  const res = await fetch(`${base}/operador`)
  assert.ok([200, 503].includes(res.status))
  const traversal = await fetch(`${base}/..%2f..%2fpackage.json`)
  assert.ok([403, 404, 503, 200].includes(traversal.status))
  if (traversal.status === 200) {
    const text = await traversal.text()
    assert.ok(!text.includes('"scripts"'))
  }
})
