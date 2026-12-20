import { Star } from 'lucide-react'
import { COLUMN_STYLES, FREE_INDEX, LETTERS, winningCellIndices } from '../lib/bingo'
import type { LineRef } from '../lib/types'

// Mini cartela 5x5 usada no histórico para mostrar a cartela vencedora.
export function MiniCard({
  numbers,
  winningLines,
  full = false,
}: {
  numbers: (number | null)[]
  winningLines: LineRef[]
  full?: boolean
}) {
  const winning = full ? new Set(numbers.map((_, index) => index)) : winningCellIndices(winningLines)

  return (
    <div className="w-[196px] shrink-0 rounded-xl border border-amber-300/20 bg-[#071426] p-1.5 shadow-[0_16px_32px_-22px_rgba(0,0,0,0.9)] sm:w-[208px]">
      <div className="grid grid-cols-5 gap-0.5">
        {LETTERS.map((letter, i) => (
          <div
            key={letter}
            className="flex h-5 items-center justify-center rounded-md text-[10px] font-black text-white"
            style={{
              background: `linear-gradient(180deg, ${COLUMN_STYLES[i].color} 0%, ${COLUMN_STYLES[i].dark} 100%)`,
            }}
          >
            {letter}
          </div>
        ))}
      </div>
      <div className="mt-0.5 grid grid-cols-5 gap-0.5">
        {numbers.map((n, i) => {
          const col = COLUMN_STYLES[i % 5]
          const isFree = i === FREE_INDEX || n === null
          const isWin = winning.has(i)

          if (isFree) {
            return (
              <div
                key={i}
                className="flex aspect-square items-center justify-center rounded-md text-white"
                style={{
                  background: `linear-gradient(145deg, ${col.color} 0%, ${col.dark} 100%)`,
                  boxShadow: `inset 0 1px 0 rgba(255,255,255,0.25), 0 4px 10px -6px ${col.color}`,
                }}
                aria-label="Coringa"
              >
                <Star size={11} fill="currentColor" />
              </div>
            )
          }

          return (
            <div
              key={i}
              className="flex aspect-square items-center justify-center rounded-md text-[11px] font-bold tabular-nums"
              style={
                isWin
                  ? {
                      background: `linear-gradient(145deg, ${col.color} 0%, ${col.dark} 100%)`,
                      color: '#fff',
                      boxShadow: `inset 0 1px 0 rgba(255,255,255,0.25), 0 4px 10px -6px ${col.color}`,
                    }
                  : {
                      backgroundColor: `${col.color}16`,
                      color: '#E2E8F0',
                      boxShadow: `inset 0 0 0 1px ${col.color}2E`,
                    }
              }
            >
              {n}
            </div>
          )
        })}
      </div>
    </div>
  )
}
