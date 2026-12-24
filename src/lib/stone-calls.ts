import { LETTERS } from './bingo'
import type { Ball } from './types'
import cues from './stone-call-cues.json'

const NUMBER_COUNT = 90
const PLAYBACK_RATE = 1.25
const WORD_PAUSE = 0.09
const CALL_PAUSE = 0.18

export function createStoneCaller() {
  const context = new AudioContext()
  const active = new Set<AudioBufferSourceNode>()
  let buffer: Promise<AudioBuffer> | undefined
  let nextStart = 0
  let generation = 0

  function stop() {
    generation += 1
    for (const source of active) source.stop()
    active.clear()
    nextStart = 0
  }

  function prepare() {
    const currentGeneration = generation
    // Resume inside the draw button's user gesture, before waiting for the server.
    const resumed = context.resume()
    void resumed.catch(() => {})
    buffer ??= fetch(`${import.meta.env.BASE_URL}pedras-pt-br.mp3`)
      .then((response) => {
        if (!response.ok) throw new Error('Áudio das pedras indisponível')
        return response.arrayBuffer()
      })
      .then((bytes) => context.decodeAudioData(bytes))
      .catch((error: unknown) => {
        buffer = undefined
        throw error
      })
    const prepared = Promise.all([resumed, buffer])
    void prepared.catch(() => {})

    return async (ball: Ball) => {
      const [, sound] = await prepared
      if (generation !== currentGeneration) return
      const letter = LETTERS.findIndex((value) => value === ball.letter)
      const letterCue = letter >= 0 ? cues[NUMBER_COUNT + letter] : undefined
      const numberCue = cues[ball.number - 1]
      if (!letterCue || !numberCue) return

      const start = Math.max(context.currentTime + 0.025, nextStart)
      const numberStart = start + letterCue[1] / PLAYBACK_RATE + WORD_PAUSE
      for (const [when, [offset, duration]] of [[start, letterCue], [numberStart, numberCue]] as const) {
        const source = context.createBufferSource()
        source.buffer = sound
        source.playbackRate.value = PLAYBACK_RATE
        source.connect(context.destination)
        source.onended = () => {
          active.delete(source)
          source.disconnect()
        }
        active.add(source)
        source.start(when, offset, duration)
      }
      nextStart = numberStart + numberCue[1] / PLAYBACK_RATE + CALL_PAUSE
    }
  }

  return {
    prepare,
    stop,
    close() {
      stop()
      void context.close().catch(() => {})
    },
  }
}
