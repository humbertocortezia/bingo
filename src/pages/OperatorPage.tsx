import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import {
  ArrowRight,
  Check,
  ChevronRight,
  CircleDot,
  Copy,
  Crown,
  Dices,
  ExternalLink,
  Flame,
  Hash,
  History,
  Info,
  LayoutGrid,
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
  NEAR_HINTS,
  PATTERN_HINTS,
  PATTERN_LABELS,
  WIN_MODE_LABELS,
  columnSizeOf,
  configLabel,
  describeLines,
  describePrize,
  effectiveStagePattern,
  hasTwoStages,
  letterFor,
  normalizePattern,
  styleForNumber,
} from '../lib/bingo'
import { copyText } from '../lib/clipboard'
import { formatTime, initials, percent } from '../lib/format'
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
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-slate-300">
      <Loader2 size={22} className="animate-spin text-amber-300" />
      <p className="text-sm font-medium">Carregando o painel...</p>
    </div>
  )
}

function NoSession({ error }: { error: string | null }) {
  return (
    <div className="mx-auto flex min-h-[55vh] max-w-md flex-col items-center justify-center text-center">
      <div className="card-gold w-full rounded-2xl p-6 sm:p-8">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-300/25 bg-amber-300/10 text-amber-200">
          <Dices size={22} />
        </span>
        <h1 className="mt-4 text-lg font-bold text-white">Nenhum bingo em andamento</h1>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
          Crie um bingo para abrir o painel do operador ou entre com um código se você é participante.
        </p>
        {error && (
          <p className="mt-3 rounded-xl border border-amber-300/25 bg-amber-300/[0.07] px-3 py-2 text-xs text-amber-100">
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

function StatCard({
  label,
  value,
  hint,
  icon,
  iconClass,
  accentClass = '',
  highlight = false,
  children,
}: {
  label: string
  value: ReactNode
  hint: string
  icon: ReactNode
  iconClass: string
  accentClass?: string
  highlight?: boolean
  children?: ReactNode
}) {
  return (
    <div
      className={`card flex items-center gap-2.5 p-2.5 sm:p-3 ${accentClass} ${
        highlight ? 'shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_0_32px_-18px_rgba(245,196,81,0.55)]' : ''
      }`}
    >
      <span
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${iconClass}`}
      >
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[9px] font-semibold uppercase leading-tight tracking-[0.08em] text-slate-400">
          {label}
        </p>
        <p className="mt-0.5 text-2xl font-black leading-none tracking-tight text-white tabular-nums sm:text-[26px]">
          {value}
        </p>
        <p className="mt-1 text-[10px] leading-tight text-slate-400">{hint}</p>
        {children}
      </div>
    </div>
  )
}

const STATUS_ORDER: Record<ParticipantStatus, number> = { won: 0, near: 1, playing: 2 }

function StatusBadge({ status }: { status: ParticipantStatus }) {
  if (status === 'won') {
    return (
      <span className="chip-sm shrink-0 border border-amber-300/40 bg-amber-300/15 text-amber-100">
        <Trophy size={11} />
        Bingo!
      </span>
    )
  }
  if (status === 'near') {
    return (
      <span className="chip-sm shrink-0 border border-orange-400/35 bg-orange-400/10 text-orange-200">
        <Flame size={11} />
        A 1 pedra
      </span>
    )
  }
  return (
    <span className="chip-sm shrink-0 border border-emerald-400/20 bg-emerald-400/[0.08] text-emerald-300">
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
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-emerald-400/25 bg-emerald-500/10 text-emerald-300">
            <Users size={14} />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-bold leading-tight text-white">Participantes</h2>
            <p className="mt-0.5 text-[10.5px] leading-snug text-slate-400">
              {participants.length === 0
                ? 'Quem entrar pelo código aparece aqui.'
                : `${participants.length} ${participants.length === 1 ? 'pessoa' : 'pessoas'} · 1 cartela cada`}
              {nearCount > 0 ? ` · ${nearCount} a 1 pedra` : ''}
            </p>
          </div>
        </div>
        <span className="chip-sm shrink-0 border border-amber-300/30 bg-amber-300/10 text-amber-100 tabular-nums">
          {participants.length}
        </span>
      </div>

      {participants.length === 0 ? (
        <div className="mt-2.5 flex items-start gap-2.5 rounded-xl border border-dashed border-white/15 bg-white/[0.03] px-3 py-3">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber-300/20 bg-amber-300/[0.07] text-amber-300">
            <UserPlus size={14} />
          </span>
          <p className="text-[11px] leading-relaxed text-slate-400">
            Ninguém entrou ainda. Mostre o QR code ou peça para abrirem o link e digitarem o código{' '}
            <span className="font-mono font-bold tracking-wider text-amber-200">{code ?? '—'}</span>.
          </p>
        </div>
      ) : (
        <ul className="mt-2 max-h-[300px] space-y-0.5 overflow-y-auto pr-1 lg:max-h-[420px] xl:max-h-[455px]">
          {sorted.map((participant, index) => (
            <li
              key={participant.name}
              className="flex items-center justify-between gap-2 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-white/[0.04]"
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
                  <p className="break-words text-sm font-semibold leading-tight text-slate-100">
                    {participant.name}
                  </p>
                  <p className="text-[11px] leading-tight text-slate-500">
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
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber-300/35 bg-amber-300/15 text-amber-200">
          <Crown size={14} />
        </span>
        <h2 className="text-sm font-bold text-amber-50">
          {winners.length === 1 ? 'Bingo! Tem vencedor' : 'Bingo! Tem vencedores'}
        </h2>
        <span className="chip-sm ml-auto shrink-0 border border-amber-300/35 bg-amber-300/15 text-amber-100 tabular-nums">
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
            className="rounded-lg border border-amber-300/15 bg-white/[0.04] px-2.5 py-2"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-sm font-bold text-white">{winner.participantName}</p>
              <span className="chip-sm shrink-0 border border-amber-300/30 bg-[#071426] text-amber-200 tabular-nums">
                {winner.ballLetter} {winner.ballNumber}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              <span className="font-semibold text-amber-200">
                {describePrize(normalizePattern(winner.pattern), winner.lines)}
              </span>{' '}
              · {formatTime(winner.at)}
            </p>
          </motion.div>
        ))}
      </div>

      <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-amber-300/15 bg-white/[0.03] px-2.5 py-1.5 text-[10.5px] leading-relaxed text-amber-100/85">
        <Info size={12} className="mt-0.5 shrink-0 text-amber-300" />
        <p>
          {stageComplete ? (
            stats.canAdvanceStage ? (
              <>
                Meta da etapa atingida. Use{' '}
                <strong className="text-amber-50">Continuar para cartela cheia</strong> para seguir
                com as mesmas cartelas e pedras.
              </>
            ) : (
              <>
                O jogo foi concluído. Use <strong className="text-amber-50">Novo jogo</strong> para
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

function StagePanel({
  session,
  advancing,
  onAdvanceStage,
  onNewGameRequest,
}: {
  session: PublicSession
  advancing: boolean
  onAdvanceStage: () => void
  onNewGameRequest: () => void
}) {
  const { config, stats, stage } = session
  const twoStages = hasTwoStages(config)
  const currentPattern = effectiveStagePattern(config, stage)
  const isFull = currentPattern === 'full'
  const stageNumber = stage === 'full' ? 2 : 1
  const displayTarget =
    stats.cardsCount > 0 ? Math.min(stats.stageTarget, stats.cardsCount) : stats.stageTarget
  const count = stats.stageWinnersCount
  const complete = stats.stageComplete
  const progress = displayTarget > 0 ? Math.min(100, Math.round((count / displayTarget) * 100)) : 0
  const stageLabel = isFull
    ? PATTERN_LABELS.full
    : `${PATTERN_LABELS[currentPattern]}${twoStages ? '' : ` · ${WIN_MODE_LABELS[config.winMode]}`}`

  return (
    <section
      className={`card scroll-mt-20 px-3 py-2.5 sm:px-3.5 ${
        complete
          ? stats.canAdvanceStage
            ? 'border-sky-400/30'
            : 'border-emerald-400/25'
          : 'border-amber-300/25'
      }`}
      aria-label="Progresso da premiação"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
            complete
              ? stats.canAdvanceStage
                ? 'border-sky-400/30 bg-sky-500/10 text-sky-300'
                : 'border-emerald-400/25 bg-emerald-500/10 text-emerald-300'
              : 'border-amber-300/30 bg-amber-300/10 text-amber-300'
          }`}
        >
          {complete ? <Check size={16} /> : <Trophy size={15} />}
        </span>

        <div className="min-w-0 flex-1 basis-44">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <h2 className="text-sm font-bold leading-tight text-white">
              {twoStages ? `Etapa ${stageNumber} de 2 · ` : ''}
              {stageLabel}
            </h2>
            {twoStages && stage === 'primary' && (
              <span className="text-[10px] font-semibold text-amber-200/85">
                → Cartela cheia ({config.fullWinnersTarget}{' '}
                {config.fullWinnersTarget === 1 ? 'ganhador' : 'ganhadores'})
              </span>
            )}
            {twoStages && stage === 'full' && (
              <span className="chip-sm border border-emerald-400/25 bg-emerald-400/10 text-emerald-300">
                Etapa final
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
            {complete
              ? stats.canAdvanceStage
                ? `Etapa ${stageNumber} concluída. Próxima etapa: Cartela cheia (${config.fullWinnersTarget} ${config.fullWinnersTarget === 1 ? 'ganhador' : 'ganhadores'}).`
                : 'Jogo concluído. Clique em Novo jogo para começar outro com as mesmas pessoas e cartelas novas.'
              : `O jogo continua com as mesmas cartelas até ${displayTarget} ${
                  displayTarget === 1 ? 'cartela bater' : 'cartelas baterem'
                } ${isFull ? 'a cartela cheia' : PATTERN_LABELS[currentPattern].toLowerCase()}.`}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          <div className="w-32 sm:w-36">
            <div className="flex items-baseline justify-between gap-1.5">
              <span className="whitespace-nowrap text-[9px] font-semibold uppercase tracking-[0.1em] text-slate-400">
                Ganhadores
              </span>
              <span className="whitespace-nowrap text-[13px] font-extrabold text-white tabular-nums">
                {Math.min(count, displayTarget)} de {displayTarget}
              </span>
            </div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className={`h-full rounded-full transition-[width] duration-500 ${
                  complete
                    ? stats.canAdvanceStage
                      ? 'bg-gradient-to-r from-sky-400 to-sky-500'
                      : 'bg-gradient-to-r from-emerald-400 to-emerald-500'
                    : 'bg-gradient-to-r from-amber-300 to-amber-500'
                }`}
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
          {complete &&
            (stats.canAdvanceStage ? (
              <button
                type="button"
                className="btn btn-primary h-8 shrink-0 px-3 text-[11px]"
                onClick={onAdvanceStage}
                disabled={advancing}
              >
                {advancing ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <ArrowRight size={13} />
                )}
                Continuar para cartela cheia
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-gold h-8 shrink-0 px-3 text-[11px]"
                onClick={onNewGameRequest}
              >
                <RefreshCw size={12} />
                Novo jogo
              </button>
            ))}
        </div>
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
  advancing,
  actionError,
  onDraw,
  onAdvanceStage,
  onNewGameRequest,
}: {
  session: PublicSession
  drawing: boolean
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
  const lastNumber = drawn.length ? drawn[drawn.length - 1] : null

  return (
    <section
      id="painel"
      className="card-gold scroll-mt-20 rounded-2xl p-3.5"
      aria-label="Pedra atual e controles do sorteio"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-amber-200/80">
          <Sparkles size={12} />
          Pedra atual
        </p>
        <span className="chip-sm border border-white/10 bg-white/[0.05] text-slate-300 tabular-nums">
          {stats.drawnCount} de {stats.totalNumbers}
        </span>
      </div>

      <div className="relative mt-1.5 flex h-56 items-center justify-center sm:h-64">
        <div className="pointer-events-none absolute h-48 w-48 rounded-full bg-amber-400/20 blur-3xl sm:h-56 sm:w-56" />
        <div className="pointer-events-none absolute h-44 w-44 rounded-full border border-amber-300/15 sm:h-52 sm:w-52" />
        <div className="pointer-events-none absolute h-52 w-52 rounded-full border border-dashed border-amber-300/10 sm:h-60 sm:w-60" />
        {lastNumber !== null ? (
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
              <Ball number={lastNumber} maxNumber={config.maxNumber} size="2xl" />
            </div>
          </motion.div>
        ) : (
          <div className="flex h-40 w-40 flex-col items-center justify-center rounded-full border-2 border-dashed border-amber-300/25 bg-amber-300/[0.04] text-amber-200/80 sm:h-48 sm:w-48">
            <Sparkles size={36} strokeWidth={1.6} />
            <span className="mt-1.5 text-xs font-semibold uppercase tracking-[0.16em]">
              Aguardando
            </span>
          </div>
        )}
      </div>

      {stageComplete ? (
        canAdvance ? (
          <button
            type="button"
            onClick={onAdvanceStage}
            disabled={advancing}
            className="btn btn-primary mt-2 h-11 w-full text-sm"
          >
            {advancing ? <Loader2 size={17} className="animate-spin" /> : <ArrowRight size={17} />}
            Continuar para cartela cheia
            {!advancing && <ChevronRight size={16} className="ml-auto opacity-80" />}
          </button>
        ) : (
          <button
            type="button"
            onClick={onNewGameRequest}
            className="btn btn-primary mt-2 h-11 w-full text-sm"
          >
            <RefreshCw size={16} />
            Novo jogo
            <ChevronRight size={16} className="ml-auto opacity-80" />
          </button>
        )
      ) : (
        <button
          type="button"
          onClick={onDraw}
          disabled={drawing || stats.remaining === 0}
          className="btn btn-primary mt-2 h-11 w-full text-sm"
        >
          {drawing ? (
            <Loader2 size={17} className="animate-spin" />
          ) : stats.remaining === 0 ? (
            <Check size={17} />
          ) : (
            <Play size={16} fill="currentColor" />
          )}
          {stats.remaining === 0
            ? 'Todas as pedras já saíram'
            : drawing
              ? 'Sorteando...'
              : 'Sortear próxima pedra'}
          {!drawing && stats.remaining > 0 && (
            <ChevronRight size={16} className="ml-auto opacity-80" />
          )}
        </button>
      )}

      {actionError && (
        <p role="alert" className="mt-2 text-[11px] font-medium leading-snug text-red-300">
          {actionError}
        </p>
      )}

      <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
        <span className="flex items-center gap-1.5 font-semibold text-slate-300">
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
        <span className="font-semibold text-slate-400 tabular-nums">
          {stats.remaining} restantes
        </span>
      </div>

      <div className="mt-2.5 border-t border-white/10 pt-2">
        <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-500">
          Últimas pedras
        </p>
        {drawn.length === 0 ? (
          <p className="mt-1 text-[11px] text-slate-500">Nenhuma pedra sorteada ainda.</p>
        ) : (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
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
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber-300/25 bg-amber-300/10 text-amber-300">
            <Sparkles size={14} />
          </span>
          <h2 className="whitespace-nowrap text-sm font-bold text-white">Últimas ocorrências</h2>
        </div>
        <span className="chip-sm shrink-0 border border-emerald-400/25 bg-emerald-400/10 text-emerald-300">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
          Ao vivo
        </span>
      </div>

      <ul className="mt-2 max-h-[176px] space-y-1 overflow-y-auto pr-1 xl:max-h-[196px]">
        {top.map((entry) => {
          const iconClass =
            entry.kind === 'winner'
              ? entry.full
                ? 'border-amber-300/45 bg-gradient-to-br from-amber-300/25 to-amber-500/10 text-amber-200'
                : 'border-amber-300/30 bg-amber-300/10 text-amber-300'
              : entry.kind === 'join'
                ? 'border-sky-400/25 bg-sky-500/10 text-sky-300'
                : entry.kind === 'start'
                  ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-300'
                  : 'border-white/10 bg-white/[0.05] text-slate-300'
          return (
            <li
              key={entry.id}
              className="flex items-start gap-2 rounded-lg border border-white/[0.04] bg-white/[0.025] px-2 py-1.5"
            >
              <span className="mt-0.5 w-9 shrink-0 text-[10.5px] font-semibold tabular-nums text-slate-500">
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
                  <p className="flex flex-wrap items-center gap-1.5 text-xs font-semibold leading-snug text-slate-200">
                    Pedra sorteada
                    <span className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#071426] px-1.5 py-0.5 text-[11px] font-extrabold text-white tabular-nums">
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
                          : 'text-amber-200'
                        : entry.kind === 'join'
                          ? 'text-sky-200'
                          : 'text-emerald-200'
                    }`}
                  >
                    {entry.title}
                  </p>
                )}
                {entry.detail && (
                  <p className="mt-0.5 truncate text-[11px] leading-snug text-slate-400">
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
      <p className="flex items-center gap-1.5 whitespace-nowrap text-xs font-bold text-amber-50">
        <QrCode size={14} className="text-amber-300" />
        Participe pelo celular
      </p>
      <span className="chip-sm shrink-0 border border-white/10 bg-white/[0.05] text-slate-300">
        <Wifi size={10} />
        LAN
      </span>
    </div>
  )

  return (
    <section
      id="acesso"
      className="card-gold flex h-full scroll-mt-20 flex-col justify-center rounded-2xl p-2.5 sm:p-3"
      aria-label="Acesso dos participantes"
    >
      {netError ? (
        <>
          {headerLine}
          <p className="mt-2 rounded-lg border border-red-400/30 bg-red-500/10 px-2.5 py-2 text-[11px] leading-snug text-red-200">
            Não foi possível consultar os IPs da rede local. Recarregue a página.
          </p>
        </>
      ) : network && !ip ? (
        <>
          {headerLine}
          <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-amber-300/25 bg-amber-300/[0.07] px-2.5 py-2 text-[11px] leading-snug text-amber-100">
            <WifiOff size={13} className="mt-0.5 shrink-0" />
            <p>Nenhum IP local detectado. Conecte o PC ao Wi-Fi ou à Ethernet e recarregue a página.</p>
          </div>
        </>
      ) : ip && joinUrl ? (
        <div className="flex items-center gap-3">
          <div
            className="shrink-0 rounded-xl bg-white p-1.5 shadow-[0_0_28px_-10px_rgba(245,196,81,0.7)] ring-1 ring-amber-300/50"
            title="Escaneie para entrar. Os celulares precisam estar no mesmo Wi-Fi/rede; se o link não abrir, permita o Node.js no firewall do Windows para redes privadas."
          >
            <QRCodeSVG
              value={joinUrl}
              size={76}
              bgColor="#ffffff"
              fgColor="#071426"
              level="M"
              marginSize={0}
            />
          </div>
          <div className="min-w-0 flex-1">
            {headerLine}
            <div className="mt-1 flex items-center gap-1">
              <span className="font-mono text-[22px] font-black leading-none tracking-[0.14em] text-amber-200">
                {code}
              </span>
              <button
                type="button"
                onClick={() => handleCopy('code', code)}
                className="btn btn-ghost h-6 w-6 shrink-0 p-0"
                aria-label="Copiar código"
                title="Copiar código"
              >
                {copied === 'code' ? (
                  <Check size={13} className="text-emerald-300" />
                ) : (
                  <Copy size={13} />
                )}
              </button>
              <span className="ml-auto truncate text-[10px] text-slate-400" aria-live="polite">
                {copied === 'link' ? 'Link copiado!' : copied === 'code' ? 'Copiado!' : ''}
              </span>
            </div>
            <div className="mt-1.5 flex items-center gap-0.5 rounded-lg border border-amber-300/25 bg-[#071426]/90 pl-2 pr-1 py-0.5">
              <a
                href={joinUrl}
                target="_blank"
                rel="noreferrer"
                className="min-w-0 flex-1 truncate font-mono text-[10px] font-semibold text-amber-200 underline-offset-2 hover:underline"
                title={joinUrl}
              >
                {joinUrl.replace(/^https?:\/\//, '')}
              </a>
              <button
                type="button"
                onClick={() => handleCopy('link', joinUrl)}
                className="btn btn-ghost h-6 w-6 shrink-0 p-0"
                aria-label="Copiar link"
                title="Copiar link"
              >
                {copied === 'link' ? (
                  <Check size={12} className="text-emerald-300" />
                ) : (
                  <Copy size={12} />
                )}
              </button>
              <a
                href={joinUrl}
                target="_blank"
                rel="noreferrer"
                className="btn btn-ghost h-6 w-6 shrink-0 p-0"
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
                className="mt-1.5 h-7 w-full rounded-lg border border-white/10 bg-[#071426] px-2 text-[10px] text-slate-300 focus:border-amber-300/60 focus:outline-none"
              >
                {network.addresses.map((addr) => (
                  <option key={`${addr.interface}-${addr.address}`} value={addr.address} className="bg-[#071426]">
                    {addr.address} — {addr.interface}
                  </option>
                ))}
              </select>
            ) : network && network.addresses.length === 1 ? (
              <p className="mt-1 truncate text-[10px] text-slate-500">
                IP: <span className="font-mono text-slate-400">{network.addresses[0].address}</span>{' '}
                ({network.addresses[0].interface})
              </p>
            ) : null}
          </div>
        </div>
      ) : (
        <>
          {headerLine}
          <p className="mt-2 text-[11px] text-slate-400">Detectando rede local...</p>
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
          className="field h-10 w-full max-w-xs text-base font-bold text-amber-100 sm:max-w-sm sm:text-lg"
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
          <p role="alert" className="w-full text-[11px] font-medium text-red-300">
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
  const { session, loading, connected, error, refresh } = useLiveSession()
  const celebration = useBingoAnnouncement(session?.stats.winnersCount)
  const [drawing, setDrawing] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [resetOpen, setResetOpen] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [newGameOpen, setNewGameOpen] = useState(false)
  const [startingNewGame, setStartingNewGame] = useState(false)
  const [advancing, setAdvancing] = useState(false)

  async function handleDraw() {
    if (drawing) return
    setDrawing(true)
    setActionError(null)
    try {
      await api.draw()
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
    <Layout wide>
      <ConfettiBurst key={celebration} burstKey={celebration} />
      <OperatorDashboard
        session={session}
        connected={connected}
        drawing={drawing}
        advancing={advancing}
        actionError={actionError}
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
  connected,
  drawing,
  advancing,
  actionError,
  onDraw,
  onAdvanceStage,
  onNewGameRequest,
  onResetRequest,
  onRefresh,
}: {
  session: PublicSession
  connected: boolean
  drawing: boolean
  advancing: boolean
  actionError: string | null
  onDraw: () => void
  onAdvanceStage: () => void
  onNewGameRequest: () => void
  onResetRequest: () => void
  onRefresh: () => void
}) {
  const isCards = session.mode === 'cards'
  const { drawn, stats, config, winners, participants } = session
  const stage = session.stage ?? 'primary'
  const pattern = effectiveStagePattern(config, stage)
  const isFull = pattern === 'full'
  const progress = percent(stats.drawnCount, stats.totalNumbers)
  const columnSize = config.columnSize || columnSizeOf(config.maxNumber)
  const nearHint = NEAR_HINTS[pattern].replace(/^cartelas /, '')

  return (
    <div className="space-y-3">
      {/* Cabeçalho compacto */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5">
          <EditableTitle title={session.title} onRefresh={onRefresh} />
          <span className="hidden h-4 w-px bg-white/10 sm:block" aria-hidden="true" />
          <span
            className={`chip-sm border ${
              isCards
                ? 'border-violet-400/25 bg-violet-500/10 text-violet-200'
                : 'border-sky-400/25 bg-sky-500/10 text-sky-200'
            }`}
          >
            {MODE_LABELS[session.mode]}
          </span>
          <span className="chip-sm border border-amber-300/30 bg-amber-300/10 text-amber-100 tabular-nums">
            Jogo {session.gameNumber}
          </span>
          {isCards && (
            <span
              className="chip-sm border border-white/10 bg-white/[0.05] text-slate-300"
              title={PATTERN_HINTS[pattern]}
            >
              {PATTERN_LABELS[pattern]}
            </span>
          )}
          {isCards && !isFull && (
            <span className="chip-sm border border-white/10 bg-white/[0.05] text-slate-300">
              {WIN_MODE_LABELS[config.winMode]}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`chip-sm border ${
              connected
                ? 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300'
                : 'border-amber-300/25 bg-amber-300/10 text-amber-200'
            }`}
            title={
              connected
                ? 'Atualizações em tempo real conectadas'
                : 'Reconectando ao servidor do bingo...'
            }
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                connected ? 'bg-emerald-400' : 'animate-pulse bg-amber-300'
              }`}
            />
            {connected ? 'Tempo real' : 'Reconectando'}
          </span>
          {isCards && (
            <button
              type="button"
              className="btn btn-outline h-8 border-amber-300/30 px-3 text-[11px] text-amber-100"
              onClick={onNewGameRequest}
            >
              <RefreshCw size={13} />
              Novo jogo
            </button>
          )}
          <button
            type="button"
            className="btn btn-danger-outline h-8 px-3 text-[11px]"
            onClick={onResetRequest}
            title={isCards ? 'Encerra a sala e cria outra com novo código' : 'Recomeça o sorteio'}
          >
            <RotateCcw size={13} />
            Recomeçar
          </button>
        </div>
      </div>

      {/* Linha superior: estatísticas + QR */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-12">
        <div
          className={`col-span-2 grid gap-2.5 ${
            isCards
              ? 'grid-cols-2 sm:grid-cols-4 lg:col-span-8'
              : 'grid-cols-3 lg:col-span-12'
          }`}
        >
          {isCards ? (
            <>
              <StatCard
                label="Pedras sorteadas"
                accentClass="border-sky-400/20"
                value={
                  <>
                    {stats.drawnCount}
                    <span className="text-base font-bold text-slate-500">/{stats.totalNumbers}</span>
                  </>
                }
                hint={`${progress}% · ${stats.remaining} restantes`}
                icon={<CircleDot size={17} />}
                iconClass="border-sky-400/25 bg-sky-500/10 text-sky-300"
              >
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-300 to-amber-500 transition-[width] duration-500"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </StatCard>
              <StatCard
                label="Participantes"
                accentClass="border-emerald-400/20"
                value={stats.participantsCount}
                hint="pessoas na sala"
                icon={<Users size={17} />}
                iconClass="border-emerald-400/25 bg-emerald-500/10 text-emerald-300"
              />
              <StatCard
                label="Cartelas"
                accentClass="border-violet-400/20"
                value={stats.cardsCount}
                hint="cartelas distribuídas"
                icon={<LayoutGrid size={17} />}
                iconClass="border-violet-400/25 bg-violet-500/10 text-violet-300"
              />
              <StatCard
                label="Perto do bingo"
                accentClass="border-amber-300/25"
                value={stats.nearBingoCount}
                hint={nearHint}
                icon={<Trophy size={17} />}
                iconClass="border-amber-300/30 bg-amber-300/10 text-amber-300"
                highlight={stats.nearBingoCount > 0}
              />
            </>
          ) : (
            <>
              <StatCard
                label="Pedras sorteadas"
                accentClass="border-sky-400/20"
                value={
                  <>
                    {stats.drawnCount}
                    <span className="text-base font-bold text-slate-500">/{stats.totalNumbers}</span>
                  </>
                }
                hint={`${progress}% da urna`}
                icon={<CircleDot size={17} />}
                iconClass="border-sky-400/25 bg-sky-500/10 text-sky-300"
              >
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-300 to-amber-500 transition-[width] duration-500"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </StatCard>
              <StatCard
                label="Restantes"
                accentClass="border-violet-400/20"
                value={stats.remaining}
                hint="na urna"
                icon={<Dices size={17} />}
                iconClass="border-violet-400/25 bg-violet-500/10 text-violet-300"
              />
              <StatCard
                label="Total de casas"
                accentClass="border-amber-300/20"
                value={config.maxNumber}
                hint={`5 colunas × ${columnSize}`}
                icon={<Hash size={17} />}
                iconClass="border-amber-300/30 bg-amber-300/10 text-amber-300"
              />
            </>
          )}
        </div>
        {isCards && session.code && (
          <div className="col-span-2 lg:col-span-4">
            <AccessPanel code={session.code} />
          </div>
        )}
      </div>

      {/* Área principal: participantes à esquerda, mesa no centro, pedra/ocorrências à direita */}
      <div
        className={`flex flex-col gap-3 lg:grid lg:items-start ${
          isCards
            ? 'lg:grid-cols-[240px_minmax(0,1fr)_310px] xl:grid-cols-[270px_minmax(0,1fr)_340px]'
            : 'lg:grid-cols-[minmax(0,1fr)_310px] xl:grid-cols-[minmax(0,1fr)_340px]'
        }`}
      >
        {isCards && (
          <div className="order-4 lg:order-none lg:col-start-1 lg:row-start-1">
            <ParticipantsPanel participants={participants} code={session.code} />
          </div>
        )}

        <div
          className={`contents lg:order-none lg:row-start-1 lg:flex lg:min-w-0 lg:flex-col lg:gap-3 ${
            isCards ? 'lg:col-start-2' : 'lg:col-start-1'
          }`}
        >
          {isCards && (
            <div className="order-1 lg:order-none">
              <StagePanel
                session={session}
                advancing={advancing}
                onAdvanceStage={onAdvanceStage}
                onNewGameRequest={onNewGameRequest}
              />
            </div>
          )}
          <div className="order-3 lg:order-none">
            <section
              id="mesa"
              className="card scroll-mt-20 p-3 sm:p-3.5"
              aria-label="Mesa de bingo"
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber-300/25 bg-amber-300/10 text-amber-300">
                    <Dices size={14} />
                  </span>
                  <div>
                    <h2 className="text-[13px] font-bold leading-tight text-white">Mesa de bingo</h2>
                    <p className="text-[11px] leading-tight text-slate-400">
                      Cada pedra ocupa a casa da sua letra conforme é sorteada.
                    </p>
                  </div>
                </div>
                <span className="chip-sm border border-white/10 bg-white/[0.05] text-slate-300 tabular-nums">
                  {stats.drawnCount} de {stats.totalNumbers} pedras
                </span>
              </div>
              <Board drawn={drawn} maxNumber={config.maxNumber} />
            </section>
          </div>
        </div>

        <div
          className={`contents lg:order-none lg:row-start-1 lg:flex lg:min-w-0 lg:flex-col lg:gap-3 ${
            isCards ? 'lg:col-start-3' : 'lg:col-start-2'
          }`}
        >
          <div className="order-2 lg:order-none">
            <BallCard
              session={session}
              drawing={drawing}
              advancing={advancing}
              actionError={actionError}
              onDraw={onDraw}
              onAdvanceStage={onAdvanceStage}
              onNewGameRequest={onNewGameRequest}
            />
          </div>
          {isCards && winners.length > 0 && (
            <div className="order-5 lg:order-none">
              <WinnersPanel session={session} />
            </div>
          )}
          <div className="order-6 lg:order-none">
            <OccurrencesFeed session={session} />
          </div>
        </div>
      </div>
    </div>
  )
}
