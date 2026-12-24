import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { motion } from 'motion/react'
import {
  ArrowRight,
  Check,
  ChevronRight,
  Copy,
  Crown,
  Dices,
  ExternalLink,
  Flame,
  History,
  Maximize,
  Minimize,
  Info,
  Loader2,
  Pencil,
  Play,
  QrCode,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trophy,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { Ball } from '../components/Ball'
import { Board } from '../components/Board'
import { ConfettiBurst } from '../components/ConfettiBurst'
import { Layout } from '../components/Layout'
import { Modal } from '../components/Modal'
import { api } from '../lib/api'
import {
  MODE_LABELS,
  PATTERN_LABELS,
  PATTERN_THRESHOLD,
  configLabel,
  describeLines,
  describePrize,
  effectiveStagePattern,
  hasTwoStages,
  letterFor,
  normalizePattern,
  styleForNumber,
} from '../lib/bingo'
import { createStoneCaller } from '../lib/stone-calls'
import { copyText } from '../lib/clipboard'
import { formatTime, initials } from '../lib/format'
import type {
  NetworkInfo,
  ParticipantStatus,
  PublicParticipant,
  PublicSession,
} from '../lib/types'
import { useBingoAnnouncement } from '../lib/useBingoAnnouncement'
import { useLiveSession } from '../lib/useLiveSession'

const AVATAR_GRADIENTS = [
  'from-rose-500 to-red-600',
  'from-amber-400 to-orange-500',
  'from-emerald-400 to-teal-500',
  'from-sky-400 to-blue-600',
  'from-violet-400 to-purple-600',
  'from-pink-400 to-fuchsia-600',
]

// ---------- componentes auxiliares ----------

function OperatorLoading() {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-slate-700">
      <Loader2 size={22} className="animate-spin text-amber-800" />
      <p className="text-sm font-medium">Carregando o painel...</p>
    </div>
  )
}

function NoSession({ error }: { error: string | null }) {
  return (
    <div className="mx-auto flex min-h-[55vh] max-w-md flex-col items-center justify-center text-center">
      <div className="card-gold w-full rounded-2xl p-6 sm:p-8">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-300/25 bg-amber-300/10 text-amber-800">
          <Dices size={22} />
        </span>
        <h1 className="mt-4 text-lg font-bold text-slate-900">Nenhum bingo em andamento</h1>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-700">
          Crie um bingo para abrir o painel do operador ou entre com um código se você é participante.
        </p>
        {error && (
          <p className="mt-3 rounded-xl border border-amber-300/25 bg-amber-300/[0.07] px-3 py-2 text-xs text-amber-800">
            {error}
          </p>
        )}
        <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <Link to="/" className="btn btn-primary h-10">
            <Play size={15} />
            Criar um bingo
          </Link>
          <Link to="/entrar" className="btn btn-outline h-10">
            <QrCode size={15} />
            Entrar com código
          </Link>
        </div>
      </div>
    </div>
  )
}

const STATUS_ORDER: Record<ParticipantStatus, number> = { won: 0, near: 1, playing: 2 }

function StatusBadge({ status }: { status: ParticipantStatus }) {
  if (status === 'won') {
    return (
      <span className="chip-sm shrink-0 border border-amber-300/40 bg-amber-300/15 text-amber-800">
        <Trophy size={11} />
        Bingo!
      </span>
    )
  }
  if (status === 'near') {
    return (
      <span className="chip-sm shrink-0 border border-orange-400/35 bg-orange-400/10 text-orange-900">
        <Flame size={11} />
        A 1 pedra
      </span>
    )
  }
  return (
    <span className="chip-sm shrink-0 border border-emerald-400/20 bg-emerald-400/[0.08] text-emerald-800">
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
      Jogando
    </span>
  )
}

function ParticipantsPanel({
  participants,
  code,
}: {
  participants: PublicParticipant[]
  code: string | null
}) {
  const sorted = [...participants].sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status])
  const nearCount = participants.filter((p) => p.status === 'near').length

  return (
    <section id="participantes" className="card scroll-mt-20 p-3 sm:p-3.5" aria-label="Participantes">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-emerald-400/25 bg-emerald-500/10 text-emerald-800">
            <Users size={14} />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-bold leading-tight text-slate-900">Participantes</h2>
            <p className="mt-0.5 text-[10.5px] leading-snug text-slate-700">
              {participants.length === 0
                ? 'Quem entrar pelo código aparece aqui.'
                : `${participants.length} ${participants.length === 1 ? 'pessoa' : 'pessoas'} · 1 cartela cada`}
              {nearCount > 0 ? ` · ${nearCount} a 1 pedra` : ''}
            </p>
          </div>
        </div>
        <span className="chip-sm shrink-0 border border-amber-300/30 bg-amber-300/10 text-amber-800 tabular-nums">
          {participants.length}
        </span>
      </div>

      {participants.length === 0 ? (
        <div className="mt-2.5 flex items-start gap-2.5 rounded-xl border border-dashed border-slate-300/15 bg-slate-900/[0.03] px-3 py-3">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber-300/20 bg-amber-300/[0.07] text-amber-800">
            <UserPlus size={14} />
          </span>
          <p className="text-[11px] leading-relaxed text-slate-700">
            Ninguém entrou ainda. Mostre o QR code ou peça para abrirem o link e digitarem o código{' '}
            <span className="font-mono font-bold tracking-wider text-amber-800">{code ?? '—'}</span>.
          </p>
        </div>
      ) : (
        <ul className="mt-2 max-h-[300px] space-y-0.5 overflow-y-auto pr-1 lg:max-h-[420px] xl:max-h-[455px]">
          {sorted.map((participant, index) => (
            <li
              key={participant.name}
              className="flex items-center justify-between gap-2 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-slate-900/[0.04]"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br text-[11px] font-bold text-white shadow-[0_6px_14px_-8px_rgba(0,0,0,0.9)] ${
                    AVATAR_GRADIENTS[index % AVATAR_GRADIENTS.length]
                  }`}
                >
                  {initials(participant.name)}
                </span>
                <div className="min-w-0">
                  <p className="break-words text-sm font-semibold leading-tight text-slate-700">
                    {participant.name}
                  </p>
                  <p className="text-[11px] leading-tight text-slate-700">
                    entrou às {formatTime(participant.joinedAt)}
                  </p>
                </div>
              </div>
              <StatusBadge status={participant.status} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function WinnersPanel({ session }: { session: PublicSession }) {
  const { winners, stats, config, stage } = session
  const currentPattern = effectiveStagePattern(config, stage)
  const isFullStage = currentPattern === 'full'
  const displayTarget =
    stats.cardsCount > 0 ? Math.min(stats.stageTarget, stats.cardsCount) : stats.stageTarget
  const stageComplete = stats.stageComplete

  return (
    <section
      className="card border-amber-300/25 bg-gradient-to-br from-amber-300/[0.09] via-transparent to-transparent p-3 sm:p-3.5"
      aria-label="Vencedores"
    >
      <div className="flex items-center gap-2">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber-300/35 bg-amber-300/15 text-amber-800">
          <Crown size={14} />
        </span>
        <h2 className="text-sm font-bold text-amber-800">
          {winners.length === 1 ? 'Bingo! Tem vencedor' : 'Bingo! Tem vencedores'}
        </h2>
        <span className="chip-sm ml-auto shrink-0 border border-amber-300/35 bg-amber-300/15 text-amber-800 tabular-nums">
          {winners.length}
        </span>
      </div>
      <div className="mt-2 max-h-36 space-y-1.5 overflow-y-auto pr-1">
        {winners.map((winner) => (
          <motion.div
            key={`${winner.cardId}-${winner.stage ?? 'primary'}-${winner.at}`}
            initial={{ opacity: 0, y: -8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ type: 'spring', stiffness: 380, damping: 24 }}
            className="rounded-lg border border-amber-300/15 bg-slate-900/[0.04] px-2.5 py-2"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-sm font-bold text-slate-900">{winner.participantName}</p>
              <span className="chip-sm shrink-0 border border-amber-300/30 bg-slate-100 text-amber-800 tabular-nums">
                {winner.ballLetter} {winner.ballNumber}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-700">
              <span className="font-semibold text-amber-800">
                {describePrize(normalizePattern(winner.pattern), winner.lines)}
              </span>{' '}
              · {formatTime(winner.at)}
            </p>
          </motion.div>
        ))}
      </div>

      <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-amber-300/15 bg-slate-900/[0.03] px-2.5 py-1.5 text-[10.5px] leading-relaxed text-amber-800/85">
        <Info size={12} className="mt-0.5 shrink-0 text-amber-800" />
        <p>
          {stageComplete ? (
            stats.canAdvanceStage ? (
              <>
                Meta da etapa atingida. Use{' '}
                <strong className="text-amber-800">Continuar para cartela cheia</strong> para seguir
                com as mesmas cartelas e pedras.
              </>
            ) : (
              <>
                O jogo foi concluído. Use <strong className="text-amber-800">Novo jogo</strong> para
                manter os participantes, distribuir cartelas novas e começar outro.
              </>
            )
          ) : (
            <>
              O jogo continua com as mesmas cartelas até a meta:{' '}
              {Math.min(stats.stageWinnersCount, displayTarget)} de {displayTarget}{' '}
              {isFullStage
                ? 'ganhadores da cartela cheia'
                : `ganhadores de ${PATTERN_LABELS[currentPattern].toLowerCase()}`}.
            </>
          )}
        </p>
      </div>
    </section>
  )
}

function StagePanel({ session }: { session: PublicSession }) {
  const { config, stats, stage } = session
  const pattern = effectiveStagePattern(config, stage)
  const twoStages = hasTwoStages(config)
  const line = config.winMode === 'both' ? 'linha ou coluna' :
    config.winMode === 'horizontal' ? 'linha' : 'coluna'

  return (
    <section className="round-prize" aria-label="Progresso da premiação">
      <div>
        <h2 className="flex items-center gap-2 font-extrabold">
          <Trophy size={19} aria-hidden="true" />
          {PATTERN_LABELS[pattern]}
          {twoStages && <span className="round-stage">Etapa {stage === 'full' ? 2 : 1} de 2</span>}
        </h2>
        <p>
          {pattern === 'full'
            ? '24 números + o coringa'
            : `${PATTERN_THRESHOLD[pattern]} casas na mesma ${line}. O coringa conta.`}
        </p>
      </div>
      <div className="round-target">
        <strong>{stats.stageWinnersCount} de {stats.stageTarget}</strong>
        <span>ganhadores</span>
      </div>
    </section>
  )
}

function RecentBall({ number, maxNumber }: { number: number; maxNumber: number }) {
  const col = styleForNumber(number, maxNumber)
  return (
    <span
      className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-full border-2 bg-gradient-to-b from-white to-slate-200 leading-none shadow-[0_8px_16px_-8px_rgba(0,0,0,0.9)]"
      style={{ borderColor: col.color }}
      title={`${letterFor(number, maxNumber)} ${number}`}
    >
      <span className="text-[9px] font-extrabold leading-none" style={{ color: col.color }}>
        {letterFor(number, maxNumber)}
      </span>
      <span className="mt-px text-[15px] font-black leading-none text-slate-900 tabular-nums">
        {number}
      </span>
    </span>
  )
}

function BallCard({
  session,
  drawing,
  voiceEnabled,
  onToggleVoice,
  advancing,
  actionError,
  onDraw,
  onAdvanceStage,
  onNewGameRequest,
}: {
  session: PublicSession
  drawing: boolean
  voiceEnabled: boolean
  onToggleVoice: () => void
  advancing: boolean
  actionError: string | null
  onDraw: () => void
  onAdvanceStage: () => void
  onNewGameRequest: () => void
}) {
  const isCards = session.mode === 'cards'
  const { drawn, stats, config } = session
  const stageComplete = isCards && stats.stageComplete
  const canAdvance = isCards && stats.canAdvanceStage
  const lastNumber = drawn.at(-1)
  const unavailable = stageComplete ? canAdvance && advancing : drawing || stats.remaining === 0
  const busy = stageComplete ? canAdvance && advancing : drawing
  const ActionIcon = busy ? Loader2 :
    canAdvance ? ArrowRight :
    stageComplete ? RefreshCw :
    stats.remaining === 0 ? Check : Play
  const actionLabel = stageComplete
    ? canAdvance ? 'Continuar para cartela cheia' : 'Novo jogo'
    : stats.remaining === 0 ? 'Todas as pedras já saíram' : drawing ? 'Sorteando…' : 'Sortear pedra'

  function runAction() {
    if (unavailable) return
    if (!stageComplete) onDraw()
    else if (canAdvance) onAdvanceStage()
    else onNewGameRequest()
  }

  return (
    <section
      id="painel"
      className="card draw-controls"
      aria-label="Pedra atual e controles do sorteio"
    >
      <p className="sr-only" role="status" aria-atomic="true">
        {lastNumber !== undefined ? `Pedra sorteada: ${letterFor(lastNumber, config.maxNumber)} ${lastNumber}.` : ''}
      </p>
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-bold uppercase tracking-wide text-amber-800/80">
          <Sparkles size={12} />
          Pedra atual
        </p>
        <button
          type="button"
          className="btn btn-outline draw-voice"
          aria-label="Anúncio por voz"
          aria-pressed={voiceEnabled}
          onClick={onToggleVoice}
        >
          {voiceEnabled ? <Volume2 size={18} aria-hidden="true" /> : <VolumeX size={18} aria-hidden="true" />}
          {voiceEnabled ? 'Voz ligada' : 'Voz desligada'}
        </button>
      </div>

      <div className="draw-ball-stage">
        {lastNumber !== undefined ? (
          <motion.div
            key={lastNumber}
            initial={{ scale: 0.35, y: -40, rotate: -28, opacity: 0 }}
            animate={{ scale: 1, y: 0, rotate: 0, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 260, damping: 17, mass: 0.9 }}
            className="relative"
          >
            <motion.span
              key={`ring-${lastNumber}`}
              className="pointer-events-none absolute -inset-3 rounded-full border-[3px] border-amber-300/70"
              initial={{ scale: 0.86, opacity: 0.7 }}
              animate={{ scale: 1.24, opacity: 0 }}
              transition={{ duration: 0.9, ease: 'easeOut' }}
              aria-hidden="true"
            />
            <div className="rounded-full p-1.5 shadow-[0_0_60px_-10px_rgba(245,196,81,0.75)] ring-2 ring-amber-300/70">
              <Ball number={lastNumber} maxNumber={config.maxNumber} size="2xl" className="draw-current-ball" />
            </div>
          </motion.div>
        ) : (
          <div className="draw-ball-placeholder">
            <Sparkles size={36} strokeWidth={1.6} />
            <span className="mt-1.5 text-xs font-semibold uppercase tracking-[0.16em]">
              Aguardando
            </span>
          </div>
        )}
      </div>

      <button
        id="acao-sorteio"
        type="button"
        onClick={runAction}
        aria-disabled={unavailable}
        className="btn btn-primary draw-button"
      >
        <ActionIcon size={19} aria-hidden="true" className={busy ? 'animate-spin' : undefined} />
        {actionLabel}
        {!unavailable && <ChevronRight size={17} aria-hidden="true" />}
      </button>

      {actionError && (
        <p role="alert" className="mt-2 text-[11px] font-medium leading-snug text-red-800">
          {actionError}
        </p>
      )}

      <div className="mt-2 flex items-center justify-between gap-2 text-sm">
        <span className="flex items-center gap-1.5 font-semibold text-slate-700">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              stageComplete ? 'bg-amber-300' : 'animate-pulse bg-emerald-400'
            }`}
          />
          {stageComplete
            ? canAdvance
              ? 'Etapa concluída'
              : 'Jogo concluído'
            : 'Sorteio em andamento'}
        </span>
        <span className="font-semibold text-slate-700 tabular-nums">
          {stats.remaining} restantes
        </span>
      </div>

      <div className="mt-2.5 border-t border-slate-300/10 pt-2">
        <p className="text-xs font-bold uppercase tracking-wide text-slate-700">
          Últimas pedras
        </p>
        {drawn.length === 0 ? (
          <p className="mt-1 text-[11px] text-slate-700">Nenhuma pedra sorteada ainda.</p>
        ) : (
          <div className="recent-draws">
            {drawn
              .slice(-5)
              .reverse()
              .map((n) => (
                <RecentBall key={n} number={n} maxNumber={config.maxNumber} />
              ))}
          </div>
        )}
      </div>
    </section>
  )
}

interface FeedEntry {
  id: string
  at: string
  order: number
  kind: 'draw' | 'winner' | 'join' | 'start'
  title: string
  detail?: string
  number?: number
  letter?: string
  full?: boolean
}

function OccurrencesFeed({ session }: { session: PublicSession }) {
  const { drawn, drawnAt, winners, participants, config, gameNumber, gameStartedAt, gameId, title } = session
  const entries: FeedEntry[] = []
  let order = 0

  entries.push({
    id: `start-${gameId}`,
    at: gameStartedAt,
    order: order++,
    kind: 'start',
    title: `Jogo #${gameNumber} iniciado`,
    detail: `${title} · ${configLabel(config)}`,
  })

  participants.forEach((participant, index) => {
    entries.push({
      id: `join-${index}-${participant.name}`,
      at: participant.joinedAt,
      order: order++,
      kind: 'join',
      title: 'Participante entrou na sala',
      detail: participant.name,
    })
  })

  drawn.forEach((number, index) => {
    entries.push({
      id: `draw-${index}-${number}`,
      at: drawnAt?.[index] ?? gameStartedAt,
      order: order++,
      kind: 'draw',
      title: 'Pedra sorteada',
      number,
      letter: letterFor(number, config.maxNumber),
    })
  })

  winners.forEach((winner, index) => {
    const winPattern = normalizePattern(winner.pattern)
    const isFull = winPattern === 'full' || winner.stage === 'full'
    entries.push({
      id: `win-${winner.cardId}-${winner.stage ?? 'primary'}-${winner.at}-${index}`,
      at: winner.at,
      order: order++,
      kind: 'winner',
      full: isFull,
      title: isFull ? 'BINGO!' : `${PATTERN_LABELS[winPattern].toUpperCase()}!`,
      detail: `${winner.participantName} · ${
        isFull ? 'cartela cheia' : describeLines(winner.lines)
      }`,
    })
  })

  const sorted = [...entries].sort((a, b) => {
    const timeDiff = Date.parse(b.at) - Date.parse(a.at)
    if (!Number.isNaN(timeDiff) && timeDiff !== 0) return timeDiff
    return b.order - a.order
  })
  const top = sorted.slice(0, 14)

  return (
    <section id="ocorrencias" className="card scroll-mt-20 p-3 sm:p-3.5" aria-label="Últimas ocorrências">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber-300/25 bg-amber-300/10 text-amber-800">
            <Sparkles size={14} />
          </span>
          <h2 className="whitespace-nowrap text-sm font-bold text-slate-900">Últimas ocorrências</h2>
        </div>
        <span className="chip-sm shrink-0 border border-emerald-400/25 bg-emerald-400/10 text-emerald-800">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
          Ao vivo
        </span>
      </div>

      <ul className="mt-2 max-h-[176px] space-y-1 overflow-y-auto pr-1 xl:max-h-[196px]">
        {top.map((entry) => {
          const iconClass =
            entry.kind === 'winner'
              ? entry.full
                ? 'border-amber-300/45 bg-gradient-to-br from-amber-300/25 to-amber-500/10 text-amber-800'
                : 'border-amber-300/30 bg-amber-300/10 text-amber-800'
              : entry.kind === 'join'
                ? 'border-sky-400/25 bg-sky-500/10 text-sky-800'
                : entry.kind === 'start'
                  ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-800'
                  : 'border-slate-300/10 bg-slate-900/[0.05] text-slate-700'
          return (
            <li
              key={entry.id}
              className="flex items-start gap-2 rounded-lg border border-slate-300/[0.04] bg-slate-900/[0.025] px-2 py-1.5"
            >
              <span className="mt-0.5 w-9 shrink-0 text-[10.5px] font-semibold tabular-nums text-slate-700">
                {formatTime(entry.at)}
              </span>
              <span
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${iconClass}`}
              >
                {entry.kind === 'winner' ? (
                  entry.full ? (
                    <Crown size={11} />
                  ) : (
                    <Trophy size={11} />
                  )
                ) : entry.kind === 'join' ? (
                  <UserPlus size={11} />
                ) : entry.kind === 'start' ? (
                  <Play size={10} />
                ) : (
                  <Dices size={11} />
                )}
              </span>
              <div className="min-w-0 flex-1">
                {entry.kind === 'draw' && entry.number !== undefined ? (
                  <p className="flex flex-wrap items-center gap-1.5 text-xs font-semibold leading-snug text-slate-700">
                    Pedra sorteada
                    <span className="inline-flex items-center gap-1 rounded-md border border-slate-300/10 bg-slate-100 px-1.5 py-0.5 text-[11px] font-extrabold text-slate-900 tabular-nums">
                      <span style={{ color: styleForNumber(entry.number, config.maxNumber).color }}>
                        {entry.letter}
                      </span>
                      {entry.number}
                    </span>
                  </p>
                ) : (
                  <p
                    className={`text-xs font-bold leading-snug ${
                      entry.kind === 'winner'
                        ? entry.full
                          ? 'gold-text font-black'
                          : 'text-amber-800'
                        : entry.kind === 'join'
                          ? 'text-sky-800'
                          : 'text-emerald-800'
                    }`}
                  >
                    {entry.title}
                  </p>
                )}
                {entry.detail && (
                  <p className="mt-0.5 truncate text-[11px] leading-snug text-slate-700">
                    {entry.detail}
                  </p>
                )}
              </div>
            </li>
          )
        })}
      </ul>

      <Link to="/historico" className="btn btn-outline mt-2.5 h-8 w-full text-[11px]">
        <History size={13} />
        Ver histórico completo
      </Link>
    </section>
  )
}

function AccessPanel({ code }: { code: string }) {
  const [network, setNetwork] = useState<NetworkInfo | null>(null)
  const [ip, setIp] = useState('')
  const [netError, setNetError] = useState(false)
  const [copied, setCopied] = useState<'code' | 'link' | null>(null)
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    let alive = true
    api
      .getNetwork()
      .then((info) => {
        if (!alive) return
        setNetwork(info)
        const host = window.location.hostname
        const isHostLocal =
          host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]'
        const hostIsLan = !isHostLocal && info.addresses.some((a) => a.address === host)
        setIp(hostIsLan ? host : (info.addresses[0]?.address ?? ''))
        setNetError(false)
      })
      .catch(() => {
        if (alive) setNetError(true)
      })
    return () => {
      alive = false
      if (timerRef.current) window.clearTimeout(timerRef.current)
    }
  }, [])

  const port = network?.port ?? (window.location.port || '3000')
  const joinUrl = ip ? `${window.location.protocol}//${ip}:${port}/entrar/${code}` : null

  async function handleCopy(kind: 'code' | 'link', text: string) {
    const ok = await copyText(text)
    if (!ok) return
    setCopied(kind)
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => setCopied(null), 1800)
  }

  const headerLine = (
    <div className="flex items-center justify-between gap-1.5">
      <p className="flex items-center gap-1.5 text-lg font-bold text-amber-800">
        <QrCode size={14} className="text-amber-800" />
        Participe pelo celular
      </p>
      <span className="chip-sm shrink-0 border border-slate-300/10 bg-slate-900/[0.05] text-slate-700">
        <Wifi size={10} />
        LAN
      </span>
    </div>
  )

  return (
    <section
      id="acesso"
      className="card-gold flex scroll-mt-20 flex-col justify-center rounded-2xl p-2.5 sm:p-3"
      aria-label="Acesso dos participantes"
    >
      {netError ? (
        <>
          {headerLine}
          <p className="mt-2 rounded-lg border border-red-400/30 bg-red-500/10 px-2.5 py-2 text-[11px] leading-snug text-red-800">
            Não foi possível consultar os IPs da rede local. Recarregue a página.
          </p>
        </>
      ) : network && !ip ? (
        <>
          {headerLine}
          <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-amber-300/25 bg-amber-300/[0.07] px-2.5 py-2 text-[11px] leading-snug text-amber-800">
            <WifiOff size={13} className="mt-0.5 shrink-0" />
            <p>Nenhum IP local detectado. Conecte o PC ao Wi-Fi ou à Ethernet e recarregue a página.</p>
          </div>
        </>
      ) : ip && joinUrl ? (
        <div className="room-access">
          <div
            className="shrink-0 rounded-xl bg-white p-1.5 shadow-[0_0_28px_-10px_rgba(245,196,81,0.7)] ring-1 ring-amber-300/50"
            title="Escaneie para entrar. Os celulares precisam estar no mesmo Wi-Fi/rede; se o link não abrir, permita o Node.js no firewall do Windows para redes privadas."
          >
            <QRCodeSVG
              value={joinUrl}
              size={224}
              bgColor="#ffffff"
              fgColor="#071426"
              level="M"
              marginSize={4}
              className="room-qr"
            />
          </div>
          <div className="min-w-0 flex-1">
            {headerLine}
            <p className="mt-1 text-sm text-slate-700">Conecte o celular à mesma rede e escaneie o QR Code.</p>
            <div className="mt-1 flex items-center gap-1">
              <span className="font-mono text-3xl font-black leading-none tracking-[0.12em] text-amber-800">
                {code}
              </span>
              <button
                type="button"
                onClick={() => handleCopy('code', code)}
                className="btn btn-ghost h-9 w-9 shrink-0 p-0"
                aria-label="Copiar código"
                title="Copiar código"
              >
                {copied === 'code' ? (
                  <Check size={13} className="text-emerald-800" />
                ) : (
                  <Copy size={13} />
                )}
              </button>
              <span className="ml-auto truncate text-[10px] text-slate-700" aria-live="polite">
                {copied === 'link' ? 'Link copiado!' : copied === 'code' ? 'Copiado!' : ''}
              </span>
            </div>
            <div className="mt-1.5 flex items-center gap-0.5 rounded-lg border border-amber-300/25 bg-slate-100 pl-2 pr-1 py-0.5">
              <a
                href={joinUrl}
                target="_blank"
                rel="noreferrer"
                className="min-w-0 flex-1 wrap-anywhere font-mono text-sm font-semibold text-amber-800 underline-offset-2 hover:underline"
                title={joinUrl}
              >
                {joinUrl.replace(/^https?:\/\//, '')}
              </a>
              <button
                type="button"
                onClick={() => handleCopy('link', joinUrl)}
                className="btn btn-ghost h-9 w-9 shrink-0 p-0"
                aria-label="Copiar link"
                title="Copiar link"
              >
                {copied === 'link' ? (
                  <Check size={12} className="text-emerald-800" />
                ) : (
                  <Copy size={12} />
                )}
              </button>
              <a
                href={joinUrl}
                target="_blank"
                rel="noreferrer"
                className="btn btn-ghost h-9 w-9 shrink-0 p-0"
                aria-label="Abrir link em nova aba"
                title="Abrir em nova aba"
              >
                <ExternalLink size={12} />
              </a>
            </div>
            {network && network.addresses.length > 1 ? (
              <select
                id="lan-ip"
                aria-label="Rede detectada (IP do PC)"
                value={ip}
                onChange={(event) => setIp(event.target.value)}
                className="mt-1.5 h-7 w-full rounded-lg border border-slate-300/10 bg-slate-100 px-2 text-[10px] text-slate-700 focus:border-amber-300/60 focus:outline-none"
              >
                {network.addresses.map((addr) => (
                  <option key={`${addr.interface}-${addr.address}`} value={addr.address} className="bg-slate-100">
                    {addr.address} — {addr.interface}
                  </option>
                ))}
              </select>
            ) : network && network.addresses.length === 1 ? (
              <p className="mt-1 truncate text-[10px] text-slate-700">
                IP: <span className="font-mono text-slate-700">{network.addresses[0].address}</span>{' '}
                ({network.addresses[0].interface})
              </p>
            ) : null}
          </div>
        </div>
      ) : (
        <>
          {headerLine}
          <p className="mt-2 text-[11px] text-slate-700">Detectando rede local...</p>
        </>
      )}
    </section>
  )
}

function EditableTitle({ title, onRefresh }: { title: string; onRefresh: () => void }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(title)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!editing) setDraft(title)
  }, [title, editing])

  async function save() {
    if (saving) return
    setSaving(true)
    setError(null)
    try {
      await api.updateTitle(draft)
      setEditing(false)
      onRefresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar o título.')
    } finally {
      setSaving(false)
    }
  }

  if (editing) {
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <input
          autoFocus
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={60}
          onKeyDown={(event) => {
            if (event.key === 'Enter') save()
            if (event.key === 'Escape') {
              setEditing(false)
              setDraft(title)
              setError(null)
            }
          }}
          aria-label="Título do bingo"
          placeholder="Título do bingo"
          className="field h-10 w-full max-w-xs text-base font-bold text-amber-800 sm:max-w-sm sm:text-lg"
        />
        <button
          type="button"
          className="btn btn-gold h-8 w-8 p-0"
          onClick={save}
          disabled={saving}
          aria-label="Salvar título"
          title="Salvar título"
        >
          {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={15} />}
        </button>
        <button
          type="button"
          className="btn btn-outline h-8 w-8 p-0"
          onClick={() => {
            setEditing(false)
            setDraft(title)
            setError(null)
          }}
          disabled={saving}
          aria-label="Cancelar edição do título"
          title="Cancelar"
        >
          <X size={15} />
        </button>
        {error && (
          <p role="alert" className="w-full text-[11px] font-medium text-red-800">
            {error}
          </p>
        )}
      </div>
    )
  }

  return (
    <div className="flex min-w-0 items-center gap-1">
      <h1 className="truncate text-xl font-black tracking-tight sm:text-2xl" title={title}>
        <span className="gold-text">{title}</span>
      </h1>
      <button
        type="button"
        onClick={() => {
          setDraft(title)
          setEditing(true)
        }}
        className="btn btn-ghost h-7 w-7 shrink-0 p-0"
        aria-label="Editar título do bingo"
        title="Editar título do bingo"
      >
        <Pencil size={13} />
      </button>
    </div>
  )
}

// ---------- página ----------

export function OperatorPage() {
  const { state } = useLocation()
  const { session, loading, connected, error, refresh } = useLiveSession()
  const celebration = useBingoAnnouncement(session?.stats.winnersCount)
  const [drawing, setDrawing] = useState(false)
  const [voiceEnabled, setVoiceEnabled] = useState(true)
  const [voiceError, setVoiceError] = useState<string | null>(null)
  const caller = useRef<ReturnType<typeof createStoneCaller> | null>(null)

  const [actionError, setActionError] = useState<string | null>(null)
  const [resetOpen, setResetOpen] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [newGameOpen, setNewGameOpen] = useState(false)
  const [startingNewGame, setStartingNewGame] = useState(false)
  const [advancing, setAdvancing] = useState(false)

  useEffect(() => {
    caller.current?.stop()
  }, [session?.gameId])

  useEffect(() => () => {
    caller.current?.close()
    caller.current = null
  }, [])

  function toggleVoice() {
    setVoiceError(null)
    if (voiceEnabled) caller.current?.stop()
    setVoiceEnabled(!voiceEnabled)
  }

  async function handleDraw() {
    if (drawing) return
    setDrawing(true)
    setActionError(null)
    try {
      let announce: ReturnType<ReturnType<typeof createStoneCaller>['prepare']> | undefined
      if (voiceEnabled) {
        try {
          caller.current ??= createStoneCaller()
          announce = caller.current.prepare()
        } catch {
          setVoiceError('O navegador não conseguiu iniciar o anúncio por voz.')
        }
      }
      const { ball } = await api.draw()
      void announce?.(ball).then(
        () => setVoiceError(null),
        () => setVoiceError('O anúncio por voz não pôde ser reproduzido.'),
      )
      refresh()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Não foi possível sortear a pedra.')
      refresh()
    } finally {
      setDrawing(false)
    }
  }

  async function handleReset() {
    if (resetting) return
    setResetting(true)
    setActionError(null)
    try {
      await api.reset()
      refresh()
      setResetOpen(false)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Não foi possível recomeçar o bingo.')
      setResetOpen(false)
    } finally {
      setResetting(false)
    }
  }

  async function handleNewGame() {
    if (startingNewGame) return
    setStartingNewGame(true)
    setActionError(null)
    try {
      await api.newGame()
      refresh()
      setNewGameOpen(false)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Não foi possível iniciar um novo jogo.')
      setNewGameOpen(false)
    } finally {
      setStartingNewGame(false)
    }
  }

  async function handleAdvanceStage() {
    if (advancing) return
    setAdvancing(true)
    setActionError(null)
    try {
      await api.advanceStage()
      refresh()
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Não foi possível continuar para a cartela cheia.',
      )
      refresh()
    } finally {
      setAdvancing(false)
    }
  }

  if (loading) {
    return (
      <Layout wide>
        <OperatorLoading />
      </Layout>
    )
  }

  if (!session) {
    return (
      <Layout wide>
        <NoSession error={error} />
      </Layout>
    )
  }

  const isCardsSession = session.mode === 'cards'
  const participantCount = session.stats.participantsCount

  return (
    <Layout wide className="operator-layout">
      <ConfettiBurst key={celebration} burstKey={celebration} />
      <OperatorDashboard
        key={session.id}
        openRoomInitially={state?.roomId === session.id && session.drawn.length === 0}
        session={session}
        connected={connected}
        drawing={drawing}
        voiceEnabled={voiceEnabled}
        onToggleVoice={toggleVoice}
        advancing={advancing}
        actionError={actionError ?? voiceError}
        onDraw={handleDraw}
        onAdvanceStage={handleAdvanceStage}
        onNewGameRequest={() => setNewGameOpen(true)}
        onResetRequest={() => setResetOpen(true)}
        onRefresh={refresh}
      />

      <Modal
        open={newGameOpen}
        onClose={() => {
          if (!startingNewGame) setNewGameOpen(false)
        }}
        title="Começar um novo jogo?"
        footer={
          <>
            <button
              type="button"
              className="btn btn-outline h-9"
              onClick={() => setNewGameOpen(false)}
              disabled={startingNewGame}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-primary h-9"
              onClick={handleNewGame}
              disabled={startingNewGame}
            >
              {startingNewGame ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <RefreshCw size={14} />
              )}
              Novo jogo
            </button>
          </>
        }
      >
        <p>
          O jogo atual (#{session.gameNumber}) será encerrado e guardado no histórico com as pedras
          sorteadas{isCardsSession ? ', vencedores e cartelas' : ''}.
        </p>
        <p className="mt-2">
          {isCardsSession
            ? participantCount > 0
              ? `Os ${participantCount} ${participantCount === 1 ? 'participante continua' : 'participantes continuam'} na sala e ${participantCount === 1 ? 'recebe uma nova cartela automaticamente' : 'recebem novas cartelas automaticamente'} — ninguém precisa ler o QR code de novo. O código e o link continuam os mesmos, e o novo jogo recomeça na etapa inicial (${configLabel(session.config)}).`
              : `A mesa e as cartelas são zeradas; o código, o QR code e a configuração (${configLabel(session.config)}) continuam os mesmos para quem entrar.`
            : 'A mesa volta a ficar vazia e o próximo jogo começa do zero, mantendo as configurações.'}
        </p>
      </Modal>

      <Modal
        open={resetOpen}
        onClose={() => {
          if (!resetting) setResetOpen(false)
        }}
        title={isCardsSession ? 'Recomeçar com nova sala?' : 'Recomeçar o bingo?'}
        footer={
          <>
            <button
              type="button"
              className="btn btn-outline h-9"
              onClick={() => setResetOpen(false)}
              disabled={resetting}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-danger h-9"
              onClick={handleReset}
              disabled={resetting}
            >
              {resetting ? <Loader2 size={15} className="animate-spin" /> : <RotateCcw size={14} />}
              Recomeçar
            </button>
          </>
        }
      >
        <p>
          O jogo atual (#{session.gameNumber}) será encerrado e guardado no histórico (pedras
          sorteadas{isCardsSession ? ', participantes e vencedores' : ''}).
        </p>
        <p className="mt-2">
          {isCardsSession
            ? 'Uma nova sala será criada com um código novo. Os participantes precisarão entrar de novo com o novo código ou QR code. Para manter todos na sala e só trocar as cartelas, use "Novo jogo".'
            : 'A mesa volta a ficar vazia com as mesmas configurações de antes.'}
        </p>
      </Modal>
    </Layout>
  )
}

function OperatorDashboard({
  session,
  openRoomInitially,
  connected,
  drawing,
  voiceEnabled,
  onToggleVoice,
  advancing,
  actionError,
  onDraw,
  onAdvanceStage,
  onNewGameRequest,
  onResetRequest,
  onRefresh,
}: {
  session: PublicSession
  openRoomInitially: boolean
  connected: boolean
  drawing: boolean
  voiceEnabled: boolean
  onToggleVoice: () => void
  advancing: boolean
  actionError: string | null
  onDraw: () => void
  onAdvanceStage: () => void
  onNewGameRequest: () => void
  onResetRequest: () => void
  onRefresh: () => void
}) {
  const [panel, setPanel] = useState<'room' | 'winners' | 'events' | null>(openRoomInitially ? 'room' : null)
  const [fullscreen, setFullscreen] = useState(Boolean(document.fullscreenElement))
  const { drawn, stats, config, winners, participants, code } = session
  const isCards = session.mode === 'cards'
  const latestWinner = winners.at(-1)

  useEffect(() => {
    const sync = () => setFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      // The operator can still use the browser's full-screen command.
    }
  }

  const panelTitle = panel === 'room' ? 'Sala e cartelas digitais' : panel === 'winners' ? 'Ganhadores do jogo' : 'Ocorrências do jogo'

  return (
    <div className="operator-dashboard">
      <a className="draw-skip-link" href="#acao-sorteio">Ir para o botão de sorteio</a>
      <div className="operator-toolbar">
        <div className="operator-title">
          <EditableTitle title={session.title} onRefresh={onRefresh} />
          <span className="chip chip-dark">Jogo {session.gameNumber} · {MODE_LABELS[session.mode]}</span>
          <span className={`operator-connection ${connected ? 'is-connected' : ''}`}>
            {connected ? 'Ao vivo' : 'Reconectando'}
          </span>
        </div>
        <div className="operator-actions">
          {isCards && code && (
            <button type="button" className="btn btn-room" onClick={() => setPanel('room')}>
              <QrCode size={18} aria-hidden="true" />
              Sala e QR Code <span className="room-count" aria-label={`${stats.participantsCount} participantes`}>{stats.participantsCount}</span>
            </button>
          )}
          {document.fullscreenEnabled && (
            <button type="button" className="btn btn-outline" onClick={() => void toggleFullscreen()}>
              {fullscreen ? <Minimize size={17} /> : <Maximize size={17} />}
              {fullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
            </button>
          )}
          <button type="button" className="btn btn-outline" onClick={() => setPanel('events')}>
            <History size={17} /> Ocorrências
          </button>
          {isCards && (
            <button type="button" className="btn btn-outline" onClick={onNewGameRequest}>
              <RefreshCw size={17} /> Novo jogo
            </button>
          )}
          <button type="button" className="btn btn-danger-outline" onClick={onResetRequest}>
            <RotateCcw size={17} /> Recomeçar
          </button>
        </div>
      </div>

      <div className="operator-grid">
        <BallCard
          session={session}
          drawing={drawing}
          voiceEnabled={voiceEnabled}
          onToggleVoice={onToggleVoice}
          advancing={advancing}
          actionError={actionError}
          onDraw={onDraw}
          onAdvanceStage={onAdvanceStage}
          onNewGameRequest={onNewGameRequest}
        />

        <section className="card board-panel" aria-labelledby="board-title">
          <header className="board-heading">
            <h2 id="board-title">Mesa de bingo</h2>
            <span>{stats.drawnCount} de {stats.totalNumbers} sorteadas</span>
          </header>
          {isCards && <StagePanel session={session} />}
          <Board drawn={drawn} maxNumber={config.maxNumber} />
          <footer className="board-footer">
            <div className="board-legend">
              <span><i /> A sortear</span>
              <span><i /> Sorteada</span>
              <span><i /> Pedra atual</span>
            </div>
            {isCards && <span>{stats.cardsCount} cartelas · {stats.nearBingoCount} a uma pedra</span>}
          </footer>
          {latestWinner && (
            <button type="button" className="winner-summary" onClick={() => setPanel('winners')}>
              <Trophy size={20} aria-hidden="true" />
              <span><strong>{describePrize(normalizePattern(latestWinner.pattern), latestWinner.lines)}</strong> · {latestWinner.participantName}</span>
              <span>Ver ganhadores ({winners.length})</span>
            </button>
          )}
        </section>
      </div>

      <Modal
        open={panel !== null}
        onClose={() => setPanel(null)}
        title={panelTitle}
        wide={panel === 'room'}
        footer={
          <button type="button" className="btn btn-primary min-h-11" onClick={() => setPanel(null)}>
            {panel === 'room' && drawn.length === 0 ? 'Ir para o sorteio' : 'Voltar ao sorteio'}
          </button>
        }
      >
        {panel === 'room' && code && (
          <div className="room-grid">
            <AccessPanel code={code} />
            <ParticipantsPanel participants={participants} code={code} />
          </div>
        )}
        {panel === 'winners' && <WinnersPanel session={session} />}
        {panel === 'events' && <OccurrencesFeed session={session} />}
      </Modal>
    </div>
  )
}
