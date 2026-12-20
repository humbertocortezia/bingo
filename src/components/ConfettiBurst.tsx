import { motion } from 'motion/react'
import { COLUMN_STYLES } from '../lib/bingo'

const COLORS = [...COLUMN_STYLES.map((column) => column.color), '#F59E0B', '#0EA5E9', '#EC4899']

const PIECES = Array.from({ length: 32 }, (_, index) => ({
  left: (index * 37 + 9) % 100,
  delay: (index % 8) * 0.045,
  duration: 1.9 + (index % 5) * 0.24,
  rotate: (index * 53) % 360,
  spin: (index % 2 === 0 ? 1 : -1) * (160 + ((index * 29) % 240)),
  color: COLORS[index % COLORS.length],
  width: index % 3 === 0 ? 8 : 6,
  height: index % 3 === 0 ? 14 : 10,
  rounded: index % 4 === 0,
}))

// Chuva de confetes curta para anunciar um novo BINGO (não bloqueia cliques).
export function ConfettiBurst({ burstKey }: { burstKey: number }) {
  if (!burstKey) return null
  return (
    <div
      key={burstKey}
      className="pointer-events-none fixed inset-0 z-[70] overflow-hidden"
      aria-hidden="true"
    >
      {PIECES.map((piece, index) => (
        <motion.span
          key={index}
          className="absolute top-0 block"
          style={{
            left: `${piece.left}%`,
            width: piece.width,
            height: piece.height,
            backgroundColor: piece.color,
            borderRadius: piece.rounded ? 9999 : 2,
          }}
          initial={{ y: '-10vh', rotate: piece.rotate, opacity: 1 }}
          animate={{ y: '108vh', rotate: piece.rotate + piece.spin, opacity: [1, 1, 1, 0] }}
          transition={{ duration: piece.duration, delay: piece.delay, ease: [0.22, 0.61, 0.36, 1] }}
        />
      ))}
    </div>
  )
}
