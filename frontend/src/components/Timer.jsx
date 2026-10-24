import { useEffect, useState } from 'react'

export function formatTime(sec) {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

/** Shows time spent. Re-renders by itself so the whole page doesn't tick. */
export default function Timer({ getSeconds }) {
  const [, setTick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 1000)
    return () => clearInterval(id)
  }, [])
  return (
    <span className="timer" role="timer" aria-label="Time spent on this lesson">
      <span aria-hidden="true">⏱</span> {formatTime(getSeconds())}
    </span>
  )
}
