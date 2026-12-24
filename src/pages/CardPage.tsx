import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import {
  AlertTriangle,
  CheckCircle2,
  CircleSlash,
  KeyRound,
  Loader2,
  LogOut,
  Sparkles,
  Star,
  Target,
  Trophy,
} from 'lucide-react'
import { Ball } from '../components/Ball'
import { ConfettiBurst } from '../components/ConfettiBurst'
import { Layout } from '../components/Layout'
import { ApiError, api } from '../lib/api'
import {
  COLUMN_STYLES,
  FREE_INDEX,
  LETTERS,
  NEAR_GOALS,
  PATTERN_HINTS,
  PATTERN_LABELS,
  WIN_MODE_HINTS,
  WIN_MODE_LABELS,
  computeCardProgress,
  describeWin,
  effectiveStagePattern,
  hasTwoStages,
  letterFor,
  normalizePattern,
  winningCellIndices,
} from '../lib/bingo'
import { clearParticipant, loadParticipant, saveParticipant } from '../lib/storage'
import type { LineRef, ParticipantResponse, PublicSession } from '../lib/types'
import { useBingoAnnouncement } from '../lib/useBingoAnnouncement'
import { useLiveSession } from '../lib/useLiveSession'

type ScreenStatus = 'loading' | 'ready' | 'missing' | 'ended' | 'error'

function MessageCard({
  icon,
  tone,
  title,
  children,
  actions,
}: {
  icon: ReactNode
  tone: 'slate' | 'amber' | 'red'
  title: string
  children: ReactNode
  actions: ReactNode
}) {
  const toneClass =
    tone === 'amber'
      ? 'border-amber-300/25 bg-amber-300/10 text-amber-800'
      : tone === 'red'
        ? 'border-red-400/25 bg-red-500/10 text-red-800'
        : 'border-slate-300/10 bg-slate-900/[0.05] text-amber-800'
  return (
    <Layout>
      <div className="mx-auto flex min-h-[55vh] w-full max-w-[420px] flex-col items-center justify-center">
        <div className="card-gold w-full rounded-2xl p-6 text-center">
          <span className={`mx-auto flex h-11 w-11 items-center justify-center rounded-2xl border ${toneClass}`}>
            {icon}
          </span>
          <h1 className="mt-3.5 text-lg font-bold text-slate-900">{title}</h1>
          <div className="mt-1.5 text-sm leading-relaxed text-slate-700">{children}</div>
          <div className="mt-5 flex flex-col justify-center gap-2 sm:flex-row">{actions}</div>
        </div>
      </div>
    </Layout>
  )
}

export function CardPage() {
  const navigate = useNavigate()
  const { session: liveSession } = useLiveSession()
  const celebration = useBingoAnnouncement(liveSession?.winners.length)
  const [stored] = useState(() => loadParticipant())
  const [data, setData] = useState<ParticipantResponse | null>(null)
  const [status, setStatus] = useState<ScreenStatus>(stored ? 'loading' : 'missing')
  const [errorMessage, setErrorMessage] = useState('')
  const [reloadTick, setReloadTick] = useState(0)
  const [gameNotice, setGameNotice] = useState<number | null>(null)

  useEffect(() => {
    if (!stored) return
    let alive = true
    setStatus('loading')
    setErrorMessage('')
    api
      .getParticipant(stored.id)
      .then((res) => {
        if (!alive) return
        setData(res)
        saveParticipant({ code: res.code, id: stored.id, name: res.participant.name })
        setStatus('ready')
      })
      .catch((err: unknown) => {
        if (!alive) return
        if (err instanceof ApiError && err.code === 'PARTICIPANT_NOT_FOUND') {
          clearParticipant()
          setStatus('ended')
          return
        }
        setErrorMessage(err instanceof Error ? err.message : 'Não foi possível carregar sua cartela.')
        setStatus('error')
      })
    return () => {
      alive = false
    }
  }, [stored, reloadTick])

  // A sessão ao vivo é a mesma da cartela? Se o operador recomeçou, a sala mudou de id.
  const liveMismatch =
    status === 'ready' &&
    data !== null &&
    liveSession !== undefined &&
    (liveSession === null || liveSession.id !== data.session.id)

  useEffect(() => {
    if (liveMismatch) {
      clearParticipant()
      setStatus('ended')
    }
  }, [liveMismatch])

  const liveSessionId = liveSession?.id ?? null
  const liveGameId = liveSession?.gameId ?? null

  // Novo jogo na mesma sala: o participante continua com o mesmo participantId
  // e recebe a nova cartela automaticamente, sem ler o QR code de novo.
  useEffect(() => {
    if (!stored || !data) return
    if (liveSessionId === null || liveGameId === null) return
    if (liveSessionId !== data.session.id) return
    if (liveGameId === data.gameId) return
    let alive = true
    setStatus('loading')
    setErrorMessage('')
    setGameNotice(null)
    api
      .getParticipant(stored.id)
      .then((res) => {
        if (!alive) return
        setData(res)
        saveParticipant({ code: res.code, id: stored.id, name: res.participant.name })
        setGameNotice(res.gameNumber)
        setStatus('ready')
      })
      .catch((err: unknown) => {
        if (!alive) return
        if (err instanceof ApiError && err.code === 'PARTICIPANT_NOT_FOUND') {
          clearParticipant()
          setStatus('ended')
          return
        }
        setErrorMessage(
          err instanceof Error ? err.message : 'Não foi possível carregar sua nova cartela.',
        )
        setStatus('error')
      })
    return () => {
      alive = false
    }
  }, [stored, data, liveSessionId, liveGameId])

  useEffect(() => {
    if (gameNotice === null) return
    const timer = window.setTimeout(() => setGameNotice(null), 5000)
    return () => window.clearTimeout(timer)
  }, [gameNotice])

  function handleLeave() {
    clearParticipant()
    navigate('/')
  }

  if (status === 'ended' || liveMismatch) {
    return (
      <MessageCard
        icon={<CircleSlash size={20} />}
        tone="amber"
        title="Esta rodada foi encerrada"
        actions={
          <>
            <Link to="/entrar" className="btn btn-primary h-10">
              Entrar novamente
            </Link>
            <Link to="/" className="btn btn-outline h-10">
              Voltar ao início
            </Link>
          </>
        }
      >
        <p>
          O operador recomeçou o bingo ou a sala não está mais ativa. Entre novamente com o novo
          código para receber outra cartela.
        </p>
      </MessageCard>
    )
  }

  if (status === 'missing') {
    return (
      <MessageCard
        icon={<KeyRound size={20} />}
        tone="slate"
        title="Você ainda não entrou em um bingo"
        actions={
          <>
            <Link to="/entrar" className="btn btn-primary h-10">
              Entrar com código
            </Link>
            <Link to="/" className="btn btn-outline h-10">
              Voltar ao início
            </Link>
          </>
        }
      >
        <p>
          Peça o código ou o QR code ao operador e informe seu nome para receber sua cartela
          digital.
        </p>
      </MessageCard>
    )
  }

  if (status === 'error') {
    return (
      <MessageCard
        icon={<AlertTriangle size={20} />}
        tone="red"
        title="Não foi possível carregar sua cartela"
        actions={
          <>
            <button
              type="button"
              className="btn btn-primary h-10"
              onClick={() => setReloadTick((t) => t + 1)}
            >
              Tentar novamente
            </button>
            <Link to="/" className="btn btn-outline h-10">
              Voltar ao início
            </Link>
          </>
        }
      >
        <p>{errorMessage}</p>
      </MessageCard>
    )
  }

  if (status === 'loading' || !data) {
    return (
      <Layout>
        <div className="flex min-h-[45vh] flex-col items-center justify-center gap-3 text-slate-700">
          <Loader2 size={22} className="animate-spin text-amber-800" />
          <p className="text-sm font-medium">Carregando sua cartela...</p>
        </div>
      </Layout>
    )
  }

  // Mescla o estado ao vivo (mesma sessão) com a cartela recebida no carregamento.
  const session: PublicSession =
    liveSession && liveSession.id === data.session.id ? liveSession : data.session
  const { config, drawn, stats } = session
  const stage = session.stage ?? 'primary'
  const currentPattern = effectiveStagePattern(config, stage)
  const isFullStage = currentPattern === 'full'
  const twoStages = hasTwoStages(config)
  const progress = computeCardProgress(data.numbers, drawn, config.winMode, currentPattern)
  const myWins = session.winners.filter((winner) => winner.cardId === data.cardId)
  const myStageWin = myWins.find((winner) => (winner.stage ?? 'primary') === stage) ?? null
  const previousWins = myWins.filter((winner) => (winner.stage ?? 'primary') !== stage)
  const previousWin = previousWins.length ? previousWins[previousWins.length - 1] : null
  const stageWinList = session.winners.filter((winner) => (winner.stage ?? 'primary') === stage)
  const latestStageWinner = stageWinList.length ? stageWinList[stageWinList.length - 1] : null
  const winPattern = myStageWin ? normalizePattern(myStageWin.pattern) : currentPattern
  const fullWin = myStageWin !== null && winPattern === 'full'
  const winningLines: LineRef[] =
    myStageWin && winPattern !== 'full'
      ? myStageWin.lines
      : currentPattern !== 'full'
        ? progress.completeLines
        : []
  const winningCells = winningCellIndices(winningLines)
  const isNear = !myStageWin && progress.near
  const lastNumber = drawn.length ? drawn[drawn.length - 1] : null
  const name = data.participant.name
  const maxNumber = config.maxNumber

  return (
    <Layout>
      <ConfettiBurst key={celebration} burstKey={celebration} />
      <div className="mx-auto w-full max-w-[460px]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="chip chip-dark text-slate-700">
              Sala{' '}
              <span className="font-mono font-black tracking-[0.14em] text-amber-800">
                {data.code}
              </span>
            </span>
            <span className="chip chip-dark">Jogo {session.gameNumber}</span>
            {twoStages && (
              <span className="chip chip-gold">
                Etapa {stage === 'full' ? '2' : '1'}/2
              </span>
            )}
            <span
              className="chip chip-gold"
              title={
                isFullStage
                  ? PATTERN_HINTS.full
                  : `${PATTERN_HINTS[currentPattern]} ${WIN_MODE_HINTS[config.winMode]}`
              }
            >
              {isFullStage
                ? PATTERN_LABELS.full
                : `${PATTERN_LABELS[currentPattern]} · ${WIN_MODE_LABELS[config.winMode]}`}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-ghost h-8 shrink-0 px-2.5 text-xs"
            onClick={handleLeave}
          >
            <LogOut size={14} />
            Sair
          </button>
        </div>

        <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-800/80">
          {session.title}
        </p>
        <div className="mt-0.5 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-700">
              Cartela de
            </p>
            <h1 className="break-words text-2xl font-black leading-tight tracking-tight text-slate-900 sm:text-3xl">
              {name}
            </h1>
          </div>
          {myStageWin ? (
            <span className="chip shrink-0 border border-amber-300/40 bg-amber-300/15 text-amber-800">
              <Trophy size={12} />
              Bingo!
            </span>
          ) : isNear ? (
            <span className="chip shrink-0 border border-orange-400/35 bg-orange-400/10 text-orange-200">
              <Target size={12} />
              A 1 número
            </span>
          ) : (
            <span className="chip shrink-0 border border-emerald-400/25 bg-emerald-400/10 text-emerald-800">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Jogando
            </span>
          )}
        </div>

        {/* Última pedra + contagem */}
        <div className="mt-3.5 flex items-center justify-between gap-3 rounded-2xl border border-amber-300/15 bg-slate-900/[0.04] px-3.5 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
          {lastNumber !== null ? (
            <div className="flex items-center gap-3">
              <motion.div
                key={lastNumber}
                initial={{ scale: 0.5, rotate: -22, opacity: 0 }}
                animate={{ scale: 1, rotate: 0, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 320, damping: 18 }}
              >
                <Ball number={lastNumber} maxNumber={maxNumber} size="md" />
              </motion.div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-700">
                  Última pedra
                </p>
                <p className="text-sm font-bold text-slate-900">
                  {letterFor(lastNumber, maxNumber)} · {lastNumber}
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2.5 py-0.5">
              <span className="relative flex h-8 w-8 items-center justify-center rounded-full border border-dashed border-amber-300/35 bg-amber-300/[0.06] text-amber-800">
                <span className="h-2 w-2 animate-pulse rounded-full bg-amber-300" />
              </span>
              <p className="text-xs font-medium text-slate-700">Aguardando a primeira pedra...</p>
            </div>
          )}
          <div className="shrink-0 text-right">
            <p className="text-sm font-extrabold text-slate-900 tabular-nums">
              {stats.drawnCount}
              <span className="font-semibold text-slate-700">/{stats.totalNumbers}</span>
            </p>
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-700">
              sorteadas
            </p>
          </div>
        </div>

        {/* Avisos: novo jogo, vitória anterior, vitória da etapa ou falta 1 número */}
        {gameNotice !== null && (
          <motion.div
            key={`new-game-${gameNotice}`}
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            role="status"
            className="mt-3 flex items-center gap-2.5 rounded-2xl border border-sky-400/30 bg-sky-500/10 px-3.5 py-2.5 text-sky-800"
          >
            <Sparkles size={16} className="shrink-0 text-sky-800" />
            <p className="text-sm font-semibold">
              Novo jogo iniciado! Sua nova cartela do jogo #{gameNotice} já está valendo.
            </p>
          </motion.div>
        )}

        {previousWin && !myStageWin && (
          <motion.div
            key="previous-win-banner"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            role="status"
            className="mt-3 flex items-start gap-2.5 rounded-2xl border border-emerald-400/25 bg-emerald-400/[0.08] px-3.5 py-2.5 text-emerald-800"
          >
            <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-800" />
            <p className="text-xs font-semibold leading-relaxed sm:text-sm">
              {isFullStage ? 'BINGO! Você já garantiu ' : 'Você já garantiu '}
              {describeWin(normalizePattern(previousWin.pattern), previousWin.lines)}!
              {isFullStage ? ' Agora a disputa é pela cartela cheia.' : ''}
            </p>
          </motion.div>
        )}

        {latestStageWinner && !myStageWin && (
          <motion.div
            key={`other-winner-${latestStageWinner.cardId}-${latestStageWinner.stage ?? 'primary'}-${latestStageWinner.at}`}
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            role="status"
            className="mt-3 flex items-start gap-2.5 rounded-2xl border border-amber-300/25 bg-amber-300/[0.07] px-3.5 py-2.5 text-amber-800"
          >
            <Trophy size={16} className="mt-0.5 shrink-0 text-amber-800" />
            <p className="text-xs font-semibold leading-relaxed sm:text-sm">
              BINGO! {latestStageWinner.participantName} completou{' '}
              {describeWin(normalizePattern(latestStageWinner.pattern), latestStageWinner.lines)}.
            </p>
          </motion.div>
        )}

        {myStageWin && (
          <motion.div
            key={`won-banner-${stage}`}
            initial={{ opacity: 0, y: -10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ type: 'spring', stiffness: 320, damping: 22 }}
            role="status"
            className="mt-3 flex items-center gap-3 rounded-2xl border border-amber-300/50 bg-gradient-to-r from-amber-400/20 via-amber-300/[0.08] to-transparent px-3.5 py-3 shadow-[0_0_44px_-18px_rgba(245,196,81,0.55)]"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-300 to-amber-500 text-[#1f1503] shadow-[0_10px_22px_-10px_rgba(245,196,81,0.9)]">
              <Trophy size={19} />
            </span>
            <div className="min-w-0">
              <p className="text-[15px] font-black leading-tight tracking-tight text-amber-800">
                BINGO! Parabéns, {name}!
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-amber-800/85">
                Você completou {describeWin(winPattern, myStageWin.lines)} na pedra{' '}
                {myStageWin.ballLetter} {myStageWin.ballNumber}. Seu bingo foi validado
                automaticamente.
              </p>
            </div>
          </motion.div>
        )}
        {isNear && (
          <motion.div
            key="near-banner"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            role="status"
            className="mt-3 flex items-center gap-2.5 rounded-2xl border border-orange-400/30 bg-orange-400/10 px-3.5 py-2.5 text-orange-100"
          >
            <Target size={16} className="shrink-0 text-orange-300" />
            <p className="text-sm font-semibold">
              Falta só 1 número para {NEAR_GOALS[currentPattern]}!
            </p>
          </motion.div>
        )}

        {/* Cartela 5x5 */}
        <div
          className={`relative mt-3 rounded-3xl border border-amber-300/25 bg-gradient-to-b from-white to-slate-100 p-2.5 shadow-[0_30px_60px_-30px_rgba(0,0,0,0.95),inset_0_1px_0_rgba(255,255,255,0.05)] transition-shadow sm:p-3.5 ${
            fullWin ? 'ring-2 ring-amber-300 ring-offset-2 ring-offset-white' : ''
          }`}
        >
          <div className="grid grid-cols-5 gap-1.5 sm:gap-2" aria-hidden="true">
            {LETTERS.map((letter, index) => (
              <div
                key={letter}
                className="flex h-9 items-center justify-center rounded-xl text-lg font-black text-white sm:h-10 sm:text-xl"
                style={{
                  background: `linear-gradient(180deg, ${COLUMN_STYLES[index].color} 0%, ${COLUMN_STYLES[index].dark} 100%)`,
                  boxShadow: `0 10px 20px -12px ${COLUMN_STYLES[index].color}, inset 0 1px 0 rgba(255,255,255,0.28)`,
                }}
              >
                {letter}
              </div>
            ))}
          </div>

          <div
            className="mt-1.5 grid grid-cols-5 gap-1.5 sm:mt-2 sm:gap-2"
            role="grid"
            aria-label={`Cartela de ${name}`}
          >
            {data.numbers.map((number, index) => {
              const col = COLUMN_STYLES[index % 5]
              const isFree = index === FREE_INDEX || number === null
              const marked = isFree || progress.marked[index]
              const isWinningCell = winningCells.has(index) && marked

              if (isFree) {
                return (
                  <div
                    key={index}
                    className="relative aspect-square"
                    role="gridcell"
                    aria-label="Coringa — conta como marcado"
                    aria-selected
                  >
                    <div
                      className="absolute inset-0 flex flex-col items-center justify-center rounded-xl text-white sm:rounded-2xl"
                      style={{
                        background: `linear-gradient(145deg, ${col.color} 0%, ${col.dark} 100%)`,
                        boxShadow: `0 10px 18px -12px ${col.color}, inset 0 1px 0 rgba(255,255,255,0.28)`,
                      }}
                    >
                      <Star size={24} fill="currentColor" className="drop-shadow-sm sm:h-7 sm:w-7" />
                      <span className="mt-0.5 text-[7px] font-bold uppercase tracking-[0.16em] text-white/90 sm:text-[9px]">
                        Coringa
                      </span>
                    </div>
                  </div>
                )
              }

              if (marked) {
                return (
                  <div
                    key={index}
                    className="relative aspect-square"
                    role="gridcell"
                    aria-label={`${number} marcado`}
                    aria-selected
                  >
                    <motion.div
                      key={`marked-${number}`}
                      initial={{ scale: 0.55, opacity: 0.35 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ type: 'spring', stiffness: 440, damping: 19 }}
                      className={`absolute inset-0 flex items-center justify-center rounded-xl text-white sm:rounded-2xl ${
                        isWinningCell ? 'z-10' : ''
                      }`}
                      style={{
                        background: `linear-gradient(145deg, ${col.color} 0%, ${col.dark} 100%)`,
                        boxShadow: `0 10px 20px -12px ${col.color}, inset 0 1px 0 rgba(255,255,255,0.28)`,
                      }}
                    >
                      <span className="text-[26px] font-black leading-none tracking-tight tabular-nums sm:text-[30px]">
                        {number}
                      </span>
                      {isWinningCell && (
                        <span
                          className="pointer-events-none absolute -inset-[3px] rounded-[15px] ring-[3px] ring-amber-300 sm:rounded-[19px]"
                          aria-hidden="true"
                        />
                      )}
                    </motion.div>
                  </div>
                )
              }

              return (
                <div
                  key={index}
                  className="relative aspect-square"
                  role="gridcell"
                  aria-label={`${number} não marcado`}
                  aria-selected={false}
                >
                  <div
                    className="absolute inset-0 flex items-center justify-center rounded-xl border sm:rounded-2xl"
                    style={{ backgroundColor: `${col.color}16`, borderColor: `${col.color}30` }}
                  >
                    <span className="text-[26px] font-bold leading-none tracking-tight text-slate-700 tabular-nums sm:text-[30px]">
                      {number}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        <p className="mt-3 flex items-start justify-center gap-1.5 px-2 text-center text-[11px] leading-relaxed text-slate-700">
          <Star size={12} className="mt-0.5 shrink-0 fill-amber-300 text-amber-800" />
          O coringa no centro conta como marcado. A cartela é preenchida automaticamente conforme
          as pedras saem.
        </p>
      </div>
    </Layout>
  )
}
