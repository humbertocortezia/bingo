import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'
import type { DrawEvent, PublicSession } from './types'

export interface LiveSession {
  // undefined = carregando; null = nenhuma sessão ativa
  session: PublicSession | null | undefined
  loading: boolean
  connected: boolean
  error: string | null
  lastDraw: (DrawEvent & { seq: number }) | null
  refresh: () => void
}

// Estado ao vivo: snapshot inicial + EventSource em /api/events (reconecta sozinho).
export function useLiveSession(): LiveSession {
  const [session, setSession] = useState<PublicSession | null | undefined>(undefined)
  const [connected, setConnected] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lastDraw, setLastDraw] = useState<(DrawEvent & { seq: number }) | null>(null)
  const seqRef = useRef(0)

  const refresh = useCallback(() => {
    api
      .getSession()
      .then((res) => {
        setSession(res.session)
        setError(null)
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Falha ao carregar o estado do bingo.')
      })
  }, [])

  useEffect(() => {
    let alive = true

    api
      .getSession()
      .then((res) => {
        if (!alive) return
        // O SSE pode ter chegado antes; só preenche se ainda não há estado.
        setSession((prev) => (prev === undefined ? res.session : prev))
        setError(null)
      })
      .catch((err: unknown) => {
        if (!alive) return
        setError(err instanceof Error ? err.message : 'Falha ao carregar o estado do bingo.')
        setSession((prev) => (prev === undefined ? null : prev))
      })

    const es = new EventSource('/api/events')
    es.onopen = () => {
      if (alive) setConnected(true)
    }
    es.onerror = () => {
      if (alive) setConnected(false)
    }
    const onState = (event: MessageEvent) => {
      if (!alive) return
      try {
        const data = JSON.parse(event.data as string) as { session: PublicSession | null }
        setSession(data.session)
        setError(null)
      } catch {
        // evento malformado: ignora
      }
    }
    const onDraw = (event: MessageEvent) => {
      if (!alive) return
      try {
        const data = JSON.parse(event.data as string) as DrawEvent
        seqRef.current += 1
        setSession(data.session)
        setLastDraw({ ...data, seq: seqRef.current })
        setError(null)
      } catch {
        // evento malformado: ignora
      }
    }
    es.addEventListener('state', onState as EventListener)
    es.addEventListener('draw', onDraw as EventListener)

    return () => {
      alive = false
      es.removeEventListener('state', onState as EventListener)
      es.removeEventListener('draw', onDraw as EventListener)
      es.close()
    }
  }, [])

  return { session, loading: session === undefined, connected, error, lastDraw, refresh }
}
