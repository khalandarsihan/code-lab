// Courses, the student home and (not available here) the teacher pages for local/demo mode.
// Everything is worked out in the browser from the bundled lessons and localStorage, with the same
// arithmetic as the server (src/courses/courseProgress.js mirrors codelab/stats.py).
import courseDefs from '../../../../codelab/data/courses.json'
import { buildHome, countsFromLocal, courseTotals, lessonRows, nextLessonId, summarizeCourses } from '../../courses/courseProgress.js'
import { levelsOf } from '../../courses/paths.js'
import { readAll } from '../draftStore.js'
import { lessonMeta } from './lessons.js'
import { localizedCourse } from '../localizeContent.js'
import { readActivity } from './progress.js'

const courseList = () =>
  courseDefs.map((c) => localizedCourse({
    slug: c.slug, title: c.title, description: c.description, gradeBand: c.grade_band, category: c.category,
    icon: c.icon, accentColor: c.accent_color, estimatedHours: c.estimated_hours, sequence: c.sequence, ar: c.ar,
    curriculumTags: c.curriculum_tags ?? [], learningObjectives: c.learning_objectives ?? [],
    path: c.path ?? null, level: c.level ?? null, recommendedPrerequisite: c.recommended_prerequisite ?? null,
  }))

const iso = (d) => (d ? d.toISOString() : null)

function snapshot() {
  const lessons = lessonMeta()
  const progress = readAll('codelab.progress.v1')
  const activity = readActivity()
  return { lessons, progress, activity, counts: countsFromLocal(lessons, progress, activity) }
}

export async function listCourses() {
  const courses = courseList()
  const { lessons, counts } = snapshot()
  return summarizeCourses(courses, lessons, counts).map(({ course, rows, totals }) => ({ ...course, ...totals, nextLessonId: nextLessonId(rows) }))
}

export async function getCourse(slug) {
  const course = courseList().find((c) => c.slug === slug)
  if (!course) return null
  const { lessons, counts } = snapshot()
  const rows = lessonRows(lessons.filter((l) => l.course === slug), counts)
  const totals = courseTotals(rows)
  // The levels of this course's learning path that have lessons (only this, so a path is a few names, not every course's progress).
  const pathLevels = levelsOf(summarizeCourses(courseList(), lessons, counts).map((c) => c.course), course.path)
    .map((c) => ({ slug: c.slug, title: c.title, gradeBand: c.gradeBand, level: c.level }))
  return {
    ...course, ...totals, pathLevels, nextLessonId: nextLessonId(rows), started: totals.status !== 'not_started',
    lessons: rows.map((r) => ({ ...r, lastAttemptOn: iso(r.lastAttemptOn), teacherReviewRecommended: lessons.find((l) => l.id === r.id)?.teacherReviewRecommended === true, learningObjectives: lessons.find((l) => l.id === r.id)?.learningObjectives ?? [], curriculumTags: lessons.find((l) => l.id === r.id)?.curriculumTags ?? [] })),
  }
}

export async function getHome() {
  const { lessons, progress, activity } = snapshot()
  return buildHome({ courses: courseList(), lessons, progress, activity })
}

// ---- teachers need a server with accounts and classes -----------------------------------------------
const unavailable = async () => {
  throw new Error('Teacher pages need a Code Lab server. They are not part of the local demo.')
}
export const listClasses = unavailable
export const getClassOverview = unavailable
export const setClassOptions = unavailable
export const getStudentAttempts = unavailable
export const getAttemptCode = unavailable
