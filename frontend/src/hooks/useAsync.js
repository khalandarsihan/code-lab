import { useCallback, useEffect, useState } from 'react'

/** A readable sentence for a failed request (see adapters/frappe/api.js for the kinds). */
export function errorText(e) {
  if (e?.kind === 'network') return "We couldn't reach the server. Check your internet connection."
  if (e?.kind === 'retry') return 'The server had a problem. Please try again in a moment.'
  return e?.message || 'Something went wrong.'
}

/**
 * Runs `load()` when the component appears and whenever `deps` change.
 * Returns { status: 'loading' | 'ready' | 'error', data, error, reload }.
 */
export function useAsync(load, deps = []) {
  const [state, setState] = useState({ status: 'loading', data: null, error: null })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let alive = true
    setState((s) => ({ ...s, status: 'loading', error: null }))
    load().then(
      (data) => alive && setState({ status: 'ready', data, error: null }),
      (error) => alive && setState({ status: 'error', data: null, error }),
    )
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])
  const reload = useCallback(() => setTick((t) => t + 1), [])
  return { ...state, reload }
}
