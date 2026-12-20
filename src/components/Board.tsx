import { motion } from 'motion/react'
import { COLUMN_STYLES, LETTERS, columnRange } from '../lib/bingo'
import { ballBackground } from './Ball'

// Mesa do operador: 5 colunas B-I-N-G-O, cada casa é um número da faixa da letra.
export function Board({
  drawn,
  maxNumber,
}: {
  drawn: number[]
  maxNumber: number
}) {
  const drawnSet = new Set(drawn)

  return (
    <div
      className="grid grid-cols-5 gap-1"
      role="table"
      aria-label={`Mesa de bingo com ${maxNumber} números`}
    >
      {COLUMN_STYLES.map((col, colIndex) => {
        const [start, end] = columnRange(colIndex, maxNumber)
        const numbers: number[] = []
        for (let n = start; n <= end; n++) numbers.push(n)

        return (
          <div key={col.letter} className="flex min-w-0 flex-col gap-1" role="rowgroup">
            <div
              className="mb-0.5 flex flex-col items-center rounded-lg px-1 py-1.5 text-center"
              style={{
                background: `linear-gradient(180deg, ${col.color} 0%, ${col.dark} 100%)`,
                boxShadow: `0 10px 22px -12px ${col.color}, inset 0 1px 0 rgba(255,255,255,0.28)`,
              }}
            >
              <span className="text-xl font-black leading-none text-white sm:text-2xl" aria-hidden="true">
                {LETTERS[colIndex]}
              </span>
              <span className="mt-0.5 text-[10px] font-semibold leading-none text-white/85 tabular-nums sm:text-[11px]">
                {start}–{end}
              </span>
            </div>

            <div className="flex flex-col gap-1">
              {numbers.map((n) => {
                const isDrawn = drawnSet.has(n)
                return (
                  <div
                    key={n}
                    className="flex h-8 items-center justify-center sm:h-9"
                    role="cell"
                    aria-label={isDrawn ? `${col.letter} ${n} sorteada` : `${col.letter} ${n} não sorteada`}
                  >
                    {isDrawn ? (
                      <motion.span
                        key={`drawn-${n}`}
                        initial={{ scale: 0.35, opacity: 0, rotate: -18 }}
                        animate={{ scale: 1, opacity: 1, rotate: 0 }}
                        transition={{ type: 'spring', stiffness: 420, damping: 20 }}
                        className="flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold text-white tabular-nums ring-1 ring-white/25 sm:h-9 sm:w-9 sm:text-[15px]"
                        style={ballBackground(col)}
                      >
                        {n}
                      </motion.span>
                    ) : (
                      <span
                        className="flex h-8 w-full items-center justify-center rounded-lg border border-white/[0.04] bg-white/[0.035] text-base font-semibold text-slate-300 tabular-nums sm:h-9 sm:text-lg"
                        aria-hidden="true"
                      >
                        {n}
                      </span>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}
