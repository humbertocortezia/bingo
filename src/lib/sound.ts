// Fanfarra sintetizada via Web Audio API (sem arquivos externos; funciona offline).
let audioContext: AudioContext | null = null

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const globalWindow = window as typeof window & { webkitAudioContext?: typeof AudioContext }
  const Ctor = globalAudioContextCtor(globalWindow)
  if (!Ctor) return null
  if (!audioContext) audioContext = new Ctor()
  return audioContext
}

function globalAudioContextCtor(
  globalWindow: typeof window & { webkitAudioContext?: typeof AudioContext },
): typeof AudioContext | undefined {
  return globalWindow.AudioContext ?? globalWindow.webkitAudioContext
}

// Toca um acorde ascendente curto de BINGO; silencioso se o navegador bloquear áudio.
export function playBingoChime(): void {
  try {
    const ctx = getAudioContext()
    if (!ctx) return
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined)
    }
    const start = ctx.currentTime + 0.03
    const master = ctx.createGain()
    master.gain.setValueAtTime(0.0001, start)
    master.gain.exponentialRampToValueAtTime(0.16, start + 0.04)
    master.gain.exponentialRampToValueAtTime(0.0001, start + 1.35)
    master.connect(ctx.destination)

    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51]
    notes.forEach((frequency, index) => {
      const noteStart = start + index * 0.11
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = index === notes.length - 1 ? 'triangle' : 'sine'
      osc.frequency.setValueAtTime(frequency, noteStart)
      gain.gain.setValueAtTime(0.0001, noteStart)
      gain.gain.exponentialRampToValueAtTime(0.45, noteStart + 0.025)
      gain.gain.exponentialRampToValueAtTime(0.0001, noteStart + 0.5)
      osc.connect(gain)
      gain.connect(master)
      osc.start(noteStart)
      osc.stop(noteStart + 0.55)
    })
  } catch {
    // Sem suporte a áudio ou bloqueado: não interfere no jogo.
  }
}
