import { useEffect, useState } from 'react'
import { isReducedMotion } from '../prefs/prefs.js'

const QUERY = '(prefers-reduced-motion: reduce)'

/** True when the person asked for less motion: in Code Lab's own settings or in their system. Follows changes while the page is open. */
export function useReducedMotion() {
  const [reduced, setReduced] = useState(isReducedMotion)
  useEffect(() => {
    const on = () => setReduced(isReducedMotion())
    on()
    const root = globalThis.document?.documentElement
    const observer = root && typeof MutationObserver === 'function' ? new MutationObserver(on) : null
    observer?.observe(root, { attributes: true, attributeFilter: ['data-motion'] })
    const query = typeof matchMedia === 'function' ? matchMedia(QUERY) : null
    query?.addEventListener?.('change', on)
    return () => {
      observer?.disconnect()
      query?.removeEventListener?.('change', on)
    }
  }, [])
  return reduced
}
