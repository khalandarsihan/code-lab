import { useEffect, useState, useCallback, useMemo } from 'react'
import { getCourse } from '../adapters/courseAdapter.js'
import { getLesson } from '../adapters/lessonAdapter.js'

/**
 * Loads a course (its ordered lessons) and one lesson of it.
 * `catalog` is the course's lessons in the shape the lesson picker uses; previous/next stay inside the course.
 */
export function useLesson(courseSlug, lessonId) {
  const [course, setCourse] = useState(null)
  const [lesson, setLesson] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    let alive = true
    setCourse(null)
    getCourse(courseSlug).then(
      (c) => alive && (c ? setCourse(c) : setError(`Course "${courseSlug}" was not found.`)),
      (e) => alive && setError(e?.message ?? String(e)),
    )
    return () => {
      alive = false
    }
  }, [courseSlug])

  useEffect(() => {
    if (!lessonId) return
    let alive = true
    setLesson(null)
    setError(null)
    getLesson(lessonId).then(
      (l) => alive && (l ? setLesson(l) : setError(`Lesson "${lessonId}" was not found.`)),
      (e) => alive && setError(e?.message ?? String(e)),
    )
    return () => {
      alive = false
    }
  }, [lessonId])

  const catalog = useMemo(
    () => (course?.lessons ?? []).map((l) => ({ id: l.id, title: l.title, grade: l.grade, runtime: l.runtime, taskCount: l.taskCount, track: course.title })),
    [course],
  )
  const neighbour = useCallback(
    (id, step) => {
      const i = catalog.findIndex((l) => l.id === id)
      return i >= 0 && catalog[i + step] ? catalog[i + step] : null
    },
    [catalog],
  )
  const nextLesson = useCallback((id) => neighbour(id, 1), [neighbour])
  const prevLesson = useCallback((id) => neighbour(id, -1), [neighbour])

  return { course, catalog, lesson, error, nextLesson, prevLesson }
}
