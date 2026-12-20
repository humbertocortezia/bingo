export type Mode = 'draw' | 'cards'
export type WinMode = 'horizontal' | 'vertical' | 'both'
export type Pattern = 'terno' | 'quadra' | 'quina' | 'full'
export type LineType = 'horizontal' | 'vertical'
export type ParticipantStatus = 'won' | 'near' | 'playing'
export type Stage = 'primary' | 'full'
export type EndReason = 'reset' | 'new_game' | 'new_session'

export interface LineRef {
  type: LineType
  index: number
}

export interface Ball {
  number: number
  letter: string
}

export interface PublicWinner {
  participantName: string
  cardId: string
  at: string
  ballNumber: number
  ballLetter: string
  pattern: Pattern
  stage: Stage
  lines: LineRef[]
}

export interface PublicParticipant {
  name: string
  joinedAt: string
  status: ParticipantStatus
}

export interface SessionStats {
  drawnCount: number
  totalNumbers: number
  remaining: number
  participantsCount: number
  cardsCount: number
  nearBingoCount: number
  winnersCount: number
  stageWinnersCount: number
  stageTarget: number
  stageComplete: boolean
  canAdvanceStage: boolean
}

export interface SessionConfig {
  maxNumber: number
  winMode: WinMode
  pattern: Pattern
  columnSize: number
  winnersTarget: number
  continueToFull: boolean
  fullWinnersTarget: number
}

export interface PublicSession {
  id: string
  code: string | null
  title: string
  mode: Mode
  status: 'active'
  createdAt: string
  gameId: string
  gameNumber: number
  gameStartedAt: string
  stage: Stage
  config: SessionConfig
  drawn: number[]
  drawnAt: string[]
  stats: SessionStats
  winners: PublicWinner[]
  participants: PublicParticipant[]
}

export interface DrawEvent {
  session: PublicSession
  ball: Ball
  newWinners: PublicWinner[]
}

export interface JoinResponse {
  participantId: string
  participant: { name: string }
  cardId: string
  numbers: (number | null)[]
  code: string
  gameId: string
  gameNumber: number
  session: PublicSession
}

export interface ParticipantResponse {
  participant: { name: string }
  cardId: string
  numbers: (number | null)[]
  code: string
  gameId: string
  gameNumber: number
  session: PublicSession
}

export interface NetworkAddress {
  address: string
  interface: string
  preferred: boolean
}

export interface NetworkInfo {
  port: number
  hostname: string
  addresses: NetworkAddress[]
}

export interface ArchivedWinner extends PublicWinner {
  cardNumbers: (number | null)[]
}

export interface ArchivedParticipant {
  name: string
  joinedAt: string
  status: ParticipantStatus
}

export interface ArchivedSession {
  id: string
  roomId: string
  code: string | null
  title: string
  gameNumber: number
  mode: Mode
  config: SessionConfig
  startedAt: string
  endedAt: string
  endReason: EndReason
  drawn: number[]
  drawnAt: string[]
  stats: SessionStats
  winners: ArchivedWinner[]
  participants: ArchivedParticipant[]
}

export interface HistorySummary {
  id: string
  roomId: string
  code: string | null
  title: string
  gameNumber: number
  mode: Mode
  config: SessionConfig
  startedAt: string
  endedAt: string
  endReason: EndReason
  stats: SessionStats
  winners: PublicWinner[]
  participants: string[]
}
