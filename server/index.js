#!/usr/bin/env node
// Servidor HTTP do Bingo LAN: API, SSE, estáticos e IP da rede. Só módulos nativos do Node.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { spawn } from 'node:child_process'
import { createStore } from './store.js'
import { DIST_DIR, IS_PACKAGED } from './paths.js'
import { getLanAddresses, publicAddresses } from './network.js'
import * as game from './game.js'

const PREFERRED_PORT = Number(process.env.PORT) || 3000
const HOST = process.env.HOST || '0.0.0.0'
// No BingoLAN.exe o navegador abre por padrão (atalho do Windows); --no-open desliga.
const OPEN_BROWSER = process.argv.includes('--open') || (IS_PACKAGED && !process.argv.includes('--no-open'))
const MAX_PORT_TRIES = 20
let currentPort = PREFERRED_PORT

if (IS_PACKAGED) process.title = 'Bingo LAN'

const store = createStore()
const sseClients = new Set()

// ---------- utilidades HTTP ----------

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  })
  res.end(body)
}

function sendError(res, err) {
  if (err instanceof game.GameError) {
    return sendJson(res, err.status, { error: { code: err.code, message: err.message } })
  }
  console.error('[erro]', err)
  return sendJson(res, 500, { error: { code: 'INTERNAL_ERROR', message: 'Erro interno do servidor.' } })
}

function readJson(req, limit = 16384) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    let failed = false
    req.on('data', (chunk) => {
      if (failed) return
      size += chunk.length
      if (size > limit) {
        failed = true
        reject(new game.GameError('PAYLOAD_TOO_LARGE', 'Requisição muito grande.', 413))
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (failed) return
      if (!chunks.length) return resolve({})
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        resolve(parsed && typeof parsed === 'object' ? parsed : {})
      } catch {
        reject(new game.GameError('INVALID_JSON', 'JSON inválido.', 400))
      }
    })
    req.on('error', reject)
  })
}

// ---------- estado e SSE ----------

function publicState() {
  return game.publicSession(store.getCurrent())
}

function broadcast(event, data) {
  for (const res of sseClients) {
    try {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
    } catch {
      sseClients.delete(res)
    }
  }
}

function broadcastState() {
  broadcast('state', { session: publicState() })
}

function openSse(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  })
  res.flushHeaders?.()
  res.write('retry: 2000\n\n')
  res.write(`event: state\ndata: ${JSON.stringify({ session: publicState() })}\n\n`)
  sseClients.add(res)
  req.on('close', () => {
    sseClients.delete(res)
  })
}

setInterval(() => {
  for (const res of sseClients) {
    try {
      res.write(': ping\n\n')
    } catch {
      sseClients.delete(res)
    }
  }
}, 15000).unref()

function allKnownCodes(state) {
  const codes = new Set()
  if (state.current?.code) codes.add(state.current.code)
  for (const item of state.history) if (item.code) codes.add(item.code)
  return codes
}

// Arquiva o jogo ativo no histórico (se houve resultado), sem salvar.
// Jogos sem nenhuma pedra sorteada não poluem o histórico.
function archiveActive(state, endReason = 'reset') {
  const current = state.current
  if (!current) return
  if (game.hasGameResult(current)) {
    store.archiveCurrent(game.archiveSession(current, undefined, endReason))
  } else {
    store.setCurrent(null)
  }
}

function newSessionFromConfig(state, input, endReason = 'new_session') {
  const session = game.createSession(input, { existingCodes: allKnownCodes(state) })
  archiveActive(state, endReason)
  store.setCurrent(session)
  store.save()
  return session
}

// ---------- API ----------

async function handleApi(req, res, url) {
  const method = req.method || 'GET'
  const pathname = url.pathname

  if (method === 'GET' && pathname === '/api/health') {
    return sendJson(res, 200, { ok: true, app: 'bingo-lan' })
  }

  if (method === 'GET' && pathname === '/api/network') {
    return sendJson(res, 200, {
      port: currentPort,
      hostname: os.hostname(),
      addresses: publicAddresses(),
    })
  }

  if (method === 'GET' && pathname === '/api/session') {
    return sendJson(res, 200, { session: publicState() })
  }

  if (method === 'GET' && pathname === '/api/events') {
    return openSse(req, res)
  }

  if (method === 'POST' && pathname === '/api/sessions') {
    const body = await readJson(req)
    const session = newSessionFromConfig(
      store.getState(),
      {
        mode: body.mode,
        maxNumber: body.maxNumber ?? 75,
        title: body.title,
        winMode: body.winMode,
        pattern: body.pattern,
        winnersTarget: body.winnersTarget,
        continueToFull: body.continueToFull,
        fullWinnersTarget: body.fullWinnersTarget,
      },
      'new_session',
    )
    broadcastState()
    return sendJson(res, 201, { session: publicState() })
  }

  if (method === 'POST' && pathname === '/api/session/draw') {
    const session = store.getCurrent()
    const { ball, newWinners } = game.drawBall(session)
    store.save()
    const publicWinners = newWinners.map((winner) => game.publicWinner(winner, game.patternOf(session.config)))
    const snapshot = publicState()
    broadcast('draw', { session: snapshot, ball, newWinners: publicWinners })
    return sendJson(res, 200, { session: snapshot, ball, newWinners: publicWinners })
  }

  if (method === 'POST' && pathname === '/api/session/reset') {
    const state = store.getState()
    const current = state.current
    if (!current) throw new game.GameError('NO_ACTIVE_SESSION', 'Nenhum bingo em andamento para recomeçar.', 404)
    const session = newSessionFromConfig(
      state,
      {
        mode: current.mode,
        maxNumber: current.config.maxNumber,
        title: current.title,
        winMode: current.config.winMode,
        pattern: current.config.pattern,
        winnersTarget: current.config.winnersTarget,
        continueToFull: current.config.continueToFull,
        fullWinnersTarget: current.config.fullWinnersTarget,
      },
      'reset',
    )
    broadcastState()
    return sendJson(res, 200, { session: publicState(session) })
  }

  // Novo jogo na mesma sala: arquiva o jogo atual (se houve sorteio), mantém código/config,
  // preserva os participantes e distribui cartelas novas automaticamente.
  if (method === 'POST' && pathname === '/api/session/new-game') {
    const state = store.getState()
    const current = state.current
    if (!current) throw new game.GameError('NO_ACTIVE_SESSION', 'Nenhum bingo em andamento para iniciar outro jogo.', 404)
    if (game.hasGameResult(current)) {
      store.archiveCurrent(game.archiveSession(current, undefined, 'new_game'))
      game.startNewGame(current)
      store.setCurrent(current)
    } else {
      game.startNewGame(current)
    }
    store.save()
    broadcastState()
    return sendJson(res, 200, { session: publicState() })
  }

  // Avança para a etapa final de cartela cheia, mantendo as mesmas cartelas e pedras sorteadas.
  if (method === 'POST' && pathname === '/api/session/advance-stage') {
    const current = store.getCurrent()
    if (!current) throw new game.GameError('NO_ACTIVE_SESSION', 'Nenhum bingo em andamento para continuar.', 404)
    const { newWinners } = game.advanceStage(current)
    store.save()
    broadcastState()
    return sendJson(res, 200, {
      session: publicState(),
      newWinners: newWinners.map((winner) => game.publicWinner(winner, game.patternOf(current.config))),
    })
  }

  // Título do evento (editável pelo operador, sincronizado via SSE).
  if (method === 'POST' && pathname === '/api/session/title') {
    const current = store.getCurrent()
    if (!current) throw new game.GameError('NO_ACTIVE_SESSION', 'Nenhum bingo em andamento.', 404)
    const body = await readJson(req)
    game.updateTitle(current, body.title)
    store.save()
    broadcastState()
    return sendJson(res, 200, { session: publicState() })
  }

  if (method === 'POST' && pathname === '/api/session/join') {
    const body = await readJson(req)
    const session = store.getCurrent()
    const code = String(body.code ?? '').trim().toUpperCase()
    if (!session || session.mode !== 'cards' || !session.code || session.code !== code) {
      throw new game.GameError('CODE_NOT_FOUND', 'Código não encontrado ou bingo encerrado. Confira o código na tela do operador.', 404)
    }
    // Em um jogo já iniciado, quem entra recebe cartela nova; participantId válido devolve a cartela atual.
    const participant = game.joinSession(session, body.name, {
      participantId: typeof body.participantId === 'string' ? body.participantId : undefined,
    })
    store.save()
    const payload = game.participantPayload(session, participant)
    broadcastState()
    // participantId é a credencial do dispositivo e só é devolvido aqui (join).
    return sendJson(res, 200, { participantId: participant.id, ...payload })
  }

  const participantMatch = pathname.match(/^\/api\/participants\/([^/]+)$/)
  if (method === 'GET' && participantMatch) {
    const session = store.getCurrent()
    const participant = game.findParticipant(session, decodeURIComponent(participantMatch[1]))
    if (!participant) {
      throw new game.GameError('PARTICIPANT_NOT_FOUND', 'Cartela não encontrada. A rodada pode ter sido encerrada ou reiniciada.', 404)
    }
    return sendJson(res, 200, game.participantPayload(session, participant))
  }

  if (method === 'GET' && pathname === '/api/history') {
    return sendJson(res, 200, { sessions: store.getState().history.map(game.historySummary) })
  }

  const historyMatch = pathname.match(/^\/api\/history\/([^/]+)$/)
  if (method === 'GET' && historyMatch) {
    const item = store.getState().history.find((h) => h.id === decodeURIComponent(historyMatch[1]))
    if (!item) throw new game.GameError('HISTORY_NOT_FOUND', 'Registro de histórico não encontrado.', 404)
    return sendJson(res, 200, { session: game.normalizeArchived(item) })
  }

  throw new game.GameError('NOT_FOUND', 'Rota não encontrada.', 404)
}

// ---------- estáticos (front compilado em dist/) ----------

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
}

function serveFile(res, filePath, cacheControl) {
  let stat
  try {
    stat = fs.statSync(filePath)
  } catch {
    return false
  }
  if (!stat.isFile()) return false
  const ext = path.extname(filePath).toLowerCase()
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': stat.size,
    'Cache-Control': cacheControl,
  })
  fs.createReadStream(filePath).pipe(res)
  return true
}

function serveStatic(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' })
    return res.end('Método não permitido')
  }

  const indexFile = path.join(DIST_DIR, 'index.html')
  if (!fs.existsSync(indexFile)) {
    res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' })
    return res.end('Frontend ainda não compilado. Rode "npm run build" ou use "npm run dev" (Vite na porta 5173).')
  }

  let pathname
  try {
    pathname = decodeURIComponent(url.pathname)
  } catch {
    pathname = '/'
  }

  // Resolve dentro de dist/ e bloqueia path traversal.
  const relative = pathname.replace(/^\/+/, '')
  const filePath = path.resolve(DIST_DIR, relative)
  if (filePath !== DIST_DIR && !filePath.startsWith(DIST_DIR + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
    return res.end('Acesso negado')
  }

  const isAsset = pathname.startsWith('/assets/')
  const cache = isAsset ? 'public, max-age=31536000, immutable' : 'no-cache'
  if (relative && serveFile(res, filePath, cache)) return

  // Rotas da SPA (/operador, /entrar/ABC123, /cartela, /historico) caem no index.html.
  if (path.extname(pathname) && !req.headers.accept?.includes('text/html')) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    return res.end('Arquivo não encontrado')
  }
  return serveFile(res, indexFile, 'no-cache')
}

// ---------- servidor ----------

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`)
  try {
    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url)
    } else {
      serveStatic(req, res, url)
    }
  } catch (err) {
    if (res.headersSent) {
      try {
        res.end()
      } catch {
        /* conexão já fechada */
      }
      return
    }
    sendError(res, err)
  }
})

function openBrowser(url) {
  try {
    if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref()
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref()
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref()
    }
  } catch (err) {
    console.warn('Não foi possível abrir o navegador automaticamente:', err.message)
  }
}

async function isBingoRunning(port) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(1500) })
    const body = await response.json()
    return body?.app === 'bingo-lan'
  } catch {
    return false
  }
}

// No executável a janela fecharia na hora; espera Enter para dar tempo de ler o erro.
function fatal(message) {
  console.error(message)
  if (!IS_PACKAGED || !process.stdin.isTTY) process.exit(1)
  console.error('Pressione Enter para fechar.')
  process.stdin.resume()
  process.stdin.once('data', () => process.exit(1))
}

// Sobe na porta preferida; se estiver ocupada, tenta as seguintes (3001, 3002...).
function listenWithFallback(port, attempt = 0) {
  const onError = (err) => {
    server.removeListener('listening', onListening)
    if (err.code === 'EADDRINUSE' && attempt < MAX_PORT_TRIES) {
      if (IS_PACKAGED && attempt === 0) {
        // Atalho clicado de novo: se o Bingo LAN já está aberto, só mostra o painel.
        isBingoRunning(port).then((running) => {
          if (!running) return tryNextPort()
          console.log(`O Bingo LAN já está aberto em http://localhost:${port}.`)
          if (OPEN_BROWSER) openBrowser(`http://localhost:${port}`)
          setTimeout(() => process.exit(0), 1500)
        })
        return
      }
      return tryNextPort()
    }
    if (err.code === 'EADDRINUSE') {
      fatal(`Não encontrei porta livre entre ${PREFERRED_PORT} e ${port}. Inicie com outra porta (ex.: PORT=4000).`)
    } else {
      fatal(`Falha ao iniciar o servidor: ${err.message}`)
    }
  }
  const tryNextPort = () => {
    console.warn(`A porta ${port} já está em uso; tentando a ${port + 1}...`)
    listenWithFallback(port + 1, attempt + 1)
  }
  const onListening = () => {
    server.removeListener('error', onError)
    currentPort = port
    onServerListening()
  }
  server.once('error', onError)
  server.once('listening', onListening)
  server.listen(port, HOST)
}

function onServerListening() {
  const port = currentPort
  const local = `http://localhost:${port}`
  const lan = publicAddresses().map(({ address, interface: name }) => ({ address, name }))
  console.log('')
  console.log('Bingo LAN no ar!')
  console.log(`  Neste PC:      ${local}`)
  if (lan.length) {
    console.log(`  Na rede (LAN): http://${lan[0].address}:${port}  (${lan[0].name})`)
    for (const extra of lan.slice(1)) {
      console.log(`                 http://${extra.address}:${port}  (${extra.name})`)
    }
  } else {
    console.log('  Na rede (LAN): nenhum IPv4 local detectado — conecte o PC ao Wi-Fi ou à Ethernet.')
  }
  console.log('')
  if (IS_PACKAGED) {
    console.log('Celulares não conectam? Use o mesmo Wi-Fi e deixe a rede como Privada no Windows')
    console.log('(Configurações > Rede e Internet > propriedades da rede).')
    console.log('')
  }
  console.log('Deixe esta janela aberta durante o bingo. Feche-a (ou Ctrl+C) para encerrar.')
  if (OPEN_BROWSER) openBrowser(local)
}

listenWithFallback(PREFERRED_PORT)

function shutdown() {
  for (const res of sseClients) {
    try {
      res.end()
    } catch {
      /* ignore */
    }
  }
  sseClients.clear()
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(0), 1000).unref()
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
