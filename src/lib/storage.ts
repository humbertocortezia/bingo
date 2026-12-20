export interface StoredParticipant {
  code: string
  id: string
  name: string
}

const STORAGE_KEY = 'bingo.participant.v1'

export function loadParticipant(): StoredParticipant | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<StoredParticipant> | null
    if (parsed && typeof parsed.code === 'string' && typeof parsed.id === 'string' && typeof parsed.name === 'string') {
      return { code: parsed.code, id: parsed.id, name: parsed.name }
    }
    return null
  } catch {
    return null
  }
}

export function saveParticipant(participant: StoredParticipant): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(participant))
  } catch {
    // navegação privada sem storage: a cartela ainda funciona enquanto a aba ficar aberta
  }
}

export function clearParticipant(): void {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // ignore
  }
}
