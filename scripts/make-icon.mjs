// Gera installer/bingo-lan.ico a partir das formas de public/favicon.svg,
// rasterizando à mão (sem dependências). Rode só quando o ícone mudar.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.join(root, 'installer', 'bingo-lan.ico')
const SIZES = [16, 24, 32, 48, 64, 128, 256]
const SUPERSAMPLE = 4

// Mesmo desenho do favicon (viewBox 64x64), de trás para frente.
const SHAPES = [
  { type: 'rrect', x: 0, y: 0, w: 64, h: 64, r: 16, color: '#0F172A' },
  { type: 'circle', cx: 20, cy: 22, r: 9, color: '#DC2626' },
  { type: 'circle', cx: 37, cy: 18, r: 9, color: '#D97706' },
  { type: 'circle', cx: 47, cy: 33, r: 9, color: '#059669' },
  { type: 'circle', cx: 32, cy: 41, r: 9, color: '#2563EB' },
  { type: 'circle', cx: 16, cy: 42, r: 9, color: '#7C3AED' },
  { type: 'circle', cx: 32, cy: 32, r: 5, color: '#FFFFFF' },
]

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))

function inside(shape, x, y) {
  if (shape.type === 'circle') return (x - shape.cx) ** 2 + (y - shape.cy) ** 2 <= shape.r ** 2
  const { x: sx, y: sy, w, h, r } = shape
  if (x < sx || y < sy || x > sx + w || y > sy + h) return false
  const qx = Math.max(sx + r - x, 0, x - (sx + w - r))
  const qy = Math.max(sy + r - y, 0, y - (sy + h - r))
  return qx * qx + qy * qy <= r * r
}

function render(size) {
  const rgba = Buffer.alloc(size * size * 4)
  const n = SUPERSAMPLE
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0
      for (let sy = 0; sy < n; sy++) {
        for (let sx = 0; sx < n; sx++) {
          const x = ((px + (sx + 0.5) / n) / size) * 64
          const y = ((py + (sy + 0.5) / n) / size) * 64
          let color = null
          for (const shape of SHAPES) if (inside(shape, x, y)) color = shape.color
          if (!color) continue
          const [cr, cg, cb] = hex(color)
          r += cr; g += cg; b += cb; a += 1
        }
      }
      const i = (py * size + px) * 4
      if (a) {
        rgba[i] = Math.round(r / a)
        rgba[i + 1] = Math.round(g / a)
        rgba[i + 2] = Math.round(b / a)
      }
      rgba[i + 3] = Math.round((a / (n * n)) * 255)
    }
  }
  return rgba
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(buf) {
  let c = 0xffffffff
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}
function png(size, rgba) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bits por canal
  ihdr[9] = 6 // RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1))
  for (let y = 0; y < size; y++) rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4)
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const images = SIZES.map((size) => png(size, render(size)))
const header = Buffer.alloc(6)
header.writeUInt16LE(0, 0)
header.writeUInt16LE(1, 2) // tipo ícone
header.writeUInt16LE(images.length, 4)
let offset = 6 + 16 * images.length
const entries = images.map((data, i) => {
  const size = SIZES[i]
  const entry = Buffer.alloc(16)
  entry[0] = size >= 256 ? 0 : size
  entry[1] = size >= 256 ? 0 : size
  entry.writeUInt16LE(1, 4) // planos
  entry.writeUInt16LE(32, 6) // bits por pixel
  entry.writeUInt32LE(data.length, 8)
  entry.writeUInt32LE(offset, 12)
  offset += data.length
  return entry
})
fs.mkdirSync(path.dirname(OUT), { recursive: true })
fs.writeFileSync(OUT, Buffer.concat([header, ...entries, ...images]))
console.log(`Ícone gerado: ${path.relative(root, OUT)}`)
