import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildHome, countsFromLocal, courseTotals, currentStreak, lessonRows, lessonStatus, localDay, nextLessonId, percent, summarizeCourses, weeklyActivity,
} from '../../src/courses/courseProgress.js'
import { categoriesOf, coversGrade, filterCourses, gradeRange, sortCourses } from '../../src/courses/catalogue.js'
import { firstName, formatDuration, formatHours, initials, parseServerDate, timeAgo, weekdayShort } from '../../src/courses/format.js'
import { camelize } from '../../src/adapters/camelize.js'

const lesson = (id, sequence, taskCount, course = 'c1') => ({
  id, title: `Lesson ${id}`, grade: 6, runtime: 'python', taskCount, sequence, course, taskIds: Array.from({ length: taskCount }, (_, i) => `t${i + 1}`),
})
const D = (s) => new Date(s)

// ---- percentages and statuses ---------------------------------------------------------------------
test('percent rounds, copes with nothing to do and never passes 100', () => {
  assert.equal(percent(0, 0), 0)
  assert.equal(percent(1, 3), 33)
  assert.equal(percent(2, 3), 67)
  assert.equal(percent(3, 3), 100)
  assert.equal(percent(9, 3), 100)
})

test('lesson status', () => {
  assert.equal(lessonStatus(4, 4, true), 'completed')
  assert.equal(lessonStatus(4, 1, true), 'in_progress')
  assert.equal(lessonStatus(4, 0, true), 'in_progress') // tried, nothing passed yet
  assert.equal(lessonStatus(4, 0, false), 'not_started')
  assert.equal(lessonStatus(0, 0, false), 'not_started') // a lesson without tasks is never "completed"
})

test('lessons come in course order and counts are capped at the number of tasks', () => {
  const rows = lessonRows([lesson('b', 2, 4), lesson('a', 1, 2)], { a: { completed: 5, attempted: true, last: null }, b: { completed: 1, attempted: true, last: null } })
  assert.deepEqual(rows.map((r) => r.id), ['a', 'b'])
  assert.deepEqual([rows[0].completedTasks, rows[0].percent, rows[0].status], [2, 100, 'completed'])
  assert.deepEqual([rows[1].completedTasks, rows[1].percent, rows[1].status], [1, 25, 'in_progress'])
})

test('course totals add up the lessons', () => {
  const none = courseTotals([])
  assert.deepEqual([none.lessonCount, none.percent, none.status], [0, 0, 'not_started'])

  const rows = lessonRows([lesson('a', 1, 2), lesson('b', 2, 2)], { a: { completed: 2, attempted: true }, b: { completed: 1, attempted: true } })
  const t = courseTotals(rows)
  assert.deepEqual([t.taskCount, t.completedTasks, t.percent, t.completedLessons, t.status], [4, 3, 75, 1, 'in_progress'])

  const all = courseTotals(lessonRows([lesson('a', 1, 2)], { a: { completed: 2, attempted: true } }))
  assert.deepEqual([all.percent, all.status], [100, 'completed'])
  assert.equal(courseTotals(lessonRows([lesson('a', 1, 2)], { a: { completed: 0, attempted: true } })).status, 'in_progress')
})

test('where to continue: the unfinished lesson used last, else the first unfinished, else nothing', () => {
  const ls = [lesson('a', 1, 2), lesson('b', 2, 2), lesson('c', 3, 2)]
  assert.equal(nextLessonId(lessonRows(ls, {})), 'a')
  const counts = { a: { completed: 2, attempted: true, last: D('2026-10-01') }, c: { completed: 0, attempted: true, last: D('2026-10-05') } }
  assert.equal(nextLessonId(lessonRows(ls, counts)), 'c')
  assert.equal(nextLessonId(lessonRows(ls, { a: counts.a })), 'b')
  const done = Object.fromEntries(ls.map((l) => [l.id, { completed: 2, attempted: true, last: null }]))
  assert.equal(nextLessonId(lessonRows(ls, done)), null)
})

test('courses without lessons are left out and lessons go to their own course', () => {
  const courses = [{ slug: 'c1' }, { slug: 'c2' }, { slug: 'empty' }]
  const ls = [lesson('a', 1, 2, 'c1'), lesson('b', 1, 4, 'c2')]
  const summary = summarizeCourses(courses, ls, {})
  assert.deepEqual(summary.map((s) => s.course.slug), ['c1', 'c2'])
  assert.deepEqual(summary.map((s) => s.totals.taskCount), [2, 4])
})

// ---- local counts ---------------------------------------------------------------------------------
test('counts come from passed tasks and from the attempt log', () => {
  const ls = [lesson('a', 1, 3), lesson('b', 2, 2), lesson('c', 3, 2)]
  const progress = { a: { tasks: { t1: { status: 'passed' }, t2: { status: 'passed' }, t3: { status: 'todo' }, gone: { status: 'passed' } } } }
  const activity = [{ lesson: 'b', task: 't1', passed: false, score: 50, seconds: 5, t: '2026-10-20T10:00:00' }]
  const counts = countsFromLocal(ls, progress, activity)
  assert.deepEqual([counts.a.completed, counts.a.attempted], [2, true]) // the removed task "gone" does not count
  assert.deepEqual([counts.b.completed, counts.b.attempted], [0, true])
  assert.deepEqual([counts.c.completed, counts.c.attempted, counts.c.last], [0, false, null])
})

// ---- streak and the week ----------------------------------------------------------------------------
const TODAY = new Date(2026, 9, 24, 15, 30) // 24 Oct 2026
const days = (...offsets) => new Set(offsets.map((n) => localDay(new Date(2026, 9, 24 - n, 12))))

test('streak counts back from today, and today not played yet does not break it', () => {
  assert.equal(currentStreak(days(0, 1, 2), TODAY), 3)
  assert.equal(currentStreak(days(1, 2), TODAY), 2)
  assert.equal(currentStreak(days(0, 1, 3, 4), TODAY), 2)
  assert.equal(currentStreak(days(2, 3), TODAY), 0)
  assert.equal(currentStreak(new Set(), TODAY), 0)
})

test('streak survives a month boundary', () => {
  const today = new Date(2026, 10, 2, 9)
  const set = new Set(['2026-11-02', '2026-11-01', '2026-10-31', '2026-10-30'])
  assert.equal(currentStreak(set, today), 4)
})

test('the weekly activity is seven days, oldest first, today last', () => {
  const week = weeklyActivity({ '2026-10-24': 4, '2026-10-20': 2, '2026-10-01': 9 }, TODAY)
  assert.equal(week.length, 7)
  assert.equal(week[0].date, '2026-10-18')
  assert.deepEqual(week[6], { date: '2026-10-24', attempts: 4 })
  assert.equal(week.reduce((n, d) => n + d.attempts, 0), 6)
})

// ---- the whole local home ------------------------------------------------------------------------------
const courses = [
  { slug: 'c1', title: 'Course One', accentColor: 'blue', icon: 'code' },
  { slug: 'c2', title: 'Course Two', accentColor: 'teal', icon: 'database' },
]
const lessons = [lesson('a', 1, 2, 'c1'), lesson('b', 2, 2, 'c1'), lesson('x', 1, 2, 'c2')]
const at = (s) => s

test('a new student has an empty but complete home', () => {
  const home = buildHome({ courses, lessons, progress: {}, activity: [], now: TODAY })
  assert.equal(home.continueLearning, null)
  assert.deepEqual([home.courseProgress, home.recentResults, home.upcomingTests], [[], [], []])
  assert.deepEqual([home.totalCompletedTasks, home.streakDays, home.weeklyActivity.length], [0, 0, 7])
})

test('continue learning points at the last task tried, then at the next lesson once that one is finished', () => {
  const activity = [
    { lesson: 'a', task: 't1', passed: true, score: 100, seconds: 10, t: at('2026-10-24T09:00:00') },
    { lesson: 'a', task: 't2', passed: false, score: 50, seconds: 20, t: at('2026-10-24T09:05:00') },
  ]
  const progress = { a: { tasks: { t1: { status: 'passed' }, t2: { status: 'todo' } } } }
  let home = buildHome({ courses, lessons, progress, activity, now: TODAY })
  assert.deepEqual(
    [home.continueLearning.reason, home.continueLearning.lessonId, home.continueLearning.taskId, home.continueLearning.taskNumber, home.continueLearning.completedTasks],
    ['continue', 'a', 't2', 2, 1],
  )
  assert.equal(home.continueLearning.accentColor, 'blue')

  progress.a.tasks.t2.status = 'passed'
  activity.push({ lesson: 'a', task: 't2', passed: true, score: 100, seconds: 5, t: at('2026-10-24T09:10:00') })
  home = buildHome({ courses, lessons, progress, activity, now: TODAY })
  assert.deepEqual([home.continueLearning.reason, home.continueLearning.lessonId, home.continueLearning.taskId], ['next_lesson', 'b', null])
  assert.deepEqual([home.totalCompletedTasks, home.streakDays], [2, 1])
  assert.equal(home.recentResults[0].taskId, 't2') // newest first
  assert.equal(home.recentResults[0].passed, true)
  assert.deepEqual(home.courseProgress.map((c) => [c.slug, c.percent, c.nextLessonId]), [['c1', 50, 'b']])
})

test('nothing to continue once the whole course is finished', () => {
  const progress = { a: { tasks: { t1: { status: 'passed' }, t2: { status: 'passed' } } }, b: { tasks: { t1: { status: 'passed' }, t2: { status: 'passed' } } } }
  const activity = [{ lesson: 'b', task: 't2', passed: true, score: 100, seconds: 5, t: '2026-10-24T09:10:00' }]
  assert.equal(buildHome({ courses, lessons, progress, activity, now: TODAY }).continueLearning, null)
})

test('recent results are limited to ten, newest first', () => {
  const activity = Array.from({ length: 13 }, (_, i) => ({ lesson: 'a', task: 't1', passed: false, score: 0, seconds: 1, t: `2026-10-${10 + i}T09:00:00` }))
  const { recentResults } = buildHome({ courses, lessons, progress: {}, activity, now: TODAY })
  assert.equal(recentResults.length, 10)
  assert.equal(recentResults[0].attemptedOn, '2026-10-22T09:00:00')
})

// ---- the catalogue -------------------------------------------------------------------------------------
const catalogue = [
  { slug: 'sql', title: 'SQL Fundamentals', description: 'Ask questions of databases', category: 'Databases', gradeBand: 'Grades 9-12' },
  { slug: 'py', title: 'Python Basics', description: 'Print and loops', category: 'Python', gradeBand: 'Grades 6-8' },
  { slug: 'web', title: 'HTML & CSS Basics', description: 'Build a page', category: 'Web', gradeBand: 'Grades 6-8' },
  { slug: 'misc', title: 'Odd one', description: '', category: 'Python', gradeBand: '' },
]

test('grade bands are read as a first and last grade', () => {
  assert.deepEqual(gradeRange({ gradeBand: 'Grades 5-9' }), { min: 5, max: 9 })
  assert.deepEqual(gradeRange({ gradeBand: 'Grade 7' }), { min: 7, max: 7 })
  assert.deepEqual(gradeRange({ gradeBand: 'Grades 4–6' }), { min: 4, max: 6 }) // en dash
  assert.deepEqual(gradeRange({ gradeBand: 'x', minGrade: 6, maxGrade: 8 }), { min: 6, max: 8 })
  assert.equal(gradeRange({ gradeBand: '' }), null)
  assert.equal(coversGrade({ gradeBand: 'Grades 5-9' }, 9), true)
  assert.equal(coversGrade({ gradeBand: 'Grades 5-9' }, 10), false)
  assert.equal(coversGrade({ gradeBand: '' }, 6), false)
})

test('sorting: all grades by first grade then category then title; one grade by category group then title', () => {
  assert.deepEqual(sortCourses(catalogue).map((c) => c.slug), ['py', 'web', 'sql', 'misc'])
  const mixed = [
    { slug: 'rb', title: 'Robots', category: 'Robotics', gradeBand: 'Grades 4-7' },
    { slug: 'w', title: 'Web', category: 'Web', gradeBand: 'Grades 6-8' },
    { slug: 'cb', title: 'Basics', category: 'Computer Basics', gradeBand: 'Grades 4-6' },
    { slug: 'py', title: 'Python', category: 'Python', gradeBand: 'Grades 6-10' },
  ]
  assert.deepEqual(sortCourses(mixed).map((c) => c.slug), ['cb', 'rb', 'py', 'w'])
  assert.deepEqual(sortCourses(mixed, 6).map((c) => c.slug), ['cb', 'py', 'w', 'rb'])
})

test('category chips and search', () => {
  assert.deepEqual(categoriesOf(catalogue), [{ name: 'Databases', count: 1 }, { name: 'Python', count: 2 }, { name: 'Web', count: 1 }])
  assert.deepEqual(filterCourses(catalogue, { category: 'Python' }).map((c) => c.slug), ['py', 'misc'])
  assert.deepEqual(filterCourses(catalogue, { query: 'sql' }).map((c) => c.slug), ['sql'])
  assert.deepEqual(filterCourses(catalogue, { query: 'GRADES 6' }).map((c) => c.slug), ['py', 'web'])
  assert.deepEqual(filterCourses(catalogue, { query: 'page web' }).map((c) => c.slug), ['web']) // every word must match
  assert.deepEqual(filterCourses(catalogue, { category: 'Web', query: 'python' }), [])
  assert.equal(filterCourses(catalogue, { query: '  ' }).length, 4)
  assert.deepEqual(filterCourses(catalogue, { grade: 7 }).map((c) => c.slug), ['py', 'web'])
  assert.deepEqual(filterCourses(catalogue, { grade: 7, category: 'Web' }).map((c) => c.slug), ['web'])
})

// ---- formatting -------------------------------------------------------------------------------------------
test('server dates are read as local times', () => {
  const d = parseServerDate('2026-10-24 17:07:49.123456')
  assert.deepEqual([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()], [2026, 9, 24, 17, 7])
  assert.equal(parseServerDate(null), null)
  assert.equal(parseServerDate('nonsense'), null)
})

test('time ago', () => {
  const now = new Date(2026, 9, 24, 15, 0, 0)
  assert.equal(timeAgo('2026-10-24 14:59:40', now), 'just now')
  assert.equal(timeAgo('2026-10-24 14:55:00', now), '5 min ago')
  assert.equal(timeAgo('2026-10-24 12:00:00', now), '3 h ago')
  assert.equal(timeAgo('2026-10-23 23:00:00', now), 'yesterday')
  assert.equal(timeAgo('2026-10-21 09:00:00', now), '3 days ago')
  assert.equal(timeAgo('2026-09-12 09:00:00', now), '12 Sept')
  assert.equal(timeAgo(null, now), '')
})

test('durations, hours and names', () => {
  assert.equal(formatDuration(0), '0 s')
  assert.equal(formatDuration(45), '45 s')
  assert.equal(formatDuration(125), '2 min 5 s')
  assert.equal(formatDuration(600), '10 min')
  assert.equal(formatDuration(3900), '1 h 5 min')
  assert.equal(formatHours(0), '')
  assert.equal(formatHours(0.5), '30 min')
  assert.equal(formatHours(3), '3 h')
  assert.equal(formatHours(2.25), '2.3 h')
  assert.equal(firstName('Asha Verma'), 'Asha')
  assert.equal(firstName(''), 'there')
  assert.equal(initials('Asha Devi Verma'), 'AV')
  assert.equal(initials('asha'), 'A')
  assert.equal(initials(''), '?')
  assert.equal(weekdayShort('2026-10-24'), 'Sat')
})

// ---- API shape conversion -----------------------------------------------------------------------------------
test('API data is converted to the shapes the app uses', () => {
  const out = camelize({
    grade_band: 'Grades 6-8', next_lesson_id: null, status: 'In progress',
    lessons: [{ task_count: 2, status: 'Not started' }, { status: 'Completed' }],
    courses: { 'python-basics': { completed_tasks: 3, percent: 50 } },
  })
  assert.deepEqual(out, {
    gradeBand: 'Grades 6-8', nextLessonId: null, status: 'in_progress',
    lessons: [{ taskCount: 2, status: 'not_started' }, { status: 'completed' }],
    courses: { 'python-basics': { completedTasks: 3, percent: 50 } },
  })
})
