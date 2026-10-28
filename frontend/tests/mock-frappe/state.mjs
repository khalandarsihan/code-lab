// The data and rules behind the mock Frappe server: users, classes, lessons (with solutions kept server-side),
// attempts and progress. The rules follow codelab/api.py and codelab/stats.py.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkTask, publicSpec } from '../../src/tasks/checkers/index.js'
import { badgesEarned, levelFor, pointsFor, taskStars } from '../../src/rewards/rules.js'

const root = fileURLToPath(new URL('../../..', import.meta.url))
const DAY = 24 * 3600 * 1000

class HttpError extends Error {
  constructor(http, excType, message) {
    super(message)
    this.http = http
    this.excType = excType
  }
}
const notFound = (m) => new HttpError(404, 'DoesNotExistError', m)
const forbidden = (m) => new HttpError(403, 'PermissionError', m)
const invalid = (m) => new HttpError(400, 'InvalidAttempt', m)

const pad = (n, w = 2) => String(n).padStart(w, '0')
/** Python's str(datetime): local time, "YYYY-MM-DD HH:MM:SS.ffffff". */
const stamp = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}000`
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const percent = (done, total) => (total ? Math.min(100, Math.round((100 * done) / total)) : 0)
const isActivity = (t) => Boolean(t.type) && t.type !== 'code'
const trackSlug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

export function createState({ password, seed = process.env.MOCK_SEED !== '0' }) {
  const courseDefs = JSON.parse(readFileSync(join(root, 'codelab', 'data', 'courses.json'), 'utf8'))
  const lessonDir = join(root, 'frontend', 'src', 'lessons')
  const counters = {}
  const lessons = readdirSync(lessonDir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(lessonDir, f), 'utf8')))
    .map((l) => {
      const course = l.course ?? courseDefs.find((c) => c.tracks.includes(trackSlug(l.track)))?.slug
      counters[course] = (counters[course] ?? 0) + 1
      return { ...l, course, sequence_in_course: counters[course], published: true }
    })
  const lessonById = new Map(lessons.map((l) => [l.id, l]))

  // ---- people ---------------------------------------------------------------------------------
  const make = (email, fullName, role) => ({ email, fullName, role, roles: role ? [{ student: 'Code Lab Student', teacher: 'Code Lab Teacher', admin: 'System Manager' }[role]] : [] })
  const people = [
    make('student1@codelab.test', 'Demo Student 1', 'student'),
    make('student2@codelab.test', 'Asha Verma', 'student'),
    make('student3@codelab.test', 'Ravi Kumar', 'student'),
    make('student4@codelab.test', 'Meena Iyer', 'student'),
    make('student5@codelab.test', 'Kabir Shah', 'student'),
    make('teacher@codelab.test', 'Demo Teacher', 'teacher'),
    make('admin@codelab.test', 'Demo Admin', 'admin'),
    make('norole@codelab.test', 'No Role', null),
  ]
  // Institutes. The everyday users belong to the default institute only. "Dana Dual" is a teacher at School A and a student at School B:
  // her role, classes and tests follow the institute she has open, and switching is checked here the way the server checks it.
  const INSTITUTES = { DEFAULT: 'Default Institute', 'SCHOOL-A': 'School A', 'SCHOOL-B': 'School B' }
  const dual = { email: 'dual@codelab.test', fullName: 'Dana Dual', roles: [], activeInstitute: 'SCHOOL-A', memberships: [{ institute: 'SCHOOL-A', role: 'Teacher' }, { institute: 'SCHOOL-B', role: 'Student' }] }
  Object.defineProperty(dual, 'role', { get: () => (dual.memberships.find((m) => m.institute === dual.activeInstitute).role === 'Teacher' ? 'teacher' : 'student') })
  Object.defineProperty(dual, 'roles', { get: () => [dual.role === 'teacher' ? 'Code Lab Teacher' : 'Code Lab Student'] })
  people.push(dual)
  const instituteOf = (u) => (u.memberships ? u.activeInstitute : 'DEFAULT')
  const institutesFor = (u) => {
    if (!u.memberships) return [{ institute: 'DEFAULT', title: INSTITUTES.DEFAULT, roles: [{ student: 'Student', teacher: 'Teacher', admin: 'Institute Admin' }[u.role]], active: true }]
    const rows = new Map()
    for (const m of u.memberships) {
      const row = rows.get(m.institute) ?? { institute: m.institute, title: INSTITUTES[m.institute], roles: [], active: m.institute === u.activeInstitute }
      row.roles.push(m.role)
      rows.set(m.institute, row)
    }
    return [...rows.values()]
  }
  const disabled = new Set(['disabled@codelab.test'])
  const classes = [
    { name: 'CLASS-00001', rewards_enabled: true, sound_allowed: true, title: 'Demo Class 7A', grade: 7, academic_year: '2026-27', teacher: 'teacher@codelab.test', students: people.filter((p) => p.role === 'student').map((p) => p.email) },
    { name: 'CLASS-00002', rewards_enabled: true, sound_allowed: true, title: 'Other Teacher Class', grade: 8, academic_year: '2026-27', teacher: 'someone.else@codelab.test', students: [] },
    { name: 'CLASS-00003', institute: 'SCHOOL-A', rewards_enabled: true, sound_allowed: true, title: 'School A Class 6', grade: 6, academic_year: '2026-27', teacher: 'dual@codelab.test', students: ['student1@codelab.test'] },
  ]
  const userByEmail = new Map(people.map((p) => [p.email, p]))

  const attempts = []
  const progress = new Map()
  let attemptSeq = 0

  function authenticate(usr, pwd) {
    const key = String(usr ?? '').trim().toLowerCase()
    if (disabled.has(key)) return 'disabled'
    const found = people.find((p) => p.email === key || p.email.split('@')[0] === key)
    return found && pwd === password ? found : null
  }

  // ---- progress -------------------------------------------------------------------------------
  const lessonTasks = (id) => lessonById.get(id).tasks
  const row = (student, lesson, task) => progress.get(`${student}|${lesson}|${task}`)

  function record(student, lessonId, taskId, { code = "print('hello')", passed, total, hints = 0, seconds = 20, at = new Date() }) {
    const lesson = lessonById.get(lessonId)
    const key = `${student}|${lessonId}|${taskId}`
    const ok = total > 0 && passed === total
    const attempt = { id: `ATT-${++attemptSeq}`, n: attemptSeq, student, lesson: lessonId, task_id: taskId, code, tests_passed: passed, tests_total: total, passed: ok, hints_used: hints, time_spent_seconds: seconds, attempted_on: at }
    attempts.push(attempt)
    const p = progress.get(key) ?? { status: 'Not started', attempts: 0, best_tests_passed: 0, first_passed_on: null, hints_used: 0, solution_viewed: false, time_spent_seconds: 0, last_attempt_on: null }
    p.attempts += 1
    p.best_tests_passed = Math.max(p.best_tests_passed, passed)
    p.hints_used = Math.max(p.hints_used, hints)
    p.time_spent_seconds += seconds
    if (!p.last_attempt_on || at > p.last_attempt_on) p.last_attempt_on = at
    if (ok) {
      p.status = 'Completed'
      p.first_passed_on ??= at
      // stars for a task that is not a challenge (the same rule as codelab/rewards_rules.py)
      p.stars = Math.max(p.stars ?? 0, taskStars(p.attempts === 1, p.hints_used, p.solution_viewed))
    } else if (p.status !== 'Completed') p.status = 'In progress'
    progress.set(key, p)
    void lesson
    return attempt
  }

  const progressDict = (p) => ({
    status: p.status, attempts: p.attempts, best_tests_passed: p.best_tests_passed,
    first_passed_on: p.first_passed_on ? stamp(p.first_passed_on) : null, hints_used: p.hints_used,
    solution_viewed: p.solution_viewed, time_spent_seconds: p.time_spent_seconds,
    last_attempt_on: p.last_attempt_on ? stamp(p.last_attempt_on) : null, stars: p.stars ?? 0,
  })

  /** {lessonId: {completed, attempted, last}} for one student, counting only tasks that still exist. */
  function studentCounts(student) {
    const out = {}
    for (const l of lessons) {
      let completed = 0, attemptsCount = 0, last = null
      for (const t of l.tasks) {
        const p = row(student, l.id, t.id)
        if (!p) continue
        if (p.status === 'Completed') completed += 1
        attemptsCount += p.attempts
        if (p.last_attempt_on && (!last || p.last_attempt_on > last)) last = p.last_attempt_on
      }
      out[l.id] = { completed, attempted: attemptsCount > 0, last }
    }
    return out
  }

  const statusOf = (total, done, attempted) => (total && done >= total ? 'Completed' : done > 0 || attempted ? 'In progress' : 'Not started')

  function courseRows(student) {
    const counts = studentCounts(student)
    return courseDefs
      .map((c) => {
        const rows = lessons
          .filter((l) => l.course === c.slug && l.published)
          .sort((a, b) => a.sequence_in_course - b.sequence_in_course)
          .map((l) => {
            const total = l.tasks.length
            const done = Math.min(counts[l.id].completed, total)
            return { id: l.id, title: l.title, grade: l.grade, runtime: l.runtime, sequence: l.sequence_in_course, task_count: total, completed_tasks: done, percent: percent(done, total), status: statusOf(total, done, counts[l.id].attempted), last_attempt_on: counts[l.id].last ? stamp(counts[l.id].last) : null, teacher_review_recommended: l.teacher_review_recommended === true, learning_objectives: l.learning_objectives ?? [], curriculum_tags: l.curriculum_tags ?? [], _last: counts[l.id].last }
          })
        const tasks = rows.reduce((n, r) => n + r.task_count, 0)
        const done = rows.reduce((n, r) => n + r.completed_tasks, 0)
        const finished = rows.filter((r) => r.status === 'Completed').length
        const totals = {
          lesson_count: rows.length, completed_lessons: finished, task_count: tasks, completed_tasks: done, percent: percent(done, tasks),
          status: rows.length && finished === rows.length ? 'Completed' : rows.some((r) => r.status !== 'Not started') ? 'In progress' : 'Not started',
        }
        return { course: c, rows, totals }
      })
  }
  const courseInfo = (c) => ({ slug: c.slug, title: c.title, description: c.description, grade_band: c.grade_band, category: c.category, icon: c.icon, accent_color: c.accent_color, estimated_hours: c.estimated_hours, sequence: c.sequence, curriculum_tags: c.curriculum_tags ?? [], learning_objectives: c.learning_objectives ?? [], path: c.path ?? null, level: c.level ?? null, recommended_prerequisite: c.recommended_prerequisite ?? null })
  const LEVELS = ['beginner', 'intermediate', 'advanced']
  const pathLevels = (course) => (course.path ? courseRows('nobody').filter((c) => c.course.path === course.path && c.rows.length).map((c) => ({ slug: c.course.slug, title: c.course.title, grade_band: c.course.grade_band, level: c.course.level })).sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level)) : [])
  const publicRows = (rows) => rows.map(({ _last, ...r }) => r)
  const nextLesson = (rows) => {
    const open = rows.filter((r) => r.status !== 'Completed')
    const touched = open.filter((r) => r._last)
    if (touched.length) return touched.reduce((a, b) => (b._last > a._last ? b : a)).id
    return open[0]?.id ?? null
  }

  // ---- demo data (the teacher table and the screenshots need something to show) ------------------
  if (seed) {
    const plan = {
      'student2@codelab.test': { lessons: ['py-print-strings', 'py-variables-input', 'web-my-school'], partial: { 'py-loops': 2, 'sql-select-columns': 1 }, days: [0, 1, 2, 3, 5] },
      'student3@codelab.test': { lessons: ['py-print-strings'], partial: { 'web-my-school': 2 }, days: [1, 2] },
      'student4@codelab.test': { lessons: [], partial: { 'py-print-strings': 1 }, days: [4] },
      'student5@codelab.test': { lessons: ['py-print-strings', 'py-variables-input', 'py-loops', 'web-my-school', 'web-colours-fonts'], partial: { 'sql-select-columns': 3 }, days: [0, 1, 2, 3, 4, 5, 6] },
    }
    for (const [student, p] of Object.entries(plan)) {
      let n = 0
      const when = () => new Date(Date.now() - p.days[n++ % p.days.length] * DAY - n * 60_000)
      for (const id of p.lessons) for (const t of lessonTasks(id)) record(student, id, t.id, { passed: t.tests.length, total: t.tests.length, at: when() })
      for (const [id, count] of Object.entries(p.partial)) {
        lessonTasks(id).slice(0, count).forEach((t, i) => record(student, id, t.id, { passed: i < count - 1 ? t.tests.length : Math.max(0, t.tests.length - 1), total: t.tests.length, at: when(), code: `# attempt ${i + 1}\nprint('hello')` }))
      }
    }
  }

  // ---- the API ------------------------------------------------------------------------------------
  const requireTeacher = (u) => {
    if (u.role !== 'teacher' && u.role !== 'admin') throw forbidden('Only teachers can see classes.')
  }
  const ownClass = (u, name) => {
    const cls = classes.find((c) => c.name === name)
    if (!cls || (cls.institute ?? 'DEFAULT') !== instituteOf(u) || (u.role !== 'admin' && cls.teacher !== u.email)) throw notFound(`Class ${name} was not found.`)
    return cls
  }
  const teaching = () => courseRows('nobody').filter((c) => c.totals.task_count > 0)
  const completedFor = (student, courseSlug) => courseRows(student).find((c) => c.course.slug === courseSlug).totals.completed_tasks

  const api = {
    get_session: (u) => {
      const here = instituteOf(u)
      return { user: u.email, full_name: u.fullName, roles: u.roles, role: u.role, image: null, platform_admin: u.role === 'admin', institute: { name: here, title: INSTITUTES[here] }, institutes: institutesFor(u) }
    },
    // The server checks the membership: an institute the person is not in is a 404, exactly like one that does not exist.
    switch_institute: (u, a) => {
      const allowed = (u.memberships ?? [{ institute: 'DEFAULT' }]).some((m) => m.institute === a.institute)
      if (!allowed) throw notFound('That institute was not found.')
      if (u.memberships) u.activeInstitute = a.institute
      return api.get_session(u)
    },

    // Certificates are covered by the component tests and the real-site browser test; here nobody has one yet (the home card shows its empty state).
    get_my_certificates: () => [],

    list_lessons: () => lessons.filter((l) => l.published).map((l) => ({ id: l.id, track: l.track, track_slug: trackSlug(l.track), course: l.course, title: l.title, grade: l.grade, runtime: l.runtime, taskCount: l.tasks.length, skills: [] })),

    get_lesson: (u, { lesson_id }) => {
      const l = lessonById.get(lesson_id)
      if (!l || !l.published) throw notFound(`Lesson ${lesson_id} was not found.`)
      const done = new Set(l.tasks.filter((t) => row(u.email, l.id, t.id)?.status === 'Completed').map((t) => t.id))
      const tasks = l.tasks.map(({ solution, ...t }) => {
        // An activity goes out as its type and PUBLIC spec (like codelab.api.get_lesson); answers are checked by check_task.
        if (isActivity(t)) return { id: t.id, instruction: t.instruction, hints: t.hints, tests: [], type: t.type, spec: publicSpec(t.type, t.spec), ...(t.ar ? { ar: t.ar } : {}) }
        const task = { ...t }
        if (l.runtime === 'sql' && done.has(t.id) && /\b(insert|update|delete|create|drop|alter|replace)\b/i.test(solution)) task.replay = solution
        return task
      })
      const { tasks: _t, published: _p, sequence_in_course: _s, ...rest } = l
      return { ...rest, tasks }
    },

    get_rewards: (u) => {
      const mine = classes.filter((c) => c.students.includes(u.email))
      const sound = mine.every((c) => c.sound_allowed)
      if (!mine.every((c) => c.rewards_enabled)) return { enabled: false, sound_allowed: sound }
      let tasks = 0, stars = 0, three = 0, twoPlus = 0, robot = false, sumo = false, circuit = false
      const doneLessons = []
      for (const l of lessons.filter((x) => x.published)) {
        let done = 0
        for (const task of l.tasks) {
          const p = row(u.email, l.id, task.id)
          if (p?.status !== 'Completed') continue
          done += 1
          tasks += 1
          stars += p.stars ?? 0
          if ((p.stars ?? 0) >= 3) three += 1
          if ((p.stars ?? 0) >= 2) twoPlus += 1
          if (task.type === 'robot_grid' || task.type === 'robot_nav') robot = true
          if (task.type === 'robot_sumo') sumo = true
          if (task.type === 'circuit') circuit = true
        }
        if (done && done >= l.tasks.length) doneLessons.push(l)
      }
      const courses = courseDefs.map((c) => c.slug).filter((slug) => {
        const own = lessons.filter((l) => l.published && l.course === slug)
        return own.length > 0 && own.every((l) => doneLessons.includes(l))
      })
      const days = new Set(attempts.filter((a) => a.student === u.email).map((a) => dayKey(a.attempted_on)))
      let streak = 0
      const day = new Date()
      if (!days.has(dayKey(day))) day.setDate(day.getDate() - 1)
      while (days.has(dayKey(day))) { streak += 1; day.setDate(day.getDate() - 1) }
      const facts = { completed_tasks: tasks, completed_lessons: doneLessons.length, completed_courses: courses, total_stars: stars, three_star_tasks: three, two_plus_star_tasks: twoPlus, robot_passed: robot, challenge_gold: false, sumo_passed: sumo, circuit_passed: circuit, streak_days: streak }
      const points = pointsFor(tasks, stars)
      return { enabled: true, sound_allowed: sound, tasks, stars, points, level: levelFor(points), badges: badgesEarned(facts).map(([badge, ref]) => ({ badge, ref, awarded_on: null })) }
    },

    set_class_options: (u, { class_name, rewards_enabled, sound_allowed }) => {
      requireTeacher(u)
      const cls = ownClass(u, class_name)
      if (rewards_enabled !== undefined) cls.rewards_enabled = ['1', 1, true, 'true'].includes(rewards_enabled)
      if (sound_allowed !== undefined) cls.sound_allowed = ['1', 1, true, 'true'].includes(sound_allowed)
      return { rewards_enabled: cls.rewards_enabled, sound_allowed: cls.sound_allowed }
    },

    get_my_progress: (u) => {
      const out = {}
      for (const l of lessons) {
        const tasks = {}
        let completed = 0
        for (const t of l.tasks) {
          const p = row(u.email, l.id, t.id)
          if (!p) continue
          tasks[t.id] = progressDict(p)
          if (p.status === 'Completed') completed += 1
        }
        if (!Object.keys(tasks).length) continue
        out[l.id] = { tasks, total_tasks: l.tasks.length, completed_tasks: completed, status: completed >= l.tasks.length ? 'Completed' : 'In progress' }
      }
      return out
    },

    save_attempt: (u, a) => {
      const l = lessonById.get(a.lesson_id)
      const t = l?.published && l.tasks.find((x) => x.id === a.task_id)
      if (!t) throw notFound(`Task ${a.task_id} was not found in lesson ${a.lesson_id}.`)
      const passed = Number(a.tests_passed), total = Number(a.tests_total)
      if (total !== (isActivity(t) ? 1 : t.tests.length)) throw invalid('tests_total does not match this task.')
      if (!(passed >= 0 && passed <= total)) throw invalid('tests_passed must be between 0 and tests_total.')
      if (a.client_id) {
        const seen = attempts.find((x) => x.student === u.email && x.client_id === a.client_id)
        if (seen) return attemptResult(seen)
      }
      const attempt = record(u.email, l.id, t.id, { code: String(a.code), passed, total, hints: Number(a.hints_used ?? 0), seconds: Number(a.time_spent_seconds ?? 0) })
      attempt.client_id = a.client_id
      return attemptResult(attempt)
    },

    check_task: (u, { lesson_id, task_id, answer }) => {
      const l = lessonById.get(lesson_id)
      const t = l?.published && l.tasks.find((x) => x.id === task_id)
      if (!t) throw notFound(`Task ${task_id} was not found in lesson ${lesson_id}.`)
      if (!isActivity(t)) throw invalid('This task is checked in your browser.')
      let value
      try { value = JSON.parse(answer) } catch { throw invalid('The answer is not in the expected format.') }
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid('The answer is not in the expected format.')
      return checkTask(t.type, t.spec, value)
    },

    reveal_solution: (u, { lesson_id, task_id }) => {
      const l = lessonById.get(lesson_id)
      const t = l?.tasks.find((x) => x.id === task_id)
      if (!t) throw notFound(`Task ${task_id} was not found in lesson ${lesson_id}.`)
      if (!attempts.some((x) => x.student === u.email && x.lesson === lesson_id && x.task_id === task_id)) {
        throw forbidden('Try the task and press Check at least once before looking at the solution.')
      }
      row(u.email, lesson_id, task_id).solution_viewed = true
      return { solution: t.solution, solution_viewed: true }
    },

    get_courses: (u) => courseRows(u.email).filter((c) => c.rows.length).map(({ course, rows, totals }) => ({ ...courseInfo(course), ...totals, next_lesson_id: nextLesson(rows) })),

    get_course: (u, { slug }) => {
      const found = courseRows(u.email).find((c) => c.course.slug === slug)
      if (!found) throw notFound(`Course ${slug} was not found.`)
      return { ...courseInfo(found.course), ...found.totals, lessons: publicRows(found.rows), next_lesson_id: nextLesson(found.rows), started: found.totals.status !== 'Not started', path_levels: pathLevels(found.course) }
    },

    get_home: (u) => {
      const rowsByCourse = courseRows(u.email)
      const index = new Map(rowsByCourse.flatMap(({ course, rows }) => rows.map((r) => [r.id, { course, rows, r }])))
      const mine = attempts.filter((a) => a.student === u.email && index.has(a.lesson)).sort((a, b) => b.attempted_on - a.attempted_on || b.n - a.n)
      const number = (a) => lessonById.get(a.lesson).tasks.findIndex((t) => t.id === a.task_id) + 1
      const recent = mine.slice(0, 10).map((a) => {
        const { course, r } = index.get(a.lesson)
        return { lesson_id: a.lesson, lesson_title: r.title, course_slug: course.slug, course_title: course.title, task_id: a.task_id, task_number: number(a), passed: a.passed, score: percent(a.tests_passed, a.tests_total), time_spent_seconds: a.time_spent_seconds, attempted_on: stamp(a.attempted_on) }
      })
      let cont = null
      if (mine[0]) {
        const last = mine[0]
        const { course, rows, r } = index.get(last.lesson)
        const base = { course_slug: course.slug, course_title: course.title, accent_color: course.accent_color, icon: course.icon }
        if (r.status !== 'Completed') cont = { reason: 'continue', ...base, lesson_id: r.id, lesson_title: r.title, task_id: last.task_id, task_number: number(last), task_count: r.task_count, completed_tasks: r.completed_tasks }
        else {
          const nid = nextLesson(rows)
          const n = rows.find((x) => x.id === nid)
          if (n) cont = { reason: 'next_lesson', ...base, lesson_id: n.id, lesson_title: n.title, task_id: null, task_number: null, task_count: n.task_count, completed_tasks: n.completed_tasks }
        }
      }
      const perDay = new Map()
      for (const a of attempts.filter((x) => x.student === u.email)) perDay.set(dayKey(a.attempted_on), (perDay.get(dayKey(a.attempted_on)) ?? 0) + 1)
      const today = new Date()
      const week = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (6 - i))
        return { date: dayKey(d), attempts: perDay.get(dayKey(d)) ?? 0 }
      })
      let streak = 0
      let d = new Date(today.getFullYear(), today.getMonth(), today.getDate())
      if (!perDay.has(dayKey(d))) d = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1)
      while (perDay.has(dayKey(d))) {
        streak += 1
        d = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1)
      }
      const started = rowsByCourse
        .filter((c) => c.totals.status !== 'Not started')
        .map(({ course, rows, totals }) => ({ ...courseInfo(course), ...totals, next_lesson_id: nextLesson(rows), last_activity: stamp(rows.map((r) => r._last).filter(Boolean).sort((a, b) => b - a)[0] ?? new Date(0)) }))
        .sort((a, b) => (a.last_activity < b.last_activity ? 1 : -1))
      return { continue_learning: cont, course_progress: started, recent_results: recent, weekly_activity: week, total_completed_tasks: rowsByCourse.reduce((n, c) => n + c.totals.completed_tasks, 0), streak_days: streak, upcoming_tests: [] }
    },

    get_my_classes: (u) => {
      requireTeacher(u)
      const t = teaching()
      return classes.filter((c) => (c.institute ?? 'DEFAULT') === instituteOf(u) && (u.role === 'admin' || c.teacher === u.email)).map((c) => {
        const courses = t.map(({ course, totals }) => {
          const done = c.students.reduce((n, s) => n + completedFor(s, course.slug), 0)
          return { slug: course.slug, title: course.title, icon: course.icon, accent_color: course.accent_color, task_count: totals.task_count, completed_tasks: done, completion_percent: percent(done, c.students.length * totals.task_count) }
        })
        return { name: c.name, title: c.title, grade: c.grade, academic_year: c.academic_year, teacher: c.teacher, rewards_enabled: c.rewards_enabled, sound_allowed: c.sound_allowed, student_count: c.students.length, completion_percent: percent(courses.reduce((n, x) => n + x.completed_tasks, 0), c.students.length * courses.reduce((n, x) => n + x.task_count, 0)), courses }
      })
    },

    get_class_overview: (u, { class_name }) => {
      requireTeacher(u)
      const cls = ownClass(u, class_name)
      const t = teaching()
      const total = t.reduce((n, c) => n + c.totals.task_count, 0)
      const students = cls.students.map((s) => {
        const person = userByEmail.get(s)
        const per = Object.fromEntries(t.map(({ course, totals }) => { const done = completedFor(s, course.slug); return [course.slug, { completed_tasks: done, percent: percent(done, totals.task_count) }] }))
        const done = Object.values(per).reduce((n, x) => n + x.completed_tasks, 0)
        const last = attempts.filter((a) => a.student === s).reduce((m, a) => (!m || a.attempted_on > m ? a.attempted_on : m), null)
        return { user: s, full_name: person?.fullName ?? s, image: null, completed_tasks: done, task_count: total, completion_percent: percent(done, total), courses: per, last_active: last ? stamp(last) : null }
      }).sort((a, b) => a.full_name.toLowerCase().localeCompare(b.full_name.toLowerCase()))
      return { class: { name: cls.name, title: cls.title, grade: cls.grade, academic_year: cls.academic_year, student_count: cls.students.length }, courses: t.map(({ course, totals }) => ({ slug: course.slug, title: course.title, icon: course.icon, accent_color: course.accent_color, task_count: totals.task_count })), students }
    },

    get_student_attempts: (u, { class_name, student }) => {
      requireTeacher(u)
      const cls = ownClass(u, class_name)
      if (!cls.students.includes(student)) throw notFound(`${student} is not in this class.`)
      return attempts.filter((a) => a.student === student && lessonById.get(a.lesson)).sort((a, b) => b.attempted_on - a.attempted_on).slice(0, 20).map((a) => ({
        attempt: a.id, lesson_id: a.lesson, lesson_title: lessonById.get(a.lesson).title, task_id: a.task_id, task_number: lessonById.get(a.lesson).tasks.findIndex((t) => t.id === a.task_id) + 1,
        passed: a.passed, tests_passed: a.tests_passed, tests_total: a.tests_total, time_spent_seconds: a.time_spent_seconds, attempted_on: stamp(a.attempted_on),
      }))
    },

    get_attempt_code: (u, { attempt }) => {
      requireTeacher(u)
      const a = attempts.find((x) => x.id === attempt)
      const ok = a && classes.some((c) => (u.role === 'admin' || c.teacher === u.email) && c.students.includes(a.student))
      if (!ok) throw notFound('Attempt not found.')
      return { attempt: a.id, runtime: lessonById.get(a.lesson).runtime, code: a.code, passed: a.passed, attempted_on: stamp(a.attempted_on) }
    },
  }

  function attemptResult(a) {
    const p = row(a.student, a.lesson, a.task_id)
    const out = { attempt: a.id, passed: a.passed, tests_passed: a.tests_passed, tests_total: a.tests_total, progress: progressDict(p) }
    const lesson = lessonById.get(a.lesson)
    const sol = lesson.tasks.find((t) => t.id === a.task_id).solution
    if (a.passed && lesson.runtime === 'sql' && /\b(insert|update|delete|create|drop|alter|replace)\b/i.test(sol)) out.replay = sol
    return out
  }

  return {
    api,
    authenticate,
    user: (email) => userByEmail.get(email),
    sessionInfo: (u) => ({ user: u.email, full_name: u.fullName, roles: u.roles }),
    people, classes, attempts, lessons, record,
  }
}
