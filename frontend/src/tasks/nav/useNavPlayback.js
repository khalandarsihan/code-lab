import { useCallback, useEffect, useRef, useState } from 'react'

export const SPEEDS = [0.5, 1, 2, 4]
export const FRAME_SECONDS = 0.04 // the engine records a frame every 2 ticks of 20 ms
const STEP_SECONDS = 0.2 // one "Step" is a small batch of ticks: 0.2 s of robot time
const STEPPED_SECONDS = 0.5 // with reduced motion the replay jumps this far each time (no smooth movement)
const STEPPED_EVERY_MS = 450

/**
 * Plays back a finished run. `frameCount` is the number of recorded frames (0 = nothing to play). Smooth playback follows the
 * real clock times the chosen speed (0.5x, 1x, 2x, 4x). When the person prefers reduced motion it is a stepped replay instead:
 * it jumps half a second of robot time at a time, so nothing glides across the screen.
 */
export function useNavPlayback(frameCount, reducedMotion) {
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const last = Math.max(0, frameCount - 1)
  const indexRef = useRef(0)
  indexRef.current = index

  useEffect(() => {
    if (!playing) return undefined
    if (reducedMotion) {
      const id = setInterval(() => {
        const next = Math.min(last, indexRef.current + Math.round((STEPPED_SECONDS * speed) / FRAME_SECONDS))
        setIndex(next)
        if (next >= last) setPlaying(false)
      }, STEPPED_EVERY_MS)
      return () => clearInterval(id)
    }
    let raf = 0
    let prev = null
    let clock = indexRef.current * FRAME_SECONDS
    const tick = (now) => {
      if (prev !== null) clock += ((now - prev) / 1000) * speed
      prev = now
      const next = Math.min(last, Math.floor(clock / FRAME_SECONDS))
      if (next !== indexRef.current) setIndex(next)
      if (next >= last) setPlaying(false)
      else raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, reducedMotion, speed, last])

  const play = useCallback(() => {
    if (indexRef.current >= last) setIndex(0)
    setPlaying(true)
  }, [last])
  const pause = useCallback(() => setPlaying(false), [])
  const reset = useCallback(() => { setPlaying(false); setIndex(0) }, [])
  const step = useCallback(() => {
    setPlaying(false)
    setIndex((i) => Math.min(last, i + Math.round(STEP_SECONDS / FRAME_SECONDS)))
  }, [last])
  const seek = useCallback((i) => { setPlaying(false); setIndex(Math.max(0, Math.min(last, Math.round(i)))) }, [last])
  const jumpToEnd = useCallback(() => { setPlaying(false); setIndex(last) }, [last])
  return { index: Math.min(index, last), playing, speed, setSpeed, play, pause, reset, step, seek, jumpToEnd, atEnd: index >= last }
}
