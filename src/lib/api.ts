import type {
  ArchivedSession,
  DrawEvent,
  HistorySummary,
  JoinResponse,
  Mode,
  NetworkInfo,
  ParticipantResponse,
  Pattern,
  PublicSession,
  WinMode,
} from './types'

export class ApiError extends Error {
  code: string
  status: number

  constructor(code: string, message: string, status = 0) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, {
      ...init,
      headers: {
        ...(init?.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(init?.headers ?? {}),
      },
    })
  } catch {
    throw new ApiError('NETWORK_ERROR', 'Não foi possível conectar ao servidor do bingo. Verifique a rede e tente novamente.')
  }

  let data: unknown = null
  try {
    data = await res.json()
  } catch {
    // resposta sem JSON (ex.: proxy fora do ar)
  }

  if (!res.ok) {
    const error = (data as { error?: { code?: string; message?: string } } | null)?.error
    throw new ApiError(
      error?.code ?? 'HTTP_ERROR',
      error?.message ?? `Erro inesperado do servidor (${res.status}).`,
      res.status,
    )
  }

  return data as T
}

export const api = {
  getSession: () => request<{ session: PublicSession | null }>('/api/session'),

  createSession: (input: {
    mode: Mode
    maxNumber: number
    title?: string
    winMode?: WinMode
    pattern?: Pattern
    winnersTarget?: number
    continueToFull?: boolean
    fullWinnersTarget?: number
  }) =>
    request<{ session: PublicSession }>('/api/sessions', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  draw: () => request<DrawEvent>('/api/session/draw', { method: 'POST', body: '{}' }),

  reset: () => request<{ session: PublicSession }>('/api/session/reset', { method: 'POST', body: '{}' }),

  newGame: () => request<{ session: PublicSession }>('/api/session/new-game', { method: 'POST', body: '{}' }),

  advanceStage: () =>
    request<{ session: PublicSession }>('/api/session/advance-stage', { method: 'POST', body: '{}' }),

  updateTitle: (title: string) =>
    request<{ session: PublicSession }>('/api/session/title', {
      method: 'POST',
      body: JSON.stringify({ title }),
    }),

  join: (input: { code: string; name: string; participantId?: string }) =>
    request<JoinResponse>('/api/session/join', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  getParticipant: (participantId: string) =>
    request<ParticipantResponse>(`/api/participants/${encodeURIComponent(participantId)}`),

  getNetwork: () => request<NetworkInfo>('/api/network'),

  getHistory: () => request<{ sessions: HistorySummary[] }>('/api/history'),

  getHistorySession: (id: string) =>
    request<{ session: ArchivedSession }>(`/api/history/${encodeURIComponent(id)}`),
}
