import { useEffect, useState, useCallback } from 'react'
import { getLesson, listLessons } from '../adapters/lessonAdapter.js'

/** Loads the lesson list, and the selected lesson. */
export function useLesson(lessonId) {
  const [catalog, setCatalog] = useState([])
  const [lesson, setLesson] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    listLessons().then(setCatalog, (e) => setError(String(e)))
  }, [])

  useEffect(() => {
    if (!lessonId) return
    let alive = true
    setLesson(null)
    getLesson(lessonId).then(
      (l) => alive && (l ? setLesson(l) : setError(`Lesson "${lessonId}" was not found.`)),
      (e) => alive && setError(String(e)),
    )
    return () => {
      alive = false
    }
  }, [lessonId])

  const firstLessonId = catalog[0]?.id ?? null
  const nextLessonId = useCallback(
    (id) => {
      const i = catalog.findIndex((l) => l.id === id)
      return i >= 0 && i < catalog.length - 1 ? catalog[i + 1].id : null
    },
    [catalog],
  )

  return { catalog, lesson, error, firstLessonId, nextLessonId }
}
