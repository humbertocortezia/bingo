import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft, ArrowRight, KeyRound, Loader2, QrCode, UserRound } from 'lucide-react'
import { Layout } from '../components/Layout'
import { ApiError, api } from '../lib/api'
import { clearParticipant, loadParticipant, saveParticipant } from '../lib/storage'

const sanitizeCode = (value: string) =>
  value
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 6)

export function JoinPage() {
  const params = useParams<{ code?: string }>()
  const navigate = useNavigate()
  const initialCode = sanitizeCode(params.code ?? '')

  const [code, setCode] = useState(initialCode)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [checkingSaved, setCheckingSaved] = useState(true)
  const codeRef = useRef<HTMLInputElement>(null)
  const nameRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setCode(initialCode)
    setError(null)
  }, [initialCode])

  // Se este dispositivo já tem cartela válida (na sala do link ou em qualquer sala), vai direto para ela.
  useEffect(() => {
    let alive = true
    const stored = loadParticipant()
    if (!stored || (initialCode.length === 6 && stored.code !== initialCode)) {
      setCheckingSaved(false)
      return
    }
    api
      .getParticipant(stored.id)
      .then((res) => {
        if (!alive) return
        saveParticipant({ code: res.code, id: stored.id, name: res.participant.name })
        navigate('/cartela', { replace: true })
      })
      .catch((err: unknown) => {
        if (!alive) return
        if (err instanceof ApiError && err.code === 'PARTICIPANT_NOT_FOUND') clearParticipant()
        setCheckingSaved(false)
      })
    return () => {
      alive = false
    }
  }, [initialCode, navigate])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (submitting) return
    const cleanCode = sanitizeCode(code)
    const cleanName = name.trim().replace(/\s+/g, ' ')
    if (!/^[A-Z0-9]{6}$/.test(cleanCode)) {
      setError('Digite o código de 6 caracteres que aparece na tela do operador.')
      codeRef.current?.focus()
      return
    }
    if (!cleanName) {
      setError('Informe seu nome para receber sua cartela.')
      nameRef.current?.focus()
      return
    }

    setSubmitting(true)
    setError(null)
    try {
      const stored = loadParticipant()
      const participantId = stored && stored.code === cleanCode ? stored.id : undefined
      const res = await api.join({ code: cleanCode, name: cleanName, participantId })
      saveParticipant({ code: res.code, id: res.participantId, name: res.participant.name })
      navigate('/cartela')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível entrar no bingo.')
      setSubmitting(false)
    }
  }

  if (checkingSaved) {
    return (
      <Layout>
        <div className="flex min-h-[45vh] flex-col items-center justify-center gap-3 text-slate-700">
          <Loader2 size={22} className="animate-spin text-amber-800" />
          <p className="text-sm font-medium">Verificando sua cartela...</p>
        </div>
      </Layout>
    )
  }

  const fromLink = initialCode.length === 6

  return (
    <Layout>
      <div className="mx-auto w-full max-w-[430px]">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold text-slate-700 transition-colors hover:text-amber-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
        >
          <ArrowLeft size={14} />
          Voltar ao início
        </Link>

        <form onSubmit={handleSubmit} className="card-gold mt-3 p-5 sm:p-6" aria-label="Entrar no bingo">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-amber-300 to-amber-500 text-[#1f1503] shadow-[0_10px_24px_-12px_rgba(245,196,81,0.8)]">
            <QrCode size={20} />
          </span>
          <h1 className="mt-3.5 text-xl font-black tracking-tight text-slate-900">Entrar no bingo</h1>
          <p className="mt-1 text-sm leading-relaxed text-slate-700">
            {fromLink
              ? 'O código já veio preenchido pelo link ou QR code. Agora é só informar seu nome para receber sua cartela.'
              : 'Digite o código que aparece na tela do operador e seu nome para receber sua cartela digital.'}
          </p>

          <div className="mt-5 space-y-4">
            <div>
              <label htmlFor="join-code" className="label">
                Código do bingo
              </label>
              <div className="relative">
                <KeyRound
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-amber-800/80"
                  aria-hidden="true"
                />
                <input
                  ref={codeRef}
                  id="join-code"
                  value={code}
                  onChange={(event) => {
                    const clean = sanitizeCode(event.target.value)
                    setCode(clean)
                    setError(null)
                    if (clean.length === 6 && clean.length > code.length) nameRef.current?.focus()
                  }}
                  placeholder="ABC123"
                  maxLength={6}
                  autoCapitalize="characters"
                  autoComplete="off"
                  spellCheck={false}
                  autoFocus={!fromLink && !code}
                  aria-invalid={!!error}
                  className="field h-12 pl-9 text-center font-mono text-2xl font-black uppercase tracking-[0.24em] placeholder:text-slate-700"
                />
              </div>
            </div>

            <div>
              <label htmlFor="join-name" className="label">
                Seu nome
              </label>
              <div className="relative">
                <UserRound
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-amber-800/80"
                  aria-hidden="true"
                />
                <input
                  ref={nameRef}
                  id="join-name"
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value)
                    setError(null)
                  }}
                  placeholder="Ex.: Maria Silva"
                  maxLength={40}
                  autoComplete="name"
                  autoFocus={fromLink}
                  className="field h-11 pl-9 text-[15px] font-medium"
                />
              </div>
              <p className="mt-1.5 text-[11px] text-slate-700">
                O nome aparece na sua cartela e no painel do operador.
              </p>
            </div>
          </div>

          <AnimatePresence initial={false}>
            {error && (
              <motion.p
                role="alert"
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="mt-4 rounded-xl border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs font-medium leading-relaxed text-red-800"
              >
                {error}
              </motion.p>
            )}
          </AnimatePresence>

          <button type="submit" disabled={submitting} className="btn btn-primary mt-5 h-11 w-full text-[15px]">
            {submitting ? (
              <Loader2 size={17} className="animate-spin" />
            ) : (
              <ArrowRight size={17} />
            )}
            {submitting ? 'Entrando...' : 'Receber minha cartela'}
          </button>

          <p className="mt-3 text-center text-[11px] leading-relaxed text-slate-700">
            Você recebe uma cartela única, marcada automaticamente conforme as pedras saem.
          </p>
        </form>
      </div>
    </Layout>
  )
}
