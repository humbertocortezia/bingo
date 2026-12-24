import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import {
  ArrowRight,
  CheckCircle2,
  Dices,
  Info,
  KeyRound,
  Loader2,
  Minus,
  Play,
  Plus,
  QrCode,
  Star,
  Wifi,
} from 'lucide-react'
import { Layout } from '../components/Layout'
import { Segmented } from '../components/Segmented'
import { api } from '../lib/api'
import {
  LETTERS,
  MODE_LABELS,
  PATTERN_LABELS,
  PATTERN_HINTS,
  WIN_MODE_HINTS,
  columnRange,
  configLabel,
} from '../lib/bingo'
import { loadParticipant } from '../lib/storage'
import { useLiveSession } from '../lib/useLiveSession'
import type { Mode, Pattern, WinMode } from '../lib/types'

const MODE_OPTIONS: { value: Mode; title: string; description: string; icon: typeof QrCode }[] = [
  {
    value: 'cards',
    title: 'Com cartelas',
    description: 'Gera código, QR code e cartelas digitais marcadas automaticamente.',
    icon: QrCode,
  },
  {
    value: 'draw',
    title: 'Só sorteio',
    description: 'Apenas a mesa, o sorteio das pedras e o histórico do operador.',
    icon: Dices,
  },
]

const STEPS = [
  {
    title: 'Crie o bingo.',
    text: 'Escolha entre só sortear pedras ou distribuir cartelas, o limite de números, a premiação (terno, quadra, quina ou cartela cheia), a direção, a meta de ganhadores e se o jogo continua para a cartela cheia.',
  },
  {
    title: 'Compartilhe a tela.',
    text: 'No modo com cartelas, o painel mostra o código, o link da rede local e o QR code para os celulares.',
  },
  {
    title: 'Acompanhe ao vivo.',
    text: 'O sistema contabiliza os ganhadores até a meta. Ao bater, o operador clica em Continuar para a cartela cheia (se configurado) ou em Novo jogo para manter todos e distribuir cartelas novas.',
  },
]

function NumberStepper({
  id,
  ariaLabel,
  value,
  onChange,
  min = 1,
  max = 99,
}: {
  id: string
  ariaLabel: string
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
}) {
  return (
    <div className="inline-flex shrink-0 items-center rounded-xl border border-slate-300/10 bg-slate-100 p-0.5 shadow-[inset_0_1px_2px_rgba(0,0,0,0.35)]">
      <button
        type="button"
        aria-label={`${ariaLabel}: diminuir`}
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={value <= min}
        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-700 transition-colors hover:bg-slate-900/[0.08] hover:text-amber-800 disabled:opacity-35 disabled:hover:bg-transparent"
      >
        <Minus size={14} />
      </button>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={value}
        onChange={(event) => {
          const parsed = Number(event.target.value)
          if (!Number.isInteger(parsed)) return
          onChange(Math.min(max, Math.max(min, parsed)))
        }}
        aria-label={ariaLabel}
        className="h-8 w-11 appearance-none border-0 bg-transparent p-0 text-center text-base font-extrabold tabular-nums text-slate-900 focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
      <button
        type="button"
        aria-label={`${ariaLabel}: aumentar`}
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={value >= max}
        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-700 transition-colors hover:bg-slate-900/[0.08] hover:text-amber-800 disabled:opacity-35 disabled:hover:bg-transparent"
      >
        <Plus size={14} />
      </button>
    </div>
  )
}

export function HomePage() {
  const navigate = useNavigate()
  const { session } = useLiveSession()
  const [stored] = useState(() => loadParticipant())

  const [mode, setMode] = useState<Mode>('cards')
  const [maxNumber, setMaxNumber] = useState(75)
  const [title, setTitle] = useState('')
  const [winMode, setWinMode] = useState<WinMode>('both')
  const [pattern, setPattern] = useState<Pattern>('quina')
  const [winnersTarget, setWinnersTarget] = useState(1)
  const [continueToFull, setContinueToFull] = useState(false)
  const [fullWinnersTarget, setFullWinnersTarget] = useState(1)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)

  const [code, setCode] = useState('')
  const [joinError, setJoinError] = useState<string | null>(null)

  const activeSession = session ?? null
  const canResumeCard =
    !!stored && !!activeSession && activeSession.mode === 'cards' && activeSession.code === stored.code
  const rangeText = LETTERS.map((letter, index) => {
    const [start, end] = columnRange(index, maxNumber)
    return `${letter} ${start}–${end}`
  }).join(' · ')

  async function handleCreate(event: FormEvent) {
    event.preventDefault()
    if (creating) return
    setCreating(true)
    setCreateError(null)
    try {
      const { session: created } = await api.createSession({
        mode,
        maxNumber,
        title: title.trim() || undefined,
        pattern: mode === 'cards' ? pattern : undefined,
        winMode: mode === 'cards' && pattern !== 'full' ? winMode : undefined,
        winnersTarget: mode === 'cards' ? winnersTarget : undefined,
        continueToFull: mode === 'cards' && pattern !== 'full' ? continueToFull : undefined,
        fullWinnersTarget:
          mode === 'cards' && pattern !== 'full' && continueToFull ? fullWinnersTarget : undefined,
      })
      navigate('/operador', { state: { roomId: mode === 'cards' ? created.id : null } })
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Não foi possível criar o bingo.')
    } finally {
      setCreating(false)
    }
  }

  function handleJoin(event: FormEvent) {
    event.preventDefault()
    const clean = code.trim().toUpperCase()
    if (!/^[A-Z0-9]{6}$/.test(clean)) {
      setJoinError('Digite o código de 6 caracteres que aparece na tela do operador.')
      return
    }
    navigate(`/entrar/${clean}`)
  }

  return (
    <Layout wide className="setup-layout">
      <div className="mx-auto max-w-7xl">
        <div className="relative mb-5 max-w-3xl">
          <div className="pointer-events-none absolute -left-20 -top-24 -z-10 h-64 w-64 rounded-full bg-amber-400/10 blur-3xl" />
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/25 bg-amber-300/[0.08] px-2.5 py-1 text-[11px] font-semibold text-amber-800">
            <Wifi size={12} />
            Roda no seu PC · acesso pela rede local, sem internet
          </span>
          <h1 className="mt-3 text-[30px] font-black leading-[1.08] tracking-tight text-slate-900 sm:text-[42px]">
            Configure seu <span className="gold-text">bingo</span>
          </h1>
          <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-slate-700 sm:text-[15px]">
            Escolha o tipo de jogo e a premiação. Com cartelas digitais, os participantes entram pelo celular na rede local.
          </p>
        </div>

        {activeSession && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            className="card-gold mb-5 flex flex-col gap-3 rounded-2xl p-3.5 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-300 to-amber-500 text-[#1f1503] shadow-[0_8px_18px_-10px_rgba(245,196,81,0.8)]">
                <Play size={14} fill="currentColor" />
              </span>
              <div>
                <p className="text-sm font-bold text-amber-800">Bingo em andamento</p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-700">
                  {activeSession.title} · Modo {MODE_LABELS[activeSession.mode]}
                  {activeSession.mode === 'cards' ? ` · ${configLabel(activeSession.config)}` : ''} ·{' '}
                  {activeSession.config.maxNumber} pedras · Jogo {activeSession.gameNumber ?? 1} ·{' '}
                  {activeSession.stats.drawnCount} sorteadas
                  {activeSession.code ? ` · código ${activeSession.code}` : ''}
                  {activeSession.stats.participantsCount > 0
                    ? ` · ${activeSession.stats.participantsCount} participantes`
                    : ''}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {activeSession.mode === 'cards' && activeSession.code && (
                <Link to={`/entrar/${activeSession.code}`} className="btn btn-outline h-9 text-xs">
                  <QrCode size={14} />
                  Entrar como participante
                </Link>
              )}
              <Link to="/operador" className="btn btn-primary h-9 text-xs">
                <ArrowRight size={14} />
                Continuar no painel
              </Link>
            </div>
          </motion.div>
        )}

        <div className="grid gap-5 lg:grid-cols-[2fr_1fr] lg:items-start">
          <form onSubmit={handleCreate} className="card p-5 sm:p-6" aria-label="Criar um bingo">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">Criar um bingo</h2>
                <p className="mt-0.5 text-xs text-slate-700">
                  Escolha como o bingo vai rodar neste PC.
                </p>
              </div>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-300/25 bg-amber-300/10 text-amber-800">
                <Dices size={18} />
              </span>
            </div>

            <div className={mode === 'cards' ? 'setup-fields' : undefined}>
              <div>
                <div className="mt-4">
                  <label htmlFor="bingo-title" className="label">
                    Título do bingo (opcional)
                  </label>
                  <input
                    id="bingo-title"
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    placeholder="Ex.: Bingo da Confraternização"
                    maxLength={60}
                    className="field h-10"
                  />
                </div>

                <fieldset className="mt-4">
                  <legend className="label">Funcionalidade</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {MODE_OPTIONS.map((option) => {
                      const selected = mode === option.value
                      const Icon = option.icon
                      return (
                        <button
                          key={option.value}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => setMode(option.value)}
                          className={`rounded-xl border p-3 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60 ${
                            selected
                              ? 'border-amber-300/60 bg-amber-300/[0.08] shadow-[0_0_28px_-14px_rgba(245,196,81,0.65)] ring-1 ring-amber-300/40'
                              : 'border-slate-300/10 bg-slate-900/[0.03] hover:border-amber-300/30 hover:bg-slate-900/[0.05]'
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <span
                              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                                selected
                                  ? 'bg-gradient-to-br from-amber-300 to-amber-500 text-[#1f1503]'
                                  : 'bg-slate-900/[0.06] text-slate-700'
                              }`}
                            >
                              <Icon size={15} />
                            </span>
                            <span className="text-sm font-bold text-slate-900">{option.title}</span>
                          </span>
                          <span className="mt-1.5 block text-xs leading-snug text-slate-700">
                            {option.description}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </fieldset>

                <div className="mt-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="label !mb-0">Número máximo</span>
                    <span className="text-[11px] font-medium text-slate-700">
                      5 colunas × {maxNumber / 5}
                    </span>
                  </div>
                  <div className="mt-2">
                    <Segmented
                      ariaLabel="Número máximo de pedras"
                      className="w-full"
                      value={String(maxNumber)}
                      onChange={(value) => setMaxNumber(Number(value))}
                      options={[
                        { value: '75', label: '75 pedras' },
                        { value: '90', label: '90 pedras' },
                      ]}
                    />
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                    Faixas: <span className="font-medium text-slate-700">{rangeText}</span>.
                  </p>
                </div>
              </div>
              {mode === 'cards' && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="mt-4 space-y-4"
                >
                  <div>
                    <span className="label">Premiação</span>
                    <Segmented
                      ariaLabel="Premiação"
                      className="w-full"
                      gridClass="grid-cols-2 sm:grid-cols-4"
                      value={pattern}
                      onChange={setPattern}
                      options={[
                        { value: 'terno', label: 'Terno' },
                        { value: 'quadra', label: 'Quadra' },
                        { value: 'quina', label: 'Quina' },
                        { value: 'full', label: 'Cartela cheia' },
                      ]}
                    />
                    <div className="mt-2 flex items-start gap-2 rounded-xl border border-emerald-400/20 bg-emerald-400/[0.07] px-3 py-2 text-xs leading-relaxed text-emerald-800/90">
                      <Star size={14} className="mt-0.5 shrink-0 fill-amber-300 text-amber-800" />
                      <p>{PATTERN_HINTS[pattern]}</p>
                    </div>
                  </div>

                  {pattern !== 'full' ? (
                    <motion.div
                      key="direction"
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                    >
                      <span className="label">Direção</span>
                      <Segmented
                        ariaLabel="Direção da premiação"
                        className="w-full"
                        value={winMode}
                        onChange={setWinMode}
                        options={[
                          { value: 'horizontal', label: 'Horizontal' },
                          { value: 'vertical', label: 'Vertical' },
                          { value: 'both', label: 'Ambas' },
                        ]}
                      />
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                        A direção vale para {PATTERN_LABELS[pattern].toLowerCase()}.{' '}
                        {WIN_MODE_HINTS[winMode]}
                      </p>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="full-note"
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="flex items-start gap-2 rounded-xl border border-slate-300/10 bg-slate-900/[0.03] px-3 py-2 text-xs leading-relaxed text-slate-700"
                    >
                      <Info size={14} className="mt-0.5 shrink-0 text-amber-800" />
                      <p>
                        Na cartela cheia a direção não se aplica: o bingo só acontece com as 25 casas
                        marcadas (24 números + coringa).
                      </p>
                    </motion.div>
                  )}

                  <div className="space-y-3 rounded-xl border border-slate-300/10 bg-slate-900/[0.03] p-3.5">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <label htmlFor="winners-target" className="block text-xs font-bold text-slate-700">
                          {pattern === 'full'
                            ? 'Ganhadores da cartela cheia'
                            : `Ganhadores para ${PATTERN_LABELS[pattern].toLowerCase()}`}
                        </label>
                        <p className="mt-0.5 text-[11px] leading-snug text-slate-700">
                          {pattern === 'full'
                            ? 'O jogo termina quando essa quantidade de cartelas completar a cartela.'
                            : `O jogo contabiliza as cartelas até ${winnersTarget} ${
                                winnersTarget === 1 ? 'bater' : 'baterem'
                              } ${PATTERN_LABELS[pattern].toLowerCase()}.`}
                        </p>
                      </div>
                      <NumberStepper
                        id="winners-target"
                        ariaLabel={
                          pattern === 'full'
                            ? 'Quantidade de ganhadores da cartela cheia'
                            : 'Quantidade de ganhadores da premiação'
                        }
                        value={winnersTarget}
                        onChange={setWinnersTarget}
                      />
                    </div>

                    {pattern !== 'full' && (
                      <div className="border-t border-slate-300/10 pt-3">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <p className="text-xs font-bold text-slate-700">
                              Depois, continuar para cartela cheia?
                            </p>
                            <p className="mt-0.5 text-[11px] leading-snug text-slate-700">
                              {continueToFull
                                ? 'Ao bater a meta, o operador clica em Continuar e o jogo segue para a cartela cheia com as mesmas cartelas e pedras.'
                                : 'Ao bater a meta, o jogo é concluído e o operador inicia outro com Novo jogo.'}
                            </p>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={continueToFull}
                            aria-label="Continuar para cartela cheia depois da meta"
                            onClick={() => setContinueToFull((value) => !value)}
                            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60 focus-visible:ring-offset-2 focus-visible:ring-offset-white ${
                              continueToFull
                                ? 'bg-gradient-to-r from-amber-300 to-amber-500 shadow-[0_0_18px_-6px_rgba(245,196,81,0.8)]'
                                : 'bg-white/15'
                            }`}
                          >
                            <span
                              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                                continueToFull ? 'translate-x-[22px]' : 'translate-x-0.5'
                              }`}
                            />
                          </button>
                        </div>

                        {continueToFull && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            className="overflow-hidden"
                          >
                            <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-amber-300/20 bg-slate-100 px-3 py-2.5">
                              <div>
                                <label
                                  htmlFor="full-winners-target"
                                  className="block text-xs font-bold text-slate-700"
                                >
                                  Ganhadores da cartela cheia
                                </label>
                                <p className="mt-0.5 text-[11px] leading-snug text-slate-700">
                                  Meta da etapa final (cartela cheia).
                                </p>
                              </div>
                              <NumberStepper
                                id="full-winners-target"
                                ariaLabel="Quantidade de ganhadores da cartela cheia"
                                value={fullWinnersTarget}
                                onChange={setFullWinnersTarget}
                              />
                            </div>
                          </motion.div>
                        )}
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </div>

            {activeSession && (
              <p className="mt-4 rounded-xl border border-amber-300/20 bg-amber-300/[0.07] px-3 py-2 text-xs leading-relaxed text-amber-800">
                Já existe um bingo em andamento. Criar outro encerra o atual e guarda a rodada no
                histórico.
              </p>
            )}

            {createError && (
              <p
                role="alert"
                className="mt-3 rounded-xl border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-800"
              >
                {createError}
              </p>
            )}

            <button type="submit" disabled={creating} className="btn btn-primary mt-5 h-12 w-full text-[15px]">
              {creating ? (
                <Loader2 size={17} className="animate-spin" />
              ) : mode === 'cards' ? (
                <QrCode size={17} />
              ) : (
                <Play size={17} />
              )}
              {creating
                ? 'Criando...'
                : mode === 'cards'
                  ? 'Criar bingo e gerar código'
                  : 'Criar bingo de sorteio'}
              {!creating && <ArrowRight size={16} className="ml-auto opacity-80" />}
            </button>
          </form>

          <div className="space-y-5">
            <form onSubmit={handleJoin} className="card p-5 sm:p-6" aria-label="Entrar em um bingo">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Entrar em um bingo</h2>
                  <p className="mt-0.5 text-xs text-slate-700">
                    Tem um código? Digite para receber sua cartela.
                  </p>
                </div>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-violet-400/25 bg-violet-500/10 text-violet-800">
                  <KeyRound size={17} />
                </span>
              </div>

              {canResumeCard && stored && (
                <div className="mt-4 rounded-xl border border-emerald-400/25 bg-emerald-400/[0.07] p-3">
                  <p className="text-xs font-semibold text-emerald-800">
                    Você já tem uma cartela nesta rodada, {stored.name}.
                  </p>
                  <Link to="/cartela" className="btn btn-primary mt-2 h-9 w-full text-xs">
                    <CheckCircle2 size={15} />
                    Abrir minha cartela
                  </Link>
                </div>
              )}

              <div className="mt-4">
                <label htmlFor="join-code" className="label">
                  Código do bingo
                </label>
                <input
                  id="join-code"
                  value={code}
                  onChange={(event) => {
                    setCode(
                      event.target.value
                        .replace(/[^a-zA-Z0-9]/g, '')
                        .toUpperCase()
                        .slice(0, 6),
                    )
                    setJoinError(null)
                  }}
                  placeholder="ABC123"
                  maxLength={6}
                  autoCapitalize="characters"
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={!!joinError}
                  aria-describedby={joinError ? 'join-code-error' : 'join-code-hint'}
                  className="field h-12 text-center font-mono text-2xl font-black uppercase tracking-[0.28em] placeholder:text-slate-700"
                />
                {joinError ? (
                  <p id="join-code-error" role="alert" className="mt-1.5 text-xs font-medium text-red-800">
                    {joinError}
                  </p>
                ) : (
                  <p id="join-code-hint" className="mt-1.5 text-xs leading-relaxed text-slate-700">
                    O código de 6 caracteres aparece na tela do operador, junto ao QR code.
                  </p>
                )}
              </div>

              <button type="submit" className="btn btn-outline mt-4 h-10 w-full">
                <ArrowRight size={16} />
                Continuar
              </button>
            </form>

            <div className="card p-5">
              <h3 className="text-sm font-bold text-slate-900">Como funciona</h3>
              <ol className="mt-3.5 space-y-3.5">
                {STEPS.map((step, index) => (
                  <li key={step.title} className="flex gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-amber-300/40 bg-amber-300/10 text-[11px] font-bold text-amber-800">
                      {index + 1}
                    </span>
                    <p className="text-xs leading-relaxed text-slate-700">
                      <strong className="font-semibold text-slate-700">{step.title}</strong>{' '}
                      {step.text}
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </div>
    </Layout>
  )
}
