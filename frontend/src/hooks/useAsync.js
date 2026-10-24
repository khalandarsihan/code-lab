import { useCallback, useEffect, useState } from 'react'
import i18n from '../i18n/index.js'

/** A readable sentence for a failed request (see adapters/frappe/api.js for the kinds). */
export function errorText(e, t = i18n.t.bind(i18n)) {
  if (e?.kind === 'network') return t('errors.network')
  if (e?.kind === 'retry') return t('errors.server')
  return e?.message || t('errors.generic')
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
