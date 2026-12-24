import type { CSSProperties } from 'react'
import { COLUMN_STYLES, columnRange, columnSizeOf } from '../lib/bingo'

export function Board({ drawn, maxNumber }: { drawn: number[]; maxNumber: number }) {
  const drawnSet = new Set(drawn)
  const latest = drawn.at(-1)
  const columnSize = columnSizeOf(maxNumber)

  return (
    <div
      className="draw-board"
      role="table"
      aria-label={`Mesa de bingo com ${maxNumber} números`}
      style={{ '--houses': columnSize, '--compact-houses': Math.ceil(columnSize / 2) } as CSSProperties}
    >
      {COLUMN_STYLES.map((style, index) => {
        const [start, end] = columnRange(index, maxNumber)
        return (
          <div
            key={style.letter}
            className="draw-board-row"
            role="row"
            style={{ '--house-ink': style.dark, '--house-tint': style.softer } as CSSProperties}
          >
            <div className="draw-board-letter" role="rowheader" aria-label={`${style.letter}, de ${start} a ${end}`}>
              {style.letter}
            </div>
            {Array.from({ length: columnSize }, (_, offset) => {
              const number = start + offset
              const marked = drawnSet.has(number)
              const current = number === latest
              return (
                <div
                  key={number}
                  className="draw-board-house"
                  data-drawn={marked}
                  data-current={current}
                  role="cell"
                  aria-label={`${style.letter} ${number}, ${current ? 'última sorteada' : marked ? 'sorteada' : 'a sortear'}`}
                >
                  {String(number).padStart(2, '0')}
                </div>
              )
            })}
          </div>
        )
      })}
    </div>
  )
}
