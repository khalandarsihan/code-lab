import { useEffect, useState } from 'react'

const QUERY = '(prefers-reduced-motion: reduce)'
const read = () => typeof matchMedia === 'function' && matchMedia(QUERY).matches

/** True when the person asked their system for less motion. Follows changes while the page is open. */
export function useReducedMotion() {
  const [reduced, setReduced] = useState(read)
  useEffect(() => {
    if (typeof matchMedia !== 'function') return undefined
    const query = matchMedia(QUERY)
    const on = () => setReduced(query.matches)
    query.addEventListener?.('change', on)
    return () => query.removeEventListener?.('change', on)
  }, [])
  return reduced
}
