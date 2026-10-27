import { useCallback, useEffect, useRef, useState } from 'react'

export { SPEEDS } from './describe.js'

const STEPPED_EVERY_MS = 450

/**
 * Plays back a finished run of `frameCount` frames. At speed 1 the whole run takes about 20 seconds, however long the scenario is
 * (a greenhouse day or a minute at a junction); the speeds multiply that. When the person prefers reduced motion it is a stepped
 * replay instead: it jumps a fixed share of the run every 450 ms, so nothing glides.
 */
export function usePlayback(frameCount, reducedMotion, speeds = [1, 2, 4, 8]) {
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(speeds[0])
  const last = Math.max(0, frameCount - 1)
  const indexRef = useRef(0)
  indexRef.current = index
  const fps = Math.max(8, frameCount / 20)

  useEffect(() => {
    if (!playing) return undefined
    if (reducedMotion) {
      const jump = Math.max(1, Math.round((frameCount / 40) * speed))
      const id = setInterval(() => {
        const next = Math.min(last, indexRef.current + jump)
        setIndex(next)
        if (next >= last) setPlaying(false)
      }, STEPPED_EVERY_MS)
      return () => clearInterval(id)
    }
    let raf = 0
    let prev = null
    let clock = indexRef.current / fps
    const tick = (now) => {
      if (prev !== null) clock += ((now - prev) / 1000) * speed
      prev = now
      const next = Math.min(last, Math.floor(clock * fps))
      if (next !== indexRef.current) setIndex(next)
      if (next >= last) setPlaying(false)
      else raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, reducedMotion, speed, last, fps, frameCount])

  const play = useCallback(() => {
    if (indexRef.current >= last) setIndex(0)
    setPlaying(true)
  }, [last])
  const pause = useCallback(() => setPlaying(false), [])
  const reset = useCallback(() => { setPlaying(false); setIndex(0) }, [])
  const seek = useCallback((i) => setIndex(Math.max(0, Math.min(last, Math.round(i)))), [last])
  return { index, playing, speed, setSpeed, play, pause, reset, seek, atEnd: index >= last && frameCount > 0, last }
}
