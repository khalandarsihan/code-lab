// Course progress arithmetic for the local/demo mode (no server to do it). It mirrors codelab/stats.py,
// so a course looks the same in both modes: same percentages, same statuses, same "where to continue".
// Plain functions, no React and no browser APIs.

export const percent = (done, total) => (total ? Math.min(100, Math.round((100 * done) / total)) : 0)

/** 'completed' | 'in_progress' | 'not_started' */
export function lessonStatus(total, done, attempted) {
  if (total && done >= total) return 'completed'
  return done > 0 || attempted ? 'in_progress' : 'not_started'
}

/**
 * One row per lesson of a course, in course order, with the student's status.
 * lessons: [{ id, title, grade, runtime, taskCount, sequence }]
 * counts:  { [lessonId]: { completed, attempted, last: Date | null } }
 */
export function lessonRows(lessons, counts) {
  return [...lessons]
    .sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0))
    .map((l) => {
      const c = counts[l.id] ?? { completed: 0, attempted: false, last: null }
      // never more than the lesson has (progress for tasks that were removed must not give 150%)
      const done = Math.min(c.completed, l.taskCount)
      return {
        id: l.id,
        title: l.title,
        grade: l.grade,
        runtime: l.runtime,
        sequence: l.sequence ?? 0,
        taskCount: l.taskCount,
        completedTasks: done,
        percent: percent(done, l.taskCount),
        status: lessonStatus(l.taskCount, done, c.attempted),
        lastAttemptOn: c.last,
      }
    })
}

export function courseTotals(rows) {
  const taskCount = rows.reduce((n, r) => n + r.taskCount, 0)
  const completedTasks = rows.reduce((n, r) => n + r.completedTasks, 0)
  const completedLessons = rows.filter((r) => r.status === 'completed').length
  let status = 'not_started'
  if (rows.length && completedLessons === rows.length) status = 'completed'
  else if (rows.some((r) => r.status !== 'not_started')) status = 'in_progress'
  return { lessonCount: rows.length, completedLessons, taskCount, completedTasks, percent: percent(completedTasks, taskCount), status }
}

/** Where to continue: the unfinished lesson worked on most recently, else the first unfinished one, else null. */
export function nextLessonId(rows) {
  const open = rows.filter((r) => r.status !== 'completed')
  const touched = open.filter((r) => r.lastAttemptOn)
  if (touched.length) return touched.reduce((a, b) => (b.lastAttemptOn > a.lastAttemptOn ? b : a)).id
  return open[0]?.id ?? null
}

/** [{ course, rows, totals }] for each course that has lessons (the courses' own order is kept). */
export function summarizeCourses(courses, lessons, counts) {
  return courses
    .map((course) => {
      const rows = lessonRows(lessons.filter((l) => l.course === course.slug), counts)
      return { course, rows, totals: courseTotals(rows) }
    })
    .filter((c) => c.rows.length)
}

// ---- dates ------------------------------------------------------------------------------------
const pad = (n) => String(n).padStart(2, '0')
/** 'YYYY-MM-DD' in the browser's own time zone. */
export const localDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12)

/** Days in a row with an attempt, counting back from today (a day not played yet today does not break it). */
export function currentStreak(activeDays, today) {
  let day = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12)
  if (!activeDays.has(localDay(day))) day = addDays(day, -1)
  let streak = 0
  while (activeDays.has(localDay(day))) {
    streak += 1
    day = addDays(day, -1)
  }
  return streak
}

/** Attempts for each of the last `days` days, oldest first, today last. */
export function weeklyActivity(counts, today, days = 7) {
  return Array.from({ length: days }, (_, i) => {
    const date = localDay(addDays(today, i - (days - 1)))
    return { date, attempts: counts[date] ?? 0 }
  })
}

// ---- the home page, computed from local data ------------------------------------------------------
/**
 * progress: the local progress map { [lessonId]: { tasks: { [taskId]: { status: 'passed' | 'todo' } } } }
 * activity: the local attempt log, newest last: [{ lesson, task, passed, score, seconds, t: ISO string }]
 */
export function countsFromLocal(lessons, progress, activity) {
  const last = {}
  for (const a of activity) {
    const t = new Date(a.t)
    if (!last[a.lesson] || t > last[a.lesson]) last[a.lesson] = t
  }
  return Object.fromEntries(
    lessons.map((l) => {
      const tasks = progress[l.id]?.tasks ?? {}
      const completed = l.taskIds.filter((id) => tasks[id]?.status === 'passed').length
      return [l.id, { completed, attempted: completed > 0 || Boolean(last[l.id]), last: last[l.id] ?? null }]
    }),
  )
}

export function buildHome({ courses, lessons, progress, activity, now = new Date() }) {
  const counts = countsFromLocal(lessons, progress, activity)
  const summary = summarizeCourses(courses, lessons, counts)
  const index = new Map(summary.flatMap(({ course, rows }) => rows.map((r) => [r.id, { course, rows, row: r }])))
  const byId = new Map(lessons.map((l) => [l.id, l]))
  const taskNumber = (a) => byId.get(a.lesson).taskIds.indexOf(a.task) + 1

  const mine = [...activity].filter((a) => index.has(a.lesson)).sort((a, b) => new Date(b.t) - new Date(a.t))
  const recentResults = mine.slice(0, 10).map((a) => {
    const { course, row } = index.get(a.lesson)
    return {
      lessonId: a.lesson, lessonTitle: row.title, courseSlug: course.slug, courseTitle: course.title,
      taskId: a.task, taskNumber: taskNumber(a), passed: a.passed, score: a.score, timeSpentSeconds: a.seconds, attemptedOn: a.t,
    }
  })

  let continueLearning = null
  if (mine[0]) {
    const last = mine[0]
    const { course, rows, row } = index.get(last.lesson)
    const base = { courseSlug: course.slug, courseTitle: course.title, accentColor: course.accentColor, icon: course.icon }
    if (row.status !== 'completed') {
      continueLearning = { reason: 'continue', ...base, lessonId: row.id, lessonTitle: row.title, taskId: last.task, taskNumber: taskNumber(last), taskCount: row.taskCount, completedTasks: row.completedTasks }
    } else {
      const next = rows.find((r) => r.id === nextLessonId(rows))
      if (next) continueLearning = { reason: 'next_lesson', ...base, lessonId: next.id, lessonTitle: next.title, taskId: null, taskNumber: null, taskCount: next.taskCount, completedTasks: next.completedTasks }
    }
  }

  const perDay = {}
  for (const a of activity) {
    const day = localDay(new Date(a.t))
    perDay[day] = (perDay[day] ?? 0) + 1
  }

  const courseProgress = summary
    .filter((c) => c.totals.status !== 'not_started')
    .map(({ course, rows, totals }) => ({
      ...course, ...totals, nextLessonId: nextLessonId(rows),
      lastActivity: rows.map((r) => r.lastAttemptOn).filter(Boolean).sort((a, b) => b - a)[0]?.toISOString() ?? null,
    }))
    .sort((a, b) => (b.lastActivity ?? '').localeCompare(a.lastActivity ?? ''))

  return {
    continueLearning,
    courseProgress,
    recentResults,
    weeklyActivity: weeklyActivity(perDay, now),
    totalCompletedTasks: summary.reduce((n, c) => n + c.totals.completedTasks, 0),
    streakDays: currentStreak(new Set(Object.keys(perDay)), now),
    upcomingTests: [],
  }
}
