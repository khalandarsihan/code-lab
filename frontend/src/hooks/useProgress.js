import { useCallback, useEffect, useRef, useState } from 'react'
import { getProgress, saveProgress } from '../adapters/progressAdapter.js'

const today = () => new Date().toISOString().slice(0, 10)

function emptyProgress(lesson) {
  return {
    status: 'not_started',
    timeSpentSec: 0,
    hintsUsed: 0,
    completedOn: null,
    tasks: Object.fromEntries(
      lesson.tasks.map((t) => [
        t.id,
        { status: 'todo', timeSpentSec: 0, hintsUsed: 0, completedOn: null, solutionViewed: false },
      ]),
    ),
  }
}

function recompute(p, lesson) {
  p.hintsUsed = Object.values(p.tasks).reduce((n, t) => n + t.hintsUsed, 0)
  const allPassed = lesson.tasks.every((t) => p.tasks[t.id]?.status === 'passed')
  if (allPassed) {
    p.status = 'completed'
    p.completedOn = p.completedOn || today()
  } else if (p.hintsUsed > 0 || p.timeSpentSec > 0 || Object.values(p.tasks).some((t) => t.status === 'passed')) {
    p.status = 'in_progress'
  }
  return p
}

/**
 * Progress for one lesson. Time is counted in a ref (no re-render every second)
 * and merged into state every few seconds; use getSeconds() for the timer.
 */
export function useProgress(lesson, currentTaskId) {
  const [progress, setProgress] = useState(null)
  const progressRef = useRef(null)
  const buffer = useRef({ lesson: 0, task: 0 })
  const taskIdRef = useRef(currentTaskId)
  const reported = useRef({}) // task id -> seconds already sent to the server with an attempt
  taskIdRef.current = currentTaskId

  const persist = useCallback(
    (p) => {
      if (lesson) saveProgress(lesson.id, p)
    },
    [lesson],
  )

  // Load when the lesson changes.
  useEffect(() => {
    if (!lesson) {
      setProgress(null)
      return
    }
    let alive = true
    buffer.current = { lesson: 0, task: 0 }
    getProgress(lesson.id).then((saved) => {
      if (!alive) return
      const base = emptyProgress(lesson)
      const merged = saved ? { ...base, ...saved, tasks: { ...base.tasks, ...saved.tasks } } : base
      reported.current = Object.fromEntries(Object.entries(merged.tasks).map(([id, t]) => [id, t.timeSpentSec]))
      progressRef.current = merged
      setProgress(merged)
    })
    return () => {
      alive = false
    }
  }, [lesson])

  const flush = useCallback(() => {
    const p = progressRef.current
    if (!p || !lesson) return
    const { lesson: ls, task } = buffer.current
    if (ls === 0 && task === 0) return
    buffer.current = { lesson: 0, task: 0 }
    const next = structuredClone(p)
    next.timeSpentSec += ls
    const t = next.tasks[taskIdRef.current]
    if (t) t.timeSpentSec += task
    recompute(next, lesson)
    progressRef.current = next
    setProgress(next)
    persist(next)
  }, [lesson, persist])

  // One-second clock while the tab is visible.
  useEffect(() => {
    if (!lesson) return
    let n = 0
    const id = setInterval(() => {
      if (document.visibilityState !== 'visible' || !progressRef.current) return
      buffer.current.lesson += 1
      buffer.current.task += 1
      if (++n % 5 === 0) flush()
    }, 1000)
    const onHide = () => flush()
    window.addEventListener('pagehide', onHide)
    return () => {
      clearInterval(id)
      window.removeEventListener('pagehide', onHide)
      flush()
    }
  }, [lesson, flush])

  // Time on a task is attributed to it, so flush before the task changes.
  const prevTask = useRef(currentTaskId)
  useEffect(() => {
    if (prevTask.current !== currentTaskId) {
      const { lesson: ls, task } = buffer.current
      const p = progressRef.current
      if (p && (ls || task)) {
        const next = structuredClone(p)
        next.timeSpentSec += ls
        if (next.tasks[prevTask.current]) next.tasks[prevTask.current].timeSpentSec += task
        buffer.current = { lesson: 0, task: 0 }
        progressRef.current = recompute(next, lesson)
        setProgress(progressRef.current)
        persist(progressRef.current)
      }
      prevTask.current = currentTaskId
    }
  }, [currentTaskId, lesson, persist])

  const update = useCallback(
    (fn) => {
      const p = progressRef.current
      if (!p || !lesson) return
      const next = structuredClone(p)
      fn(next)
      recompute(next, lesson)
      progressRef.current = next
      setProgress(next)
      persist(next)
    },
    [lesson, persist],
  )

  const markPassed = useCallback(
    (taskId) =>
      update((p) => {
        const t = p.tasks[taskId]
        if (t && t.status !== 'passed') {
          t.status = 'passed'
          t.completedOn = today()
        }
      }),
    [update],
  )

  const revealHint = useCallback(
    (taskId, count) =>
      update((p) => {
        const t = p.tasks[taskId]
        if (t && count > t.hintsUsed) t.hintsUsed = count
      }),
    [update],
  )

  const markSolutionViewed = useCallback(
    (taskId) =>
      update((p) => {
        if (p.tasks[taskId]) p.tasks[taskId].solutionViewed = true
      }),
    [update],
  )

  const getSeconds = useCallback(
    () => (progressRef.current?.timeSpentSec ?? 0) + buffer.current.lesson,
    [],
  )

  /** Seconds spent on a task since the previous call (what the next attempt reports to the server). */
  const takeTaskSeconds = useCallback((taskId) => {
    const t = progressRef.current?.tasks[taskId]
    if (!t) return 0
    const total = t.timeSpentSec + (taskId === taskIdRef.current ? buffer.current.task : 0)
    const delta = Math.max(0, total - (reported.current[taskId] ?? 0))
    reported.current[taskId] = total
    return delta
  }, [])

  return { progress, markPassed, revealHint, markSolutionViewed, getSeconds, takeTaskSeconds }
}
