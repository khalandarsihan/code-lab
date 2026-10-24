// Local lesson adapter (VITE_BACKEND=local, the default): reads the bundled JSON files in src/lessons.
// adapters/frappe/lessons.js returns the same shapes (without solutions).
//
//   listLessons() -> Promise<[{ id, track, course, title, grade, runtime, taskCount }]>
//   getLesson(id) -> Promise<Lesson | null>     (the lesson has `course`, the course slug)
import courseDefs from '../../../../codelab/data/courses.json'
import { localizedLesson, localizedLessonTitle } from '../localizeContent.js'

const modules = import.meta.glob('../../lessons/*.json', { eager: true })

const trackSlug = (track) => track.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

/** "course" in the lesson file, else the course its track maps to (the same rule as the Frappe importer). */
const courseOf = (l) => l.course ?? courseDefs.find((c) => c.tracks.includes(trackSlug(l.track)))?.slug ?? null

const counters = {}
const lessons = Object.keys(modules)
  .sort()
  .map((path) => modules[path].default ?? modules[path])
  .map((l) => {
    const course = courseOf(l)
    counters[course] = (counters[course] ?? 0) + 1
    return { ...l, course, sequenceInCourse: counters[course] }
  })

export async function listLessons() {
  return lessons.map((l) => ({
    id: l.id,
    track: l.track,
    course: l.course,
    title: localizedLessonTitle(l),
    grade: l.grade,
    runtime: l.runtime,
    taskCount: l.tasks.length,
  }))
}

export async function getLesson(id) {
  const lesson = lessons.find((l) => l.id === id)
  if (!lesson) return null
  const { sequenceInCourse: _s, ...rest } = lesson
  return structuredClone(localizedLesson(rest))
}

/** Lesson facts for the course pages (local mode only): ids, counts and the order inside the course. */
export function lessonMeta() {
  return lessons.map((l) => ({
    id: l.id, title: localizedLessonTitle(l), grade: l.grade, runtime: l.runtime, course: l.course,
    taskCount: l.tasks.length, taskIds: l.tasks.map((t) => t.id), sequence: l.sequenceInCourse,
  }))
}
