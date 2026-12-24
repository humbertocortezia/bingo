import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import {
  AlertTriangle,
  ChevronDown,
  Dices,
  History,
  Loader2,
  QrCode,
  RefreshCw,
  Search,
  Trophy,
  X,
} from 'lucide-react'
import { Layout } from '../components/Layout'
import { MiniCard } from '../components/MiniCard'
import { api } from '../lib/api'
import {
  MODE_LABELS,
  PATTERN_LABELS,
  PATTERN_OPTIONS,
  configLabel,
  describePrize,
  letterFor,
  normalizePattern,
  styleForNumber,
} from '../lib/bingo'
import { formatDateTime, formatTime } from '../lib/format'
import type { ArchivedSession, HistorySummary, Pattern } from '../lib/types'

type PrizeFilter = 'all' | 'draw' | Pattern

const PRIZE_FILTERS: { value: PrizeFilter; label: string }[] = [
  { value: 'all', label: 'Todas as premiações' },
  { value: 'draw', label: 'Só sorteio' },
  ...PATTERN_OPTIONS.map((pattern): { value: PrizeFilter; label: string } => ({
    value: pattern,
    label: PATTERN_LABELS[pattern],
  })),
]

// Normaliza texto para busca (sem acento, minúsculo).
function searchKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
}

function HistoryDetail({ session }: { session: ArchivedSession }) {
  const isCards = session.mode === 'cards'

  return (
    <div className="space-y-5">
      {isCards && session.winners.length > 0 && (
        <div>
          <h3 className="section-title">Cartelas vencedoras</h3>
          <div className="mt-2.5 space-y-3">
            {session.winners.map((winner) => {
              const winPattern = normalizePattern(winner.pattern)
              return (
                <div
                  key={`${winner.cardId}-${winner.stage ?? 'primary'}-${winner.at}`}
                  className="flex flex-col gap-3 rounded-xl border border-amber-300/20 bg-gradient-to-br from-amber-300/[0.07] to-transparent p-3 sm:flex-row sm:items-center"
                >
                  <MiniCard
                    numbers={winner.cardNumbers}
                    winningLines={winner.lines}
                    full={winPattern === 'full'}
                  />
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                      <Trophy size={14} className="shrink-0 text-amber-800" />
                      <span className="truncate">{winner.participantName}</span>
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-700">
                      <span className="font-semibold text-amber-800">
                        {describePrize(winPattern, winner.lines)}
                      </span>{' '}
                      · fechou na pedra{' '}
                      <strong className="font-semibold text-slate-900">
                        {winner.ballLetter} {winner.ballNumber}
                      </strong>{' '}
                      · {formatTime(winner.at)}
                    </p>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {isCards && session.winners.length === 0 && (
        <p className="rounded-xl border border-slate-300/10 bg-slate-900/[0.03] px-3 py-2 text-xs text-slate-700">
          Ninguém bateu bingo nesta rodada.
        </p>
      )}

      <div>
        <h3 className="section-title">Pedras sorteadas ({session.drawn.length})</h3>
        {session.drawn.length === 0 ? (
          <p className="mt-2 text-xs text-slate-700">Nenhuma pedra foi sorteada.</p>
        ) : (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {session.drawn.map((number, index) => {
              const col = styleForNumber(number, session.config.maxNumber)
              return (
                <span
                  key={number}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300/10 bg-slate-900/[0.04] px-2 py-1 text-xs font-bold text-slate-700 tabular-nums"
                  title={`${index + 1}ª pedra`}
                >
                  <span className="text-[10px] font-medium text-slate-700">{index + 1}º</span>
                  <span style={{ color: col.color }}>
                    {letterFor(number, session.config.maxNumber)}
                  </span>
                  {number}
                </span>
              )
            })}
          </div>
        )}
      </div>

      {isCards && (
        <div>
          <h3 className="section-title">Participantes ({session.participants.length})</h3>
          {session.participants.length === 0 ? (
            <p className="mt-2 text-xs text-slate-700">Nenhum participante entrou.</p>
          ) : (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {session.participants.map((participant) => (
                <span
                  key={participant.name}
                  className={`chip ${
                    participant.status === 'won'
                      ? 'border border-amber-300/35 bg-amber-300/10 text-amber-800'
                      : 'chip-dark'
                  }`}
                >
                  {participant.status === 'won' && <Trophy size={11} />}
                  {participant.name}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export function HistoryPage() {
  const [sessions, setSessions] = useState<HistorySummary[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [details, setDetails] = useState<Record<string, ArchivedSession>>({})
  const [detailErrors, setDetailErrors] = useState<Record<string, string>>({})
  const [detailLoadingId, setDetailLoadingId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [prizeFilter, setPrizeFilter] = useState<PrizeFilter>('all')

  const loadHistory = useCallback(() => {
    setLoading(true)
    setError(null)
    api
      .getHistory()
      .then((res) => setSessions(res.sessions))
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Não foi possível carregar o histórico.')
      })
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    loadHistory()
  }, [loadHistory])

  const filteredSessions = useMemo(() => {
    if (!sessions) return []
    const key = searchKey(query.trim())
    return sessions.filter((item) => {
      const prizeKey: PrizeFilter =
        item.mode === 'draw' ? 'draw' : normalizePattern(item.config.pattern)
      if (prizeFilter !== 'all' && prizeKey !== prizeFilter) return false
      if (!key) return true
      const haystack = searchKey(
        [
          item.title,
          item.code ?? '',
          `jogo ${item.gameNumber}`,
          String(item.gameNumber),
          MODE_LABELS[item.mode],
          item.mode === 'draw' ? 'só sorteio' : configLabel(item.config),
          ...item.participants,
          ...item.winners.map((winner) => winner.participantName),
          formatDateTime(item.startedAt),
          formatDateTime(item.endedAt),
        ].join(' '),
      )
      return haystack.includes(key)
    })
  }, [sessions, query, prizeFilter])

  function clearFilters() {
    setQuery('')
    setPrizeFilter('all')
  }

  async function toggle(id: string) {
    if (expandedId === id) {
      setExpandedId(null)
      return
    }
    setExpandedId(id)
    if (details[id]) return

    setDetailLoadingId(id)
    setDetailErrors((prev) => {
      const next = { ...prev }
      delete next[id]
      return next
    })
    try {
      const res = await api.getHistorySession(id)
      setDetails((prev) => ({ ...prev, [id]: res.session }))
    } catch (err) {
      setDetailErrors((prev) => ({
        ...prev,
        [id]: err instanceof Error ? err.message : 'Falha ao carregar os detalhes.',
      }))
    } finally {
      setDetailLoadingId((current) => (current === id ? null : current))
    }
  }

  return (
    <Layout>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-black tracking-tight text-slate-900 sm:text-2xl">
            Histórico de <span className="gold-text">jogos</span>
          </h1>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-700">
            Cada jogo encerrado com “Novo jogo” ou “Recomeçar” (ou substituído por um novo bingo)
            fica guardado aqui com as pedras sorteadas, participantes e vencedores.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-outline h-9"
          onClick={loadHistory}
          disabled={loading}
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          Atualizar
        </button>
      </div>

      {sessions !== null && sessions.length > 0 && (
        <div className="mt-4">
          <div className="card flex flex-col gap-2.5 p-3 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1">
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-amber-800/70"
                aria-hidden="true"
              />
              <label htmlFor="history-search" className="sr-only">
                Buscar no histórico
              </label>
              <input
                id="history-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Buscar por título, participante, código, prêmio..."
                className="field h-9 pl-9 pr-9 text-sm"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Limpar busca"
                  className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-slate-700 hover:bg-white/10 hover:text-amber-800"
                >
                  <X size={14} />
                </button>
              )}
            </div>
            <div className="sm:w-52">
              <label htmlFor="history-prize" className="sr-only">
                Filtrar por premiação
              </label>
              <select
                id="history-prize"
                value={prizeFilter}
                onChange={(event) => setPrizeFilter(event.target.value as PrizeFilter)}
                className="field h-9 text-sm"
              >
                {PRIZE_FILTERS.map((option) => (
                  <option key={option.value} value={option.value} className="bg-slate-100">
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <p className="mt-2 text-xs text-slate-700" aria-live="polite">
            {filteredSessions.length === sessions.length
              ? `${sessions.length} ${sessions.length === 1 ? 'jogo arquivado' : 'jogos arquivados'}`
              : `${filteredSessions.length} de ${sessions.length} jogos`}
          </p>
        </div>
      )}

      <div className="mt-4">
        {loading && sessions === null && (
          <div className="flex min-h-[30vh] flex-col items-center justify-center gap-3 text-slate-700">
            <Loader2 size={22} className="animate-spin text-amber-800" />
            <p className="text-sm font-medium">Carregando histórico...</p>
          </div>
        )}

        {error && sessions === null && (
          <div className="card flex flex-col items-center p-6 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-red-400/25 bg-red-500/10 text-red-800">
              <AlertTriangle size={20} />
            </span>
            <h2 className="mt-3 text-base font-bold text-slate-900">
              Não foi possível carregar o histórico
            </h2>
            <p className="mt-1 max-w-md text-sm text-slate-700">{error}</p>
            <button type="button" className="btn btn-primary mt-4 h-10" onClick={loadHistory}>
              <RefreshCw size={15} />
              Tentar novamente
            </button>
          </div>
        )}

        {sessions !== null && sessions.length === 0 && (
          <div className="card flex flex-col items-center p-6 text-center sm:p-8">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-300/25 bg-amber-300/10 text-amber-800">
              <History size={22} />
            </span>
            <h2 className="mt-3.5 text-base font-bold text-slate-900">
              Nenhum jogo arquivado ainda
            </h2>
            <p className="mt-1.5 max-w-md text-sm leading-relaxed text-slate-700">
              Quando o operador clicar em “Novo jogo”, “Recomeçar” ou criar um novo bingo, o jogo
              encerrado aparece aqui.
            </p>
            <Link to="/" className="btn btn-primary mt-4 h-10">
              Criar um bingo
            </Link>
          </div>
        )}

        {sessions !== null && sessions.length > 0 && (
          <>
            {error && (
              <p
                role="alert"
                className="mb-3 rounded-xl border border-amber-300/25 bg-amber-300/[0.07] px-3 py-2 text-xs text-amber-800"
              >
                {error}
              </p>
            )}

            {filteredSessions.length === 0 ? (
              <div className="card flex flex-col items-center p-6 text-center">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-slate-300/10 bg-slate-900/[0.05] text-amber-800">
                  <Search size={19} />
                </span>
                <h2 className="mt-3 text-base font-bold text-slate-900">Nenhum jogo encontrado</h2>
                <p className="mt-1 text-sm text-slate-700">
                  Tente outro nome, código ou limpe os filtros.
                </p>
                <button type="button" className="btn btn-outline mt-4 h-9" onClick={clearFilters}>
                  <X size={14} />
                  Limpar filtros
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredSessions.map((item) => {
                  const isCards = item.mode === 'cards'
                  const expanded = expandedId === item.id
                  const detail = details[item.id]
                  const detailError = detailErrors[item.id]
                  const detailLoading = detailLoadingId === item.id

                  return (
                    <article key={item.id} className="card overflow-hidden">
                      <button
                        type="button"
                        onClick={() => toggle(item.id)}
                        aria-expanded={expanded}
                        className="flex w-full items-start gap-3 p-4 text-left transition-colors hover:bg-slate-900/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-300/50 sm:p-5"
                      >
                        <span
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                            isCards
                              ? 'border-violet-400/25 bg-violet-500/10 text-violet-800'
                              : 'border-sky-400/25 bg-sky-500/10 text-sky-800'
                          }`}
                        >
                          {isCards ? <QrCode size={18} /> : <Dices size={18} />}
                        </span>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <p className="text-sm font-bold text-amber-800">{item.title}</p>
                            <span className="chip bg-gradient-to-b from-amber-200 to-amber-400 px-2.5 py-0.5 text-[11px] font-extrabold text-[#1b1302] tabular-nums">
                              Jogo {item.gameNumber}
                            </span>
                          </div>

                          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                            <p className="text-xs font-semibold text-slate-700">
                              {formatDateTime(item.startedAt)}
                            </p>
                            <span
                              className={`chip ${
                                isCards
                                  ? 'border border-violet-400/25 bg-violet-500/10 text-violet-800'
                                  : 'border border-sky-400/25 bg-sky-500/10 text-sky-800'
                              }`}
                            >
                              {MODE_LABELS[item.mode]}
                            </span>
                            <span className="chip chip-dark">{item.stats.totalNumbers} pedras</span>
                            {isCards && (
                              <span className="chip chip-dark">{configLabel(item.config)}</span>
                            )}
                            {item.code && (
                              <span className="chip border border-amber-300/25 bg-slate-100 font-mono tracking-wider text-amber-800/90">
                                {item.code}
                              </span>
                            )}
                          </div>

                          <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                            Encerrado em {formatDateTime(item.endedAt)} · {item.stats.drawnCount}{' '}
                            {item.stats.drawnCount === 1 ? 'pedra sorteada' : 'pedras sorteadas'}
                            {isCards
                              ? ` · ${item.stats.participantsCount} ${
                                  item.stats.participantsCount === 1
                                    ? 'participante'
                                    : 'participantes'
                                }`
                              : ''}
                            {isCards
                              ? ` · ${item.winners.length} ${
                                  item.winners.length === 1 ? 'vencedor' : 'vencedores'
                                }`
                              : ''}
                          </p>

                          {item.winners.length > 0 && (
                            <p className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs font-semibold text-amber-800">
                              <Trophy size={13} className="shrink-0 text-amber-800" />
                              {[
                                ...new Set(item.winners.map((winner) => winner.participantName)),
                              ].join(', ')}
                            </p>
                          )}
                        </div>

                        <ChevronDown
                          size={18}
                          className={`mt-1 shrink-0 text-amber-800/70 transition-transform duration-200 ${
                            expanded ? 'rotate-180' : ''
                          }`}
                          aria-hidden="true"
                        />
                      </button>

                      <AnimatePresence initial={false}>
                        {expanded && (
                          <motion.div
                            key="detail"
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.22, ease: 'easeOut' }}
                            className="overflow-hidden"
                          >
                            <div className="border-t border-amber-300/10 px-4 py-4 sm:px-5 sm:py-5">
                              {detailLoading && !detail && (
                                <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
                                  <Loader2 size={15} className="animate-spin text-amber-800" />
                                  Carregando detalhes...
                                </div>
                              )}
                              {detailError && !detail && (
                                <p className="rounded-xl border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-800">
                                  {detailError}
                                </p>
                              )}
                              {detail && <HistoryDetail session={detail} />}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </article>
                  )
                })}
              </div>
            )}
          </>
        )}
      </div>
    </Layout>
  )
}
