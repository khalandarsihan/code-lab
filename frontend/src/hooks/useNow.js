import { useEffect, useState } from 'react'
import { serverClock } from '../assessment/serverClock.js'

/** The server's current time in ms, refreshed every `everyMs`. */
export function useNow(everyMs = 1000) {
  const [now, setNow] = useState(() => serverClock.nowMs())
  useEffect(() => {
    const id = setInterval(() => setNow(serverClock.nowMs()), everyMs)
    return () => clearInterval(id)
  }, [everyMs])
  return now
}
