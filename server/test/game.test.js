import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import * as game from '../game.js'
import { createStore } from '../store.js'
import { getLanAddresses, publicAddresses, scoreAddress } from '../network.js'

// Cartela de teste: linha 2 (índice 2) = [3, 18, null(coringa), 48, 63]; coluna G = [46,47,48,49,50].
function testCardNumbers() {
  return [
    1, 16, 31, 46, 61,
    2, 17, 32, 47, 62,
    3, 18, null, 48, 63,
    4, 19, 34, 49, 64,
    5, 20, 35, 50, 65,
  ]
}

// Sorteia exatamente a pedra pedida (controla o índice passado ao RNG).
function drawExact(session, number) {
  const drawn = new Set(session.drawn)
  const remaining = []
  for (let n = 1; n <= session.config.maxNumber; n++) if (!drawn.has(n)) remaining.push(n)
  const idx = remaining.indexOf(number)
  assert.notEqual(idx, -1, `pedra ${number} já sorteada ou fora do intervalo`)
  return game.drawBall(session, { rand: () => idx })
}

function makeCardsSession(overrides = {}) {
  const session = game.createSession({ mode: 'cards', maxNumber: 75, winMode: 'both', ...overrides })
  session.code = 'ABC234'
  session.participants.push({
    id: 'p1',
    name: 'Ana',
    joinedAt: new Date().toISOString(),
    card: { id: 'c1', numbers: testCardNumbers() },
  })
  return session
}

test('validateConfig aceita 75/90, premiações, direções e metas; rejeita inválidos', () => {
  const base = { winnersTarget: 1, continueToFull: false, fullWinnersTarget: 1 }
  assert.deepEqual(game.validateConfig({ mode: 'draw', maxNumber: 75 }), {
    mode: 'draw',
    maxNumber: 75,
    winMode: 'horizontal',
    pattern: 'quina',
    ...base,
  })
  // Padrão do modo cards: quina + ambas + meta 1 + sem continuação.
  assert.deepEqual(game.validateConfig({ mode: 'cards', maxNumber: 90, winMode: 'vertical' }), {
    mode: 'cards',
    maxNumber: 90,
    winMode: 'vertical',
    pattern: 'quina',
    ...base,
  })
  assert.deepEqual(game.validateConfig({ mode: 'cards', maxNumber: 75 }), {
    mode: 'cards',
    maxNumber: 75,
    winMode: 'both',
    pattern: 'quina',
    ...base,
  })
  for (const [pattern, winMode] of [
    ['terno', 'horizontal'],
    ['quadra', 'vertical'],
    ['quina', 'both'],
  ]) {
    assert.deepEqual(
      game.validateConfig({ mode: 'cards', maxNumber: 75, pattern, winMode }),
      { mode: 'cards', maxNumber: 75, winMode, pattern, ...base },
    )
  }
  // Metas + continuação para cartela cheia.
  assert.deepEqual(
    game.validateConfig({ mode: 'cards', maxNumber: 75, pattern: 'quina', winnersTarget: 3 }),
    { mode: 'cards', maxNumber: 75, winMode: 'both', pattern: 'quina', ...base, winnersTarget: 3 },
  )
  assert.deepEqual(
    game.validateConfig({
      mode: 'cards',
      maxNumber: 75,
      pattern: 'quadra',
      winMode: 'horizontal',
      winnersTarget: 2,
      continueToFull: true,
      fullWinnersTarget: 1,
    }),
    {
      mode: 'cards',
      maxNumber: 75,
      winMode: 'horizontal',
      pattern: 'quadra',
      winnersTarget: 2,
      continueToFull: true,
      fullWinnersTarget: 1,
    },
  )
  // Cartela cheia ignora a direção (canonicalizada para "both") e não tem segunda etapa.
  assert.deepEqual(
    game.validateConfig({
      mode: 'cards',
      maxNumber: 75,
      pattern: 'full',
      winMode: 'vertical',
      winnersTarget: 4,
      continueToFull: true,
    }),
    {
      mode: 'cards',
      maxNumber: 75,
      winMode: 'both',
      pattern: 'full',
      winnersTarget: 4,
      continueToFull: false,
      fullWinnersTarget: 4,
    },
  )
  assert.throws(() => game.validateConfig({ mode: 'x', maxNumber: 75 }), { code: 'INVALID_MODE' })
  assert.throws(() => game.validateConfig({ mode: 'cards', maxNumber: 74 }), { code: 'INVALID_MAX_NUMBER' })
  assert.throws(() => game.validateConfig({ mode: 'cards', maxNumber: 120 }), { code: 'INVALID_MAX_NUMBER' })
  assert.throws(() => game.validateConfig({ mode: 'cards', maxNumber: 75, winMode: 'diagonal' }), { code: 'INVALID_WIN_MODE' })
  assert.throws(() => game.validateConfig({ mode: 'cards', maxNumber: 75, pattern: 'diagonal' }), { code: 'INVALID_PATTERN' })
  assert.throws(() => game.validateConfig({ mode: 'cards', maxNumber: 75, winnersTarget: 0 }), { code: 'INVALID_WINNERS_TARGET' })
  assert.throws(() => game.validateConfig({ mode: 'cards', maxNumber: 75, winnersTarget: 100 }), { code: 'INVALID_WINNERS_TARGET' })
  assert.throws(() => game.validateConfig({ mode: 'cards', maxNumber: 75, winnersTarget: 1.5 }), { code: 'INVALID_WINNERS_TARGET' })
  assert.throws(
    () => game.validateConfig({ mode: 'cards', maxNumber: 75, continueToFull: true, fullWinnersTarget: 0 }),
    { code: 'INVALID_FULL_WINNERS_TARGET' },
  )
})

test('colunas B-I-N-G-O respeitam a faixa para 75 e 90 pedras', () => {
  assert.equal(game.columnSize(75), 15)
  assert.equal(game.columnSize(90), 18)
  assert.equal(game.letterFor(1, 75), 'B')
  assert.equal(game.letterFor(15, 75), 'B')
  assert.equal(game.letterFor(16, 75), 'I')
  assert.equal(game.letterFor(45, 75), 'N')
  assert.equal(game.letterFor(46, 75), 'G')
  assert.equal(game.letterFor(75, 75), 'O')
  assert.equal(game.letterFor(18, 90), 'B')
  assert.equal(game.letterFor(19, 90), 'I')
  assert.equal(game.letterFor(90, 90), 'O')
  for (let n = 1; n <= 90; n++) {
    assert.ok(game.LETTERS.includes(game.letterFor(n, 90)))
  }
})

test('generateCard: centro é coringa, 5 números distintos por coluna dentro da faixa e cartelas únicas', () => {
  for (const maxNumber of [75, 90]) {
    const size = game.columnSize(maxNumber)
    const used = new Set()
    for (let i = 0; i < 60; i++) {
      const numbers = game.generateCard(maxNumber, used)
      assert.equal(numbers.length, 25)
      assert.equal(numbers[game.FREE_INDEX], null)
      assert.equal(new Set(numbers.filter((n) => n !== null)).size, 24)
      for (let col = 0; col < 5; col++) {
        const colNums = []
        for (let row = 0; row < 5; row++) {
          const value = numbers[row * 5 + col]
          if (value === null) {
            assert.equal(row, 2)
            assert.equal(col, 2)
            continue
          }
          assert.ok(Number.isInteger(value))
          assert.ok(value >= col * size + 1 && value <= (col + 1) * size, `coluna ${col}: ${value}`)
          colNums.push(value)
        }
        assert.equal(new Set(colNums).size, colNums.length)
        assert.equal(colNums.length, col === 2 ? 4 : 5)
      }
    }
    assert.equal(used.size, 60)
  }
})

test('drawBall sorteia sem repetir e cobre 1..maxNumber; depois retorna ALL_DRAWN', () => {
  const session = game.createSession({ mode: 'draw', maxNumber: 75 })
  assert.equal(session.code, null)
  const seen = new Set()
  for (let i = 0; i < 75; i++) {
    const { ball } = game.drawBall(session)
    assert.ok(ball.number >= 1 && ball.number <= 75)
    assert.equal(ball.letter, game.letterFor(ball.number, 75))
    assert.ok(!seen.has(ball.number))
    seen.add(ball.number)
  }
  assert.equal(session.drawn.length, 75)
  assert.equal(seen.size, 75)
  assert.throws(() => game.drawBall(session), { code: 'ALL_DRAWN', status: 409 })
})

test('drawBall sem sessão retorna NO_ACTIVE_SESSION', () => {
  assert.throws(() => game.drawBall(null), { code: 'NO_ACTIVE_SESSION', status: 404 })
})

test('vitória horizontal usa o coringa e só dispara quando a linha fecha', () => {
  const session = makeCardsSession({ winMode: 'horizontal' })
  for (const n of [3, 18, 48]) {
    const { newWinners } = drawExact(session, n)
    assert.equal(newWinners.length, 0)
  }
  assert.equal(game.nearBingoCount(session), 1)
  const { ball, newWinners } = drawExact(session, 63)
  assert.deepEqual(ball, { number: 63, letter: 'O' })
  assert.equal(newWinners.length, 1)
  assert.equal(newWinners[0].participantName, 'Ana')
  assert.deepEqual(newWinners[0].lines, [{ type: 'horizontal', index: 2 }])
  assert.equal(session.winners.length, 1)
  assert.equal(game.nearBingoCount(session), 0)
})

test('vitória vertical não dispara em horizontal quando winMode = vertical', () => {
  const session = makeCardsSession({ winMode: 'vertical' })
  for (const n of [3, 18, 48, 63]) {
    const { newWinners } = drawExact(session, n)
    assert.equal(newWinners.length, 0)
  }
  for (const n of [46, 47, 49]) {
    const { newWinners } = drawExact(session, n)
    assert.equal(newWinners.length, 0)
  }
  const { newWinners } = drawExact(session, 50)
  assert.equal(newWinners.length, 1)
  assert.deepEqual(newWinners[0].lines, [{ type: 'vertical', index: 3 }])
})

test('vitória horizontal não dispara em vertical quando winMode = horizontal', () => {
  const session = makeCardsSession({ winMode: 'horizontal' })
  for (const n of [46, 47, 48, 49, 50]) {
    const { newWinners } = drawExact(session, n)
    assert.equal(newWinners.length, 0)
  }
})

test('winMode = both registra todas as linhas completas e cartela vence uma única vez', () => {
  const session = makeCardsSession({ winMode: 'both', winnersTarget: 2 })
  // Bia fica longe de fechar (evita que todas as cartelas já tenham vencido quando Ana vencer).
  session.participants.push({
    id: 'p2',
    name: 'Bia',
    joinedAt: new Date().toISOString(),
    card: {
      id: 'c2',
      numbers: [
        6, 21, 36, 51, 66,
        7, 22, 37, 52, 67,
        8, 23, null, 53, 68,
        9, 24, 38, 54, 69,
        10, 25, 39, 55, 70,
      ],
    },
  })
  // Fecha a linha 2 e, em seguida, a coluna G — a segunda não gera novo vencedor.
  drawExact(session, 3)
  drawExact(session, 18)
  drawExact(session, 48)
  const first = drawExact(session, 63).newWinners
  assert.equal(first.length, 1)
  assert.deepEqual(first[0].lines, [{ type: 'horizontal', index: 2 }])
  for (const n of [46, 47, 49]) assert.equal(drawExact(session, n).newWinners.length, 0)
  assert.equal(drawExact(session, 50).newWinners.length, 0)
  assert.equal(session.winners.length, 1)
  assert.equal(game.isStageComplete(session), false) // meta 2: só 1 venceu
})

test('coringa central completa linha vertical da coluna N sozinho com 4 pedras', () => {
  const session = makeCardsSession({ winMode: 'vertical' })
  for (const n of [31, 32, 34]) assert.equal(drawExact(session, n).newWinners.length, 0)
  const { newWinners } = drawExact(session, 35)
  assert.equal(newWinners.length, 1)
  assert.deepEqual(newWinners[0].lines, [{ type: 'vertical', index: 2 }])
})

test('dois participantes podem vencer na mesma pedra', () => {
  const session = game.createSession({ mode: 'cards', maxNumber: 75, winMode: 'horizontal' })
  // Cartelas distintas cuja linha 0 só fecha com a pedra 65 (coluna O).
  const cardA = [
    1, 16, 31, 46, 65,
    2, 17, 32, 47, 61,
    3, 18, null, 48, 62,
    4, 19, 34, 49, 63,
    5, 20, 35, 50, 64,
  ]
  const cardB = [
    6, 21, 36, 51, 65,
    7, 22, 37, 52, 66,
    8, 23, null, 53, 67,
    9, 24, 38, 54, 68,
    10, 25, 39, 55, 69,
  ]
  session.participants.push(
    { id: 'pa', name: 'Ana', joinedAt: new Date().toISOString(), card: { id: 'ca', numbers: cardA } },
    { id: 'pb', name: 'Bia', joinedAt: new Date().toISOString(), card: { id: 'cb', numbers: cardB } },
  )
  for (const n of [1, 16, 31, 46, 6, 21, 36, 51]) {
    assert.equal(drawExact(session, n).newWinners.length, 0)
  }
  assert.equal(game.nearBingoCount(session), 2)
  const { ball, newWinners } = drawExact(session, 65)
  assert.equal(ball.number, 65)
  assert.equal(newWinners.length, 2)
  assert.deepEqual(newWinners.map((w) => w.participantName).sort(), ['Ana', 'Bia'])
  assert.equal(game.nearBingoCount(session), 0)
})

test('jogo continua após o primeiro vencedor; a cartela campeã não vence de novo e outra cartela pode vencer', () => {
  const session = makeCardsSession({ pattern: 'quina', winMode: 'horizontal', winnersTarget: 2 })
  const biaCard = [
    6, 21, 36, 51, 66,
    7, 22, 37, 52, 67,
    8, 23, null, 53, 68,
    9, 24, 38, 54, 69,
    10, 25, 39, 55, 70,
  ]
  session.participants.push({
    id: 'p2',
    name: 'Bia',
    joinedAt: new Date().toISOString(),
    card: { id: 'c2', numbers: biaCard },
  })

  // Ana (cartela de teste) fecha a linha 0: [1,16,31,46,61].
  for (const n of [1, 16, 31, 46]) assert.equal(drawExact(session, n).newWinners.length, 0)
  const first = drawExact(session, 61).newWinners
  assert.equal(first.length, 1)
  assert.equal(first[0].participantName, 'Ana')
  assert.deepEqual(first[0].lines, [{ type: 'horizontal', index: 0 }])

  // A sessão continua ativa com as mesmas cartelas; Ana já venceu e não entra de novo.
  assert.equal(session.status, 'active')
  assert.equal(session.participants.length, 2)
  assert.equal(session.participants[0].card.id, 'c1')
  assert.equal(session.participants[1].card.id, 'c2')
  const pub = game.publicSession(session)
  assert.equal(pub.participants.find((p) => p.name === 'Ana').status, 'won')
  assert.equal(pub.participants.find((p) => p.name === 'Bia').status, 'playing')

  // Bia fecha a linha 0 dela depois: [6,21,36,51,66].
  for (const n of [6, 21, 36, 51]) assert.equal(drawExact(session, n).newWinners.length, 0)
  const second = drawExact(session, 66).newWinners
  assert.equal(second.length, 1)
  assert.equal(second[0].participantName, 'Bia')
  assert.deepEqual(session.winners.map((w) => w.participantName), ['Ana', 'Bia'])
  const pubAfter = game.publicSession(session)
  assert.equal(pubAfter.stats.winnersCount, 2)
  assert.equal(pubAfter.stats.stageWinnersCount, 2)
  assert.equal(pubAfter.stats.stageComplete, true) // meta 2 atingida
  assert.equal(game.nearBingoCount(session), 0)
  // Com a meta atingida, o sorteio pausa até iniciar outro jogo.
  assert.throws(() => game.drawBall(session), { code: 'STAGE_COMPLETE', status: 409 })
})

test('meta de ganhadores pausa o sorteio e possibilita continuar para a cartela cheia com as mesmas cartelas', () => {
  const session = makeCardsSession({
    pattern: 'quina',
    winMode: 'horizontal',
    winnersTarget: 1,
    continueToFull: true,
    fullWinnersTarget: 1,
  })
  const biaCard = [
    6, 21, 36, 51, 66,
    7, 22, 37, 52, 67,
    8, 23, null, 53, 68,
    9, 24, 38, 54, 69,
    10, 25, 39, 55, 70,
  ]
  session.participants.push({
    id: 'p2',
    name: 'Bia',
    joinedAt: new Date().toISOString(),
    card: { id: 'c2', numbers: biaCard },
  })

  // Ana fecha a quina (linha 0) e atinge a meta 1.
  for (const n of [1, 16, 31, 46]) assert.equal(drawExact(session, n).newWinners.length, 0)
  const first = drawExact(session, 61).newWinners
  assert.equal(first.length, 1)
  assert.equal(first[0].stage, 'primary')
  assert.equal(game.stageOf(session), 'primary')
  assert.equal(game.effectivePattern(session.config, game.stageOf(session)), 'quina')
  assert.equal(game.isStageComplete(session), true)
  assert.equal(game.canAdvanceStage(session), true)

  const paused = game.publicSession(session)
  assert.equal(paused.stats.stageWinnersCount, 1)
  assert.equal(paused.stats.stageTarget, 1)
  assert.equal(paused.stats.stageComplete, true)
  assert.equal(paused.stats.canAdvanceStage, true)
  assert.equal(paused.stats.winnersCount, 1)
  assert.throws(() => game.drawBall(session), { code: 'STAGE_COMPLETE', status: 409, message: /cartela cheia/ })

  // Continuar para cartela cheia: mesmas cartelas, mesmas pedras, nova etapa.
  const advanced = game.advanceStage(session)
  assert.deepEqual(advanced.newWinners, [])
  assert.equal(game.stageOf(session), 'full')
  assert.equal(game.publicSession(session).stage, 'full')
  assert.equal(game.publicSession(session).config.pattern, 'quina') // premiação inicial preservada na config
  assert.equal(game.effectivePattern(session.config, game.stageOf(session)), 'full')
  assert.equal(game.isStageComplete(session), false)
  assert.equal(game.canAdvanceStage(session), false)
  assert.deepEqual(session.drawn, [1, 16, 31, 46, 61])
  assert.equal(session.participants[0].card.id, 'c1')
  assert.equal(session.participants[1].card.id, 'c2')
  assert.equal(game.publicSession(session).stats.stageWinnersCount, 0)
  assert.equal(game.publicSession(session).stats.stageTarget, 1)

  // Na etapa final, a cartela de Ana (que já ganhou a quina) pode ganhar a cartela cheia.
  const remaining = session.participants[0].card.numbers.filter((n) => n !== null && !session.drawn.includes(n))
  let fullWinners = []
  for (const n of remaining) {
    const { newWinners } = drawExact(session, n)
    if (newWinners.length) {
      fullWinners = newWinners
      break
    }
  }
  assert.equal(fullWinners.length, 1)
  assert.equal(fullWinners[0].participantName, 'Ana')
  assert.equal(fullWinners[0].pattern, 'full')
  assert.equal(fullWinners[0].stage, 'full')
  assert.deepEqual(fullWinners[0].lines, [])

  const finished = game.publicSession(session)
  assert.equal(finished.stage, 'full')
  assert.equal(finished.stats.winnersCount, 2) // 1 quina + 1 cartela cheia
  assert.equal(finished.stats.stageWinnersCount, 1)
  assert.equal(finished.stats.stageComplete, true)
  assert.equal(finished.stats.canAdvanceStage, false)
  assert.deepEqual(finished.winners.map((w) => [w.stage, w.pattern]), [['primary', 'quina'], ['full', 'full']])
  assert.equal(game.isStageComplete(session), true)
  assert.throws(() => game.drawBall(session), { code: 'STAGE_COMPLETE', status: 409 })
  assert.equal(game.hasNextStage(session), false)

  // Novo jogo volta para a etapa inicial e zera tudo (mantendo sala e participantes).
  game.startNewGame(session)
  assert.equal(game.stageOf(session), 'primary')
  assert.equal(game.gameNumberOf(session), 2)
  assert.deepEqual(session.winners, [])
  assert.deepEqual(session.drawn, [])
  assert.equal(session.participants.length, 2)
})

test('advanceStage valida etapa concluída, existência de próxima etapa e modo', () => {
  assert.throws(() => game.advanceStage(null), { code: 'NO_ACTIVE_SESSION', status: 404 })

  // Meta ainda não atingida.
  const early = makeCardsSession({ pattern: 'quina', winMode: 'horizontal', winnersTarget: 2, continueToFull: true })
  assert.throws(() => game.advanceStage(early), { code: 'STAGE_NOT_COMPLETE', status: 409 })

  // Sem continuação configurada.
  const noNext = makeCardsSession({ pattern: 'quina', winMode: 'horizontal', winnersTarget: 1, continueToFull: false })
  for (const n of [1, 16, 31, 46, 61]) drawExact(noNext, n)
  assert.equal(game.isStageComplete(noNext), true)
  assert.equal(game.hasNextStage(noNext), false)
  assert.throws(() => game.advanceStage(noNext), { code: 'NO_NEXT_STAGE', status: 409 })

  // Modo sorteio não tem etapas.
  const drawSession = game.createSession({ mode: 'draw', maxNumber: 75 })
  assert.throws(() => game.advanceStage(drawSession), { code: 'NOT_CARDS_SESSION', status: 400 })

  // Cartela cheia direta não tem próxima etapa.
  const full = makeCardsSession({ pattern: 'full', winnersTarget: 1 })
  assert.equal(game.hasTwoStages(full.config), false)
  assert.throws(() => game.advanceStage(full), { code: 'NO_NEXT_STAGE', status: 409 })
})

test('meta maior que o número de cartelas: ao vencerem todas, o jogo avança sozinho para a cartela cheia', () => {
  // 1 cartela, meta 5 (inalcançável), continuação para cartela cheia com meta 1.
  const session = makeCardsSession({
    pattern: 'quina',
    winMode: 'horizontal',
    winnersTarget: 5,
    continueToFull: true,
    fullWinnersTarget: 1,
  })
  assert.equal(game.isTargetUnreachable(session), true)
  assert.equal(game.effectiveStageTarget(session), 1)
  for (const n of [1, 16, 31, 46]) assert.equal(drawExact(session, n).newWinners.length, 0)
  const result = drawExact(session, 61)
  assert.equal(result.newWinners.length, 1)
  assert.equal(result.newWinners[0].stage, 'primary')
  assert.equal(result.newWinners[0].pattern, 'quina')

  // Não fica preso em STAGE_COMPLETE: já está na etapa de cartela cheia com as mesmas pedras/cartela.
  assert.equal(game.stageOf(session), 'full')
  const pub = game.publicSession(session)
  assert.equal(pub.stage, 'full')
  assert.equal(pub.config.pattern, 'quina')
  assert.equal(pub.stats.stageWinnersCount, 0)
  assert.equal(pub.stats.stageTarget, 1)
  assert.equal(pub.stats.stageComplete, false)
  assert.equal(pub.stats.canAdvanceStage, false)
  assert.equal(pub.stats.winnersCount, 1)
  assert.deepEqual(pub.winners.map((w) => [w.stage, w.pattern]), [['primary', 'quina']])
  assert.deepEqual(session.drawn, [1, 16, 31, 46, 61])
  assert.equal(session.participants[0].card.id, 'c1')

  // Sorteio continua liberado na etapa final; quem completar a cartela cheia primeiro vence.
  assert.equal(drawExact(session, 2).newWinners.length, 0)
  const drawn = new Set(session.drawn)
  const remaining = session.participants[0].card.numbers.filter((n) => n !== null && !drawn.has(n))
  let fullWinners = []
  for (const n of remaining) {
    const { newWinners } = drawExact(session, n)
    if (newWinners.length) {
      fullWinners = newWinners
      break
    }
  }
  assert.equal(fullWinners.length, 1)
  assert.equal(fullWinners[0].pattern, 'full')
  assert.equal(fullWinners[0].stage, 'full')
  assert.deepEqual(fullWinners[0].lines, [])
  assert.equal(game.isStageComplete(session), true)
  assert.equal(game.publicSession(session).stats.stageComplete, true)
  assert.equal(game.publicSession(session).stats.canAdvanceStage, false)
  assert.throws(() => game.drawBall(session), { code: 'STAGE_COMPLETE', status: 409 })
})

test('meta maior que as cartelas sem continuação: etapa conclui quando todas vencem e o sorteio pausa', () => {
  const session = makeCardsSession({
    pattern: 'quina',
    winMode: 'horizontal',
    winnersTarget: 5,
    continueToFull: false,
  })
  for (const n of [1, 16, 31, 46, 61]) drawExact(session, n)
  assert.equal(game.stageOf(session), 'primary') // sem próxima etapa, não avança
  assert.equal(game.isTargetUnreachable(session), true)
  assert.equal(game.isStageComplete(session), true)
  assert.equal(game.canAdvanceStage(session), false)
  const pub = game.publicSession(session)
  assert.equal(pub.stats.stageTarget, 1) // meta efetiva limitada a 1 cartela
  assert.equal(pub.stats.stageComplete, true)
  assert.equal(pub.stats.canAdvanceStage, false)
  assert.throws(() => game.drawBall(session), { code: 'STAGE_COMPLETE', status: 409 })
})

test('joinSession valida nome, unicidade, modo e reaproveita participantId', () => {
  const session = game.createSession({ mode: 'cards', maxNumber: 75, winMode: 'both' })
  const ana = game.joinSession(session, '  Ana   Maria ')
  assert.equal(ana.name, 'Ana Maria')
  assert.equal(ana.card.numbers.length, 25)
  assert.throws(() => game.joinSession(session, 'ana maria'), { code: 'NAME_TAKEN', status: 409 })
  assert.throws(() => game.joinSession(session, 'ANÁ MARIA'), { code: 'NAME_TAKEN', status: 409 })
  assert.throws(() => game.joinSession(session, '   '), { code: 'INVALID_NAME' })
  assert.throws(() => game.joinSession(session, 'x'.repeat(41)), { code: 'INVALID_NAME' })
  const bia = game.joinSession(session, 'Bia')
  assert.notEqual(bia.card.id, ana.card.id)
  assert.notEqual(ana.card.numbers.join('-'), bia.card.numbers.join('-'))
  const again = game.joinSession(session, 'Outro Nome', { participantId: ana.id })
  assert.equal(again.id, ana.id)
  assert.equal(session.participants.length, 2)
  const drawSession = game.createSession({ mode: 'draw', maxNumber: 75 })
  assert.throws(() => game.joinSession(drawSession, 'Ana'), { code: 'NOT_CARDS_SESSION' })
})

test('terno: 3 casas na mesma linha/coluna (coringa conta) e direção respeitada', () => {
  // Horizontal: linha 0 = [1,16,31,46,61].
  const h = makeCardsSession({ pattern: 'terno', winMode: 'horizontal' })
  assert.equal(drawExact(h, 1).newWinners.length, 0)
  assert.equal(drawExact(h, 16).newWinners.length, 0)
  assert.equal(game.nearBingoCount(h), 1) // 2 marcadas na linha 0: falta 1 para terno
  const winH = drawExact(h, 31).newWinners
  assert.equal(winH.length, 1)
  assert.equal(winH[0].pattern, 'terno')
  assert.deepEqual(winH[0].lines, [{ type: 'horizontal', index: 0 }])

  // Coringa conta: linha 2 = [3, 18, coringa, 48, 63] fecha terno com só 2 pedras.
  const joker = makeCardsSession({ pattern: 'terno', winMode: 'horizontal' })
  assert.equal(drawExact(joker, 3).newWinners.length, 0)
  const winJ = drawExact(joker, 18).newWinners
  assert.equal(winJ.length, 1)
  assert.deepEqual(winJ[0].lines, [{ type: 'horizontal', index: 2 }])

  // Vertical: 1,16,31 completam a linha 0 (3 marcadas), mas direção é vertical → não vence.
  const v = makeCardsSession({ pattern: 'terno', winMode: 'vertical' })
  for (const n of [1, 16, 31]) assert.equal(drawExact(v, n).newWinners.length, 0)
  assert.equal(game.nearBingoCount(v), 1)
  assert.equal(drawExact(v, 2).newWinners.length, 0)
  const winV = drawExact(v, 3).newWinners
  assert.equal(winV.length, 1)
  assert.equal(winV[0].pattern, 'terno')
  assert.deepEqual(winV[0].lines, [{ type: 'vertical', index: 0 }])
})

test('quadra: 4 casas na mesma linha/coluna e coringa conta', () => {
  const h = makeCardsSession({ pattern: 'quadra', winMode: 'horizontal' })
  // Linha 2 = [3, 18, coringa, 48, 63]: 3,18 + coringa = 3 marcadas → falta 1.
  for (const n of [3, 18]) assert.equal(drawExact(h, n).newWinners.length, 0)
  assert.equal(game.nearBingoCount(h), 1)
  const winH = drawExact(h, 48).newWinners
  assert.equal(winH.length, 1)
  assert.equal(winH[0].pattern, 'quadra')
  assert.deepEqual(winH[0].lines, [{ type: 'horizontal', index: 2 }])

  // Vertical: linha 2 fica com 4 marcadas, mas direção é vertical → só coluna G (46,47,48,49,50) vence.
  const v = makeCardsSession({ pattern: 'quadra', winMode: 'vertical' })
  for (const n of [3, 18, 48]) assert.equal(drawExact(v, n).newWinners.length, 0)
  assert.equal(drawExact(v, 46).newWinners.length, 0)
  assert.equal(drawExact(v, 47).newWinners.length, 0)
  assert.equal(game.nearBingoCount(v), 1) // coluna G com 3 marcadas
  const winV = drawExact(v, 49).newWinners
  assert.equal(winV.length, 1)
  assert.equal(winV[0].pattern, 'quadra')
  assert.deepEqual(winV[0].lines, [{ type: 'vertical', index: 3 }])
})

test('cartela cheia: ignora direção, não registra terno/quadra/quina e só vence com 25 casas', () => {
  const session = makeCardsSession({ pattern: 'full', winMode: 'vertical' })
  assert.equal(session.config.pattern, 'full')
  assert.equal(session.config.winMode, 'both')
  const cardNumbers = testCardNumbers().filter((n) => n !== null)
  assert.equal(cardNumbers.length, 24)

  for (const n of cardNumbers.slice(0, 23)) {
    const { newWinners } = drawExact(session, n)
    assert.equal(newWinners.length, 0, `pedra ${n} não pode gerar vencedor antes da cartela cheia`)
  }
  // 23 números + coringa = 24 casas: falta 1 pedra; nenhuma linha/terna/quadra/quina gerou vencedor.
  assert.equal(session.winners.length, 0)
  assert.equal(game.nearBingoCount(session), 1)
  const pub = game.publicSession(session)
  assert.equal(pub.config.pattern, 'full')
  assert.equal(pub.config.winMode, 'both')
  assert.equal(pub.stats.nearBingoCount, 1)
  assert.equal(pub.participants[0].status, 'near')

  const { newWinners } = drawExact(session, cardNumbers[23])
  assert.equal(newWinners.length, 1)
  assert.equal(newWinners[0].pattern, 'full')
  assert.deepEqual(newWinners[0].lines, [])
  assert.equal(game.nearBingoCount(session), 0)
  const pubAfter = game.publicSession(session)
  assert.equal(pubAfter.winners[0].pattern, 'full')
  assert.deepEqual(pubAfter.winners[0].lines, [])
  assert.equal(pubAfter.participants[0].status, 'won')
})

test('cada premiação fica "perto" e vence no número certo de casas da linha', () => {
  // Linha 0 da cartela de teste: [1, 16, 31, 46, 61].
  const cases = [
    ['terno', 2, 3],
    ['quadra', 3, 4],
    ['quina', 4, 5],
  ]
  for (const [pattern, nearAt, winAt] of cases) {
    const session = makeCardsSession({ pattern, winMode: 'horizontal' })
    const row0 = [1, 16, 31, 46, 61]
    for (let i = 0; i < nearAt; i++) {
      assert.equal(drawExact(session, row0[i]).newWinners.length, 0, `${pattern}: não deve vencer com ${i + 1} casas`)
    }
    assert.equal(game.nearBingoCount(session), 1, `${pattern}: deveria estar perto com ${nearAt} casas`)
    assert.equal(game.publicSession(session).participants[0].status, 'near')
    const { newWinners } = drawExact(session, row0[nearAt])
    assert.equal(newWinners.length, 1, `${pattern}: deveria vencer com ${winAt} casas`)
    assert.equal(newWinners[0].pattern, pattern)
    assert.equal(game.nearBingoCount(session), 0)
  }
})

test('normalizeArchived adapta registro antigo sem pattern para quina e preserva pattern novo', () => {
  const old = {
    id: 'hist1',
    code: 'ABC234',
    mode: 'cards',
    config: { maxNumber: 75, winMode: 'horizontal', columnSize: 15 },
    createdAt: '2026-12-19T10:00:00.000Z',
    endedAt: '2026-12-19T11:00:00.000Z',
    drawn: [3, 18, 48, 63],
    stats: { drawnCount: 4, totalNumbers: 75, remaining: 71, participantsCount: 1, cardsCount: 1, nearBingoCount: 0, winnersCount: 1 },
    winners: [
      {
        participantName: 'Ana',
        cardId: 'c1',
        cardNumbers: testCardNumbers(),
        at: '2026-12-19T10:30:00.000Z',
        ballNumber: 63,
        ballLetter: 'O',
        lines: [{ type: 'horizontal', index: 2 }],
      },
    ],
    participants: [{ name: 'Ana', joinedAt: '2026-12-19T10:05:00.000Z', status: 'won' }],
  }
  const normalized = game.normalizeArchived(old)
  assert.equal(normalized.config.pattern, 'quina')
  assert.equal(normalized.config.winMode, 'horizontal')
  assert.equal(normalized.winners[0].pattern, 'quina')
  assert.equal(normalized.winners[0].lines.length, 1)
  const summary = game.historySummary(old)
  assert.equal(summary.config.pattern, 'quina')
  assert.equal(summary.winners[0].pattern, 'quina')

  const full = {
    ...old,
    config: { maxNumber: 75, winMode: 'both', pattern: 'full', columnSize: 15 },
    winners: [{ ...old.winners[0], pattern: 'full', lines: [] }],
  }
  const normalizedFull = game.normalizeArchived(full)
  assert.equal(normalizedFull.config.pattern, 'full')
  assert.equal(normalizedFull.winners[0].pattern, 'full')
  assert.deepEqual(normalizedFull.winners[0].lines, [])
  // Registro antigo ganha campos de jogo derivados.
  assert.equal(normalized.startedAt, '2026-12-19T10:00:00.000Z')
  assert.equal(normalized.roomId, 'hist1')
  assert.equal(normalized.gameNumber, 1)
  assert.equal(normalized.endReason, 'reset')
})

test('título do jogo: padrão, normalização, atualização e preservação no novo jogo/histórico', () => {
  const session = game.createSession({ mode: 'cards', maxNumber: 75, title: '  Bingo   da  Confraternização  ' })
  assert.equal(session.title, 'Bingo da Confraternização')
  assert.equal(game.publicSession(session).title, 'Bingo da Confraternização')
  assert.equal(game.normalizeTitle('   '), 'Bingo')
  assert.equal(game.normalizeTitle(undefined), 'Bingo')
  assert.equal(game.normalizeTitle('x'.repeat(100)).length, 60)

  game.updateTitle(session, '  Nova   Noite ')
  assert.equal(game.publicSession(session).title, 'Nova Noite')
  game.startNewGame(session)
  assert.equal(game.publicSession(session).title, 'Nova Noite')

  const archived = game.archiveSession(session, '2026-12-20T00:00:00.000Z', 'reset')
  assert.equal(archived.title, 'Nova Noite')
  assert.equal(game.historySummary(archived).title, 'Nova Noite')
  assert.equal(game.normalizeArchived({ ...archived, title: undefined }).title, 'Bingo')
  assert.equal(game.normalizeArchived({ ...archived, title: undefined }).drawnAt.length, 0)
})

test('drawnAt registra o horário de cada pedra na ordem e é limpo no novo jogo', () => {
  const session = game.createSession({ mode: 'cards', maxNumber: 75 })
  game.joinSession(session, 'Ana')
  game.drawBall(session)
  game.drawBall(session)
  game.drawBall(session)
  const pub = game.publicSession(session)
  assert.equal(pub.drawnAt.length, 3)
  assert.ok(pub.drawnAt[0] <= pub.drawnAt[1] && pub.drawnAt[1] <= pub.drawnAt[2])
  for (const value of pub.drawnAt) assert.ok(!Number.isNaN(Date.parse(value)))

  const archived = game.archiveSession(session, '2026-12-20T00:00:00.000Z', 'reset')
  assert.deepEqual(archived.drawnAt, pub.drawnAt)
  game.startNewGame(session)
  assert.deepEqual(session.drawnAt, [])
  assert.deepEqual(game.publicSession(session).drawnAt, [])
})

test('hasGameResult só é verdadeiro depois de alguma pedra sorteada', () => {
  const cardsSession = game.createSession({ mode: 'cards', maxNumber: 75 })
  assert.equal(game.hasGameResult(cardsSession), false)
  game.drawBall(cardsSession)
  assert.equal(game.hasGameResult(cardsSession), true)
  const drawSession = game.createSession({ mode: 'draw', maxNumber: 75 })
  assert.equal(game.hasGameResult(drawSession), false)
  assert.equal(game.hasGameResult(null), false)
})

test('startNewGame mantém sala/participantes, renova cartelas e zera pedras e vencedores', () => {
  const session = makeCardsSession({ pattern: 'quina', winMode: 'horizontal' })
  const biaCard = [
    6, 21, 36, 51, 66,
    7, 22, 37, 52, 67,
    8, 23, null, 53, 68,
    9, 24, 38, 54, 69,
    10, 25, 39, 55, 70,
  ]
  session.participants.push({
    id: 'p2',
    name: 'Bia',
    joinedAt: new Date().toISOString(),
    card: { id: 'c2', numbers: biaCard },
  })
  for (const n of [1, 16, 31, 46, 61]) drawExact(session, n)
  assert.equal(session.winners.length, 1)
  assert.equal(session.winners[0].participantName, 'Ana')

  const roomIdBefore = session.id
  const oldGameId = game.gameIdOf(session)
  const beforeParticipants = session.participants.map((p) => ({
    id: p.id,
    name: p.name,
    joinedAt: p.joinedAt,
    cardId: p.card.id,
    signature: p.card.numbers.join('-'),
  }))
  const oldCards = new Set(beforeParticipants.map((p) => p.signature))

  game.startNewGame(session)

  assert.equal(session.id, roomIdBefore)
  assert.equal(session.mode, 'cards')
  assert.equal(session.status, 'active')
  assert.equal(game.gameNumberOf(session), 2)
  assert.notEqual(game.gameIdOf(session), oldGameId)
  assert.deepEqual(session.drawn, [])
  assert.deepEqual(session.winners, [])
  assert.equal(session.participants.length, 2)

  const newCards = new Set()
  session.participants.forEach((p, index) => {
    assert.equal(p.id, beforeParticipants[index].id)
    assert.equal(p.name, beforeParticipants[index].name)
    assert.equal(p.joinedAt, beforeParticipants[index].joinedAt)
    assert.notEqual(p.card.id, beforeParticipants[index].cardId)
    const signature = p.card.numbers.join('-')
    assert.notEqual(signature, beforeParticipants[index].signature) // nova cartela diferente da anterior
    assert.ok(!oldCards.has(signature)) // e de nenhuma cartela do jogo anterior
    assert.ok(!newCards.has(signature)) // única entre as novas
    newCards.add(signature)
    assert.equal(p.card.numbers.length, 25)
    assert.equal(p.card.numbers[game.FREE_INDEX], null)
  })

  // A participante que já tinha vencido pode vencer de novo no novo jogo com a cartela nova.
  const ana = session.participants[0]
  let wins = 0
  for (const n of ana.card.numbers.filter((value) => value !== null)) {
    const { newWinners } = drawExact(session, n)
    wins += newWinners.length
    if (wins) {
      assert.equal(newWinners[0].participantId, ana.id)
      assert.equal(newWinners[0].cardId, ana.card.id)
      assert.equal(ana.card.id !== 'c1', true)
      break
    }
  }
  assert.equal(wins, 1)

  // No modo draw o novo jogo só zera a mesa e avança o número do jogo.
  const drawSession = game.createSession({ mode: 'draw', maxNumber: 75 })
  game.drawBall(drawSession)
  const drawGameBefore = game.gameIdOf(drawSession)
  game.startNewGame(drawSession)
  assert.deepEqual(drawSession.drawn, [])
  assert.equal(game.gameNumberOf(drawSession), 2)
  assert.notEqual(game.gameIdOf(drawSession), drawGameBefore)
  assert.equal(drawSession.code, null)
})

test('nearBingoCount conta só cartelas não vencedoras a uma casa de fechar a premiação', () => {
  const session = makeCardsSession({ winMode: 'horizontal' }) // quina horizontal
  // Segunda cartela (Bia): linha 0 [6,21,36,51,65] fecha com 65.
  const biaCard = [
    6, 21, 36, 51, 65,
    7, 22, 37, 52, 66,
    8, 23, null, 53, 67,
    9, 24, 38, 54, 68,
    10, 25, 39, 55, 69,
  ]
  // Terceira cartela (Caio): longe de fechar (só 2 marcadas na linha 0).
  const caioCard = [
    11, 26, 40, 56, 70,
    12, 27, 41, 57, 71,
    13, 28, null, 58, 72,
    14, 29, 43, 59, 73,
    15, 30, 44, 60, 74,
  ]
  session.participants.push(
    { id: 'p2', name: 'Bia', joinedAt: new Date().toISOString(), card: { id: 'c2', numbers: biaCard } },
    { id: 'p3', name: 'Caio', joinedAt: new Date().toISOString(), card: { id: 'c3', numbers: caioCard } },
  )
  // Ana: linha 2 [3,18,coringa,48,63] com 4 marcadas (falta 63).
  // Bia: linha 0 [6,21,36,51,65] com 4 marcadas (falta 65).
  // Caio: linha 0 [11,26,40,56,70] com 2 marcadas.
  for (const n of [3, 18, 48, 6, 21, 36, 51, 11, 26]) {
    assert.equal(drawExact(session, n).newWinners.length, 0)
  }
  assert.equal(game.nearBingoCount(session), 2)
  assert.deepEqual(
    game.publicSession(session).participants.map((p) => [p.name, p.status]),
    [
      ['Ana', 'near'],
      ['Bia', 'near'],
      ['Caio', 'playing'],
    ],
  )

  // 65 fecha a linha 0 da Bia: ela vira vencedora e sai da contagem; Ana continua a 1 pedra.
  const { newWinners } = drawExact(session, 65)
  assert.equal(newWinners.length, 1)
  assert.equal(newWinners[0].participantName, 'Bia')
  assert.deepEqual(newWinners[0].lines, [{ type: 'horizontal', index: 0 }])
  assert.equal(game.nearBingoCount(session), 1)
  assert.equal(game.publicSession(session).participants.find((p) => p.name === 'Bia').status, 'won')

  // Na direção vertical, as marcações atuais não deixam ninguém a 1 casa de fechar.
  session.config.winMode = 'vertical'
  assert.equal(game.nearBingoCount(session), 0)
})

test('publicSession não vaza participantId, cartelas nem cardNumbers', () => {
  const session = makeCardsSession({ winMode: 'horizontal' })
  const joined = game.joinSession(session, 'Bia')
  drawExact(session, 3)
  drawExact(session, 18)
  drawExact(session, 48)
  drawExact(session, 63)
  const pub = game.publicSession(session)
  const serialized = JSON.stringify(pub)
  assert.ok(!serialized.includes('participantId'))
  assert.ok(!serialized.includes('cardNumbers'))
  assert.ok(!serialized.includes('"numbers"'))
  assert.ok(!serialized.includes('"p1"'))
  assert.ok(!serialized.includes(joined.id))
  assert.ok(!serialized.includes('31,46,61'))
  assert.equal(pub.mode, 'cards')
  assert.equal(pub.config.columnSize, 15)
  assert.equal(pub.stats.drawnCount, 4)
  assert.equal(pub.stats.remaining, 71)
  assert.equal(pub.stats.participantsCount, 2)
  assert.equal(pub.stats.cardsCount, 2)
  assert.equal(pub.stats.winnersCount, 1)
  assert.equal(pub.winners.length, 1)
  assert.deepEqual(Object.keys(pub.winners[0]).sort(), ['at', 'ballLetter', 'ballNumber', 'cardId', 'lines', 'participantName', 'pattern', 'stage'])
  assert.equal(pub.winners[0].stage, 'primary')
  assert.equal(pub.stage, 'primary')
  assert.equal(pub.config.winnersTarget, 1)
  assert.equal(pub.config.continueToFull, false)
  assert.equal(pub.stats.stageWinnersCount, 1)
  assert.equal(pub.stats.stageComplete, true)
  assert.equal(pub.stats.canAdvanceStage, false)
  assert.equal(pub.config.pattern, 'quina')
  assert.equal(pub.winners[0].pattern, 'quina')
  assert.equal(pub.participants.find((p) => p.name === 'Ana').status, 'won')
  assert.equal(pub.participants.find((p) => p.name === 'Bia').status, 'playing')
  assert.equal(game.publicSession(null), null)
})

test('participantPayload devolve a cartela somente do próprio participante', () => {
  const session = makeCardsSession()
  const payload = game.participantPayload(session, session.participants[0])
  assert.equal(payload.participant.name, 'Ana')
  assert.equal(payload.cardId, 'c1')
  assert.deepEqual(payload.numbers, testCardNumbers())
  assert.equal(payload.code, 'ABC234')
  assert.equal(payload.session.id, session.id)
  assert.ok(!JSON.stringify(payload).includes(session.participants[0].id))
})

test('archiveSession e historySummary não guardam tokens e preservam cartela vencedora', () => {
  const session = makeCardsSession({ winMode: 'horizontal' })
  session.participants.push({
    id: 'p2',
    name: 'Bia',
    joinedAt: new Date().toISOString(),
    card: { id: 'c2', numbers: game.generateCard(75) },
  })
  drawExact(session, 3)
  drawExact(session, 18)
  drawExact(session, 48)
  drawExact(session, 63)
  const archived = game.archiveSession(session, '2026-12-19T12:00:00.000Z')
  assert.equal(archived.id, session.gameId)
  assert.equal(archived.roomId, session.id)
  assert.equal(archived.gameNumber, 1)
  assert.equal(archived.startedAt, session.gameStartedAt)
  assert.equal(archived.endReason, 'reset')
  assert.equal(archived.endedAt, '2026-12-19T12:00:00.000Z')
  assert.deepEqual(archived.drawn, [3, 18, 48, 63])
  assert.equal(archived.winners.length, 1)
  assert.deepEqual(archived.winners[0].cardNumbers, testCardNumbers())
  const archivedJson = JSON.stringify(archived)
  assert.ok(!archivedJson.includes('"id":"p1"'))
  assert.ok(!archivedJson.includes('"id":"p2"'))
  assert.ok(!archivedJson.includes('participantId'))
  assert.ok(!archivedJson.includes('"numbers"'))
  const summary = game.historySummary(archived)
  assert.equal(summary.stats.winnersCount, 1)
  assert.deepEqual(summary.participants, ['Ana', 'Bia'])
  assert.ok(!JSON.stringify(summary).includes('cardNumbers'))
})

test('store persiste atomicamente, recarrega, limita histórico e recupera arquivo corrompido', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bingo-store-'))
  const file = path.join(dir, 'state.json')
  const store = createStore(file)
  assert.equal(store.getCurrent(), null)
  const session = game.createSession({ mode: 'cards', maxNumber: 75 })
  store.setCurrent(session)
  store.save()
  assert.ok(fs.existsSync(file))
  assert.ok(!fs.existsSync(`${file}.tmp`))

  const reloaded = createStore(file)
  assert.equal(reloaded.getCurrent().id, session.id)
  assert.equal(reloaded.getCurrent().code, session.code)

  // 105 arquivamentos: histórico fica em 100 com o mais recente no topo.
  for (let i = 0; i < 105; i++) {
    reloaded.setCurrent(game.createSession({ mode: 'draw', maxNumber: 75 }))
    reloaded.archiveCurrent({ id: `h${i}`, winners: [], participants: [] })
  }
  reloaded.save()
  assert.equal(reloaded.getState().current, null)
  assert.equal(reloaded.getState().history.length, 100)
  assert.equal(reloaded.getState().history[0].id, 'h104')

  // Corrompido: não derruba, cria backup e começa vazio.
  fs.writeFileSync(file, '{ isso não é json', 'utf8')
  const recovered = createStore(file)
  assert.equal(recovered.getCurrent(), null)
  assert.deepEqual(recovered.getState().history, [])
  const backups = fs.readdirSync(dir).filter((name) => name.startsWith('state.json.corrupt-'))
  assert.equal(backups.length, 1)
  fs.rmSync(dir, { recursive: true, force: true })
})

test('detecção de IP LAN prefere adaptador físico/faixa privada e rebaixa virtuais', () => {
  assert.ok(scoreAddress('Wi-Fi', '192.168.0.10') > scoreAddress('vEthernet (WSL)', '172.20.0.1'))
  const fake = {
    'Loopback Pseudo-Interface 1': [{ address: '127.0.0.1', family: 'IPv4', internal: true }],
    'vEthernet (WSL (Hyper-V firewall))': [{ address: '172.24.112.1', family: 'IPv4', internal: false }],
    'VirtualBox Host-Only Network': [{ address: '192.168.56.1', family: 'IPv4', internal: false }],
    'Ethernet': [
      { address: '169.254.10.20', family: 'IPv4', internal: false },
      { address: 'fe80::1', family: 'IPv6', internal: false },
    ],
    'Wi-Fi': [{ address: '192.168.15.42', family: 'IPv4', internal: false }],
  }
  const found = getLanAddresses(fake)
  assert.equal(found[0].address, '192.168.15.42')
  assert.equal(found[0].interface, 'Wi-Fi')
  assert.equal(found[0].preferred, true)
  assert.ok(!found.some((a) => a.address === '169.254.10.20'))
  assert.ok(!found.some((a) => a.address === '127.0.0.1'))
  assert.ok(found.indexOf(found.find((a) => a.address === '192.168.56.1')) > 0)
  // Para a UI, havendo adaptador físico, os virtuais ficam de fora.
  assert.deepEqual(publicAddresses(fake), [{ address: '192.168.15.42', interface: 'Wi-Fi', preferred: true }])
  // Sem adaptador físico, mostra o que houver (ex.: só VPN/WSL ativa).
  const onlyVirtual = { 'vEthernet (WSL)': [{ address: '172.24.112.1', family: 'IPv4', internal: false }] }
  assert.deepEqual(publicAddresses(onlyVirtual), [{ address: '172.24.112.1', interface: 'vEthernet (WSL)', preferred: true }])
})
