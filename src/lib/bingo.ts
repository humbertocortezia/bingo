import type { LineRef, LineType, Mode, Pattern, SessionConfig, Stage, WinMode } from './types'

export const LETTERS = ['B', 'I', 'N', 'G', 'O'] as const
export const FREE_INDEX = 12

export interface ColumnStyle {
  letter: string
  color: string
  dark: string
  soft: string
  softer: string
}

// Cores das colunas B-I-N-G-O (tons 600 para contraste com texto branco).
export const COLUMN_STYLES: ColumnStyle[] = [
  { letter: 'B', color: '#DC2626', dark: '#991B1B', soft: '#FEE2E2', softer: '#FEF2F2' },
  { letter: 'I', color: '#D97706', dark: '#92400E', soft: '#FEF3C7', softer: '#FFFBEB' },
  { letter: 'N', color: '#059669', dark: '#065F46', soft: '#D1FAE5', softer: '#ECFDF5' },
  { letter: 'G', color: '#2563EB', dark: '#1E40AF', soft: '#DBEAFE', softer: '#EFF6FF' },
  { letter: 'O', color: '#7C3AED', dark: '#5B21B6', soft: '#EDE9FE', softer: '#F5F3FF' },
]

export const MODE_LABELS: Record<Mode, string> = {
  draw: 'Só sorteio',
  cards: 'Com cartelas',
}

export const WIN_MODE_LABELS: Record<WinMode, string> = {
  horizontal: 'Horizontal',
  vertical: 'Vertical',
  both: 'Ambas',
}

export const WIN_MODE_HINTS: Record<WinMode, string> = {
  horizontal: 'Vale em linhas horizontais.',
  vertical: 'Vale em colunas verticais.',
  both: 'Vale em linhas horizontais e colunas verticais.',
}

// Premiações do modo cards: terno (3), quadra (4), quina (5) e cartela cheia (25 casas).
export const PATTERN_OPTIONS: Pattern[] = ['terno', 'quadra', 'quina', 'full']

export const PATTERN_LABELS: Record<Pattern, string> = {
  terno: 'Terno',
  quadra: 'Quadra',
  quina: 'Quina',
  full: 'Cartela cheia',
}

export const PATTERN_THRESHOLD: Record<Pattern, number> = {
  terno: 3,
  quadra: 4,
  quina: 5,
  full: 25,
}

export const PATTERN_HINTS: Record<Pattern, string> = {
  terno:
    'Terno: 3 casas marcadas na mesma linha ou coluna. O coringa no centro conta como marcado.',
  quadra:
    'Quadra: 4 casas marcadas na mesma linha ou coluna. O coringa no centro conta como marcado.',
  quina:
    'Quina: 5 casas marcadas — a linha ou coluna completa. O coringa no centro conta como marcado.',
  full: 'Cartela cheia: todas as 24 casas + o coringa marcados. Terno, quadra e quina não são controlados.',
}

export const NEAR_HINTS: Record<Pattern, string> = {
  terno: 'cartelas a 1 pedra do terno',
  quadra: 'cartelas a 1 pedra da quadra',
  quina: 'cartelas a 1 pedra da quina',
  full: 'cartelas a 1 pedra da cartela cheia',
}

export const NEAR_GOALS: Record<Pattern, string> = {
  terno: 'fazer terno',
  quadra: 'fazer quadra',
  quina: 'fazer quina',
  full: 'completar a cartela',
}

// Registros antigos (sem pattern) equivalem a quina.
export function normalizePattern(value: unknown): Pattern {
  return typeof value === 'string' && (PATTERN_OPTIONS as string[]).includes(value)
    ? (value as Pattern)
    : 'quina'
}

// Rótulo curto da configuração: "Quadra · Ambas", "Quina · Ambas + Cartela cheia" ou "Cartela cheia".
export function configLabel(config: {
  pattern?: Pattern | null
  winMode: WinMode
  continueToFull?: boolean
}): string {
  const pattern = normalizePattern(config.pattern)
  if (pattern === 'full') return PATTERN_LABELS.full
  const suffix = config.continueToFull === true ? ' + Cartela cheia' : ''
  return `${PATTERN_LABELS[pattern]} · ${WIN_MODE_LABELS[config.winMode] ?? WIN_MODE_LABELS.both}${suffix}`
}

// Duas etapas: premiação inicial (terno/quadra/quina) e depois cartela cheia.
export function hasTwoStages(config: Pick<SessionConfig, 'pattern' | 'continueToFull'>): boolean {
  return normalizePattern(config.pattern) !== 'full' && config.continueToFull === true
}

// Padrão em disputa na etapa atual (etapa 'full' ou cartela cheia direta => 'full').
export function effectiveStagePattern(
  config: Pick<SessionConfig, 'pattern' | 'continueToFull'>,
  stage: Stage | undefined,
): Pattern {
  const base = normalizePattern(config.pattern)
  return base === 'full' || stage === 'full' ? 'full' : base
}

export function columnSizeOf(maxNumber: number): number {
  return maxNumber / 5
}

export function columnOf(number: number, maxNumber: number): number {
  return Math.floor((number - 1) / columnSizeOf(maxNumber))
}

export function styleForNumber(number: number, maxNumber: number): ColumnStyle {
  return COLUMN_STYLES[columnOf(number, maxNumber)]
}

export function letterFor(number: number, maxNumber: number): string {
  return LETTERS[columnOf(number, maxNumber)]
}

export function columnRange(columnIndex: number, maxNumber: number): [number, number] {
  const size = columnSizeOf(maxNumber)
  return [columnIndex * size + 1, (columnIndex + 1) * size]
}

export function describeLine(line: LineRef): string {
  return line.type === 'horizontal' ? `Linha ${line.index + 1}` : `Coluna ${LETTERS[line.index]}`
}

export function describeLines(lines: LineRef[]): string {
  return lines.map(describeLine).join(' + ')
}

// Texto para a frase de vitória: "uma quadra (Linha 2)" / "a cartela cheia".
export function describeWin(pattern: Pattern, lines: LineRef[]): string {
  if (pattern === 'full') return 'a cartela cheia'
  const name = pattern === 'terno' ? 'um terno' : pattern === 'quadra' ? 'uma quadra' : 'uma quina'
  return lines.length ? `${name} (${describeLines(lines)})` : name
}

// Texto para painel/histórico: "Quadra · Linha 2" / "Cartela cheia".
export function describePrize(pattern: Pattern, lines: LineRef[]): string {
  if (pattern === 'full') return PATTERN_LABELS.full
  return lines.length ? `${PATTERN_LABELS[pattern]} · ${describeLines(lines)}` : PATTERN_LABELS[pattern]
}

export interface CardLine {
  type: LineType
  index: number
  marked: number
  complete: boolean
}

export interface CardProgress {
  marked: boolean[]
  lines: CardLine[]
  complete: boolean
  completeLines: LineRef[]
  near: boolean
  totalMarked: number
}

// Deriva marcação/premiação localmente a partir das pedras sorteadas (o servidor é a autoridade dos vencedores).
export function computeCardProgress(
  numbers: (number | null)[],
  drawn: number[],
  winMode: WinMode,
  pattern: Pattern = 'quina',
): CardProgress {
  const drawnSet = new Set(drawn)
  const marked = numbers.map((n, i) => i === FREE_INDEX || (n !== null && drawnSet.has(n)))
  const totalMarked = marked.filter(Boolean).length

  if (pattern === 'full') {
    const complete = totalMarked === 25
    return {
      marked,
      lines: [],
      complete,
      completeLines: [],
      near: !complete && totalMarked === 24,
      totalMarked,
    }
  }

  const lines: CardLine[] = []
  if (winMode === 'horizontal' || winMode === 'both') {
    for (let row = 0; row < 5; row++) {
      const count = [0, 1, 2, 3, 4].filter((col) => marked[row * 5 + col]).length
      lines.push({ type: 'horizontal', index: row, marked: count, complete: count === 5 })
    }
  }
  if (winMode === 'vertical' || winMode === 'both') {
    for (let col = 0; col < 5; col++) {
      const count = [0, 1, 2, 3, 4].filter((row) => marked[row * 5 + col]).length
      lines.push({ type: 'vertical', index: col, marked: count, complete: count === 5 })
    }
  }
  const threshold = PATTERN_THRESHOLD[pattern]
  const completeLines = lines
    .filter((line) => line.marked >= threshold)
    .map(({ type, index }) => ({ type, index }))
  const complete = completeLines.length > 0
  const near = !complete && lines.some((line) => line.marked === threshold - 1)
  return { marked, lines, complete, completeLines, near, totalMarked }
}

// Índices das 25 casas que pertencem às linhas vencedoras.
export function winningCellIndices(lines: LineRef[]): Set<number> {
  const cells = new Set<number>()
  for (const line of lines) {
    for (let i = 0; i < 5; i++) {
      cells.add(line.type === 'horizontal' ? line.index * 5 + i : i * 5 + line.index)
    }
  }
  return cells
}
