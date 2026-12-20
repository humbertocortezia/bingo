import { useEffect, useRef, useState } from 'react'
import { playBingoChime } from './sound'

// Dispara a fanfarra e um contador de celebração a cada novo BINGO (não toca no carregamento inicial).
export function useBingoAnnouncement(winnerCount: number | undefined): number {
  const previous = useRef<number | null>(null)
  const [celebration, setCelebration] = useState(0)

  useEffect(() => {
    if (winnerCount === undefined) return
    if (previous.current === null) {
      previous.current = winnerCount
      return
    }
    if (winnerCount > previous.current) {
      playBingoChime()
      setCelebration((value) => value + 1)
    }
    previous.current = winnerCount
  }, [winnerCount])

  return celebration
}
