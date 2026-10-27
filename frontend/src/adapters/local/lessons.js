// Local lesson adapter (VITE_BACKEND=local, the default): reads the bundled JSON files in src/lessons.
// adapters/frappe/lessons.js returns the same shapes (without solutions).
//
//   listLessons() -> Promise<[{ id, track, course, title, grade, runtime, taskCount }]>
//   getLesson(id) -> Promise<Lesson | null>     (the lesson has `course`, the course slug)
import courseDefs from '../../../../codelab/data/courses.json'
import { localizedLesson, localizedLessonTitle } from '../localizeContent.js'
import index from './lessonIndex.json'

// The facts about every lesson (titles, task ids, tags) are in a small index made by scripts/lesson-index.mjs; the lessons
// themselves are separate files that are fetched when a lesson is opened.
const files = import.meta.glob('../../lessons/*.json', { import: 'default' })

const trackSlug = (track) => track.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

/** "course" in the lesson file, else the course its track maps to (the same rule as the Frappe importer). */
const courseOf = (l) => l.course ?? courseDefs.find((c) => c.tracks.includes(trackSlug(l.track)))?.slug ?? null

const counters = {}
const lessons = index.map((l) => {
  const course = courseOf(l)
  counters[course] = (counters[course] ?? 0) + 1
  return { ...l, course, ar: l.arTitle ? { title: l.arTitle } : undefined, sequenceInCourse: counters[course] }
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
  const entry = lessons.find((l) => l.id === id)
  if (!entry) return null
  const [lesson, { publicSpec }] = await Promise.all([files[`../../lessons/${entry.file}`](), import('../../tasks/checkers/index.js')])
  const copy = structuredClone(localizedLesson({ ...lesson, course: entry.course }))
  // An activity reaches the page the same way in both modes: `spec` is the public spec. The demo keeps the full one
  // (`fullSpec`) so the page can check an answer itself; the Frappe build never has it.
  for (const task of copy.tasks) {
    if (task.type && task.type !== 'code') {
      task.fullSpec = task.spec
      task.spec = publicSpec(task.type, task.spec)
    }
  }
  return copy
}

/** Lesson facts for the course pages (local mode only): ids, counts and the order inside the course. */
export function lessonMeta() {
  return lessons.map((l) => ({
    id: l.id, title: localizedLessonTitle(l), grade: l.grade, runtime: l.runtime, course: l.course,
    teacherReviewRecommended: l.teacherReviewRecommended === true,
    learningObjectives: l.learningObjectives, curriculumTags: l.curriculumTags,
    taskCount: l.tasks.length, taskIds: l.tasks.map((t) => t.id), sequence: l.sequenceInCourse,
  }))
}

/** { lessonId: { course, tasks: { taskId: { type, challenge } } } } for the rewards (task kinds decide some badges and the stars). */
export function taskKinds() {
  return Object.fromEntries(
    lessons.map((l) => [l.id, { course: l.course, tasks: Object.fromEntries(l.tasks.map((t) => [t.id, { type: t.type, challenge: t.challenge === true }])) }]),
  )
}
