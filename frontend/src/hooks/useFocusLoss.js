import { useEffect, useRef } from 'react'

/**
 * Tells `onLost` each time the student leaves the test page (switches tab or window). It is a count for the teacher
 * and nothing more: no warning, no penalty. Two events for one departure (blur then hidden) count once.
 */
export function useFocusLoss(enabled, onLost, { quietMs = 1500 } = {}) {
  const last = useRef(0)
  const callback = useRef(onLost)
  callback.current = onLost
  useEffect(() => {
    if (!enabled) return
    const lost = () => {
      const now = Date.now()
      if (now - last.current < quietMs) return
      last.current = now
      callback.current()
    }
    const onVisibility = () => document.visibilityState === 'hidden' && lost()
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('blur', lost)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('blur', lost)
    }
  }, [enabled, quietMs])
}
