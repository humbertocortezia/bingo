import type { CSSProperties } from 'react'
import { COLUMN_STYLES, LETTERS, columnOf } from '../lib/bingo'

export type BallSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl'

// Gradiente + brilho para dar volume de bola sem imagens.
export function ballBackground(col: { color: string; dark: string }): CSSProperties {
  return {
    background: `radial-gradient(circle at 32% 26%, rgba(255,255,255,0.58) 0%, rgba(255,255,255,0) 44%), linear-gradient(150deg, ${col.color} 0%, ${col.dark} 100%)`,
    boxShadow:
      'inset 0 -5px 10px rgba(15,23,42,0.16), inset 0 4px 8px rgba(255,255,255,0.24), 0 8px 16px -8px rgba(15,23,42,0.4)',
  }
}

const OUTER: Record<BallSize, string> = {
  sm: 'h-7 w-7',
  md: 'h-10 w-10',
  lg: 'h-14 w-14',
  xl: 'h-36 w-36 sm:h-44 sm:w-44',
  '2xl': 'h-44 w-44 sm:h-52 sm:w-52',
}

const INNER: Record<BallSize, string> = {
  sm: '',
  md: 'h-[72%] w-[72%]',
  lg: 'h-[72%] w-[72%]',
  xl: 'h-[74%] w-[74%]',
  '2xl': 'h-[74%] w-[74%]',
}

const LETTER: Record<BallSize, string> = {
  sm: '',
  md: 'text-[8px]',
  lg: 'text-[10px]',
  xl: 'text-sm sm:text-base',
  '2xl': 'text-sm sm:text-base',
}

const NUMBER: Record<BallSize, string> = {
  sm: 'text-[11px]',
  md: 'text-[15px]',
  lg: 'text-xl',
  xl: 'text-5xl sm:text-6xl',
  '2xl': 'text-[64px] sm:text-[76px]',
}

export function Ball({
  number,
  maxNumber,
  size = 'md',
  className = '',
}: {
  number: number
  maxNumber: number
  size?: BallSize
  className?: string
}) {
  const col = COLUMN_STYLES[columnOf(number, maxNumber)]
  const letter = LETTERS[columnOf(number, maxNumber)]

  if (size === 'sm') {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white tabular-nums ${OUTER.sm} ${NUMBER.sm} ${className}`}
        style={ballBackground(col)}
        role="img"
        aria-label={`Pedra ${letter} ${number}`}
      >
        {number}
      </span>
    )
  }

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full leading-none ${OUTER[size]} ${className}`}
      style={ballBackground(col)}
      role="img"
      aria-label={`Pedra ${letter} ${number}`}
    >
      <span
        className={`flex flex-col items-center justify-center rounded-full bg-white leading-none shadow-[inset_0_2px_5px_rgba(15,23,42,0.16)] ${INNER[size]}`}
        aria-hidden="true"
      >
        <span
          className={`font-extrabold leading-none tracking-wide ${LETTER[size]}`}
          style={{ color: col.color }}
        >
          {letter}
        </span>
        <span
          className={`font-black leading-none tracking-tight text-slate-900 tabular-nums ${NUMBER[size]}`}
        >
          {number}
        </span>
      </span>
    </span>
  )
}
