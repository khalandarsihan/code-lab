import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { getRunner } from '../runners/index.js'

/**
 * Connects the page to the runner for a runtime ("python", "web", ...).
 * Components never talk to Pyodide or iframes directly.
 */
export function useRunner(runtime, lessonId) {
  const runner = getRunner(runtime)
  const status = useSyncExternalStore(
    useCallback((cb) => runner.subscribe(cb), [runner]),
    () => runner.getStatus(),
  )
  const [lastRun, setLastRun] = useState(null)
  const [running, setRunning] = useState(false)

  useEffect(() => {
    runner.warmUp()
  }, [runner])

  useEffect(() => {
    setLastRun(null)
  }, [lessonId])

  const run = useCallback(
    async (code, opts) => {
      setRunning(true)
      try {
        const result = await runner.run(code, opts)
        setLastRun({ ...result, code })
        return result
      } finally {
        setRunning(false)
      }
    },
    [runner],
  )

  const check = useCallback((code, tests) => runner.check(code, tests), [runner])

  return { status, running, lastRun, run, check }
}
