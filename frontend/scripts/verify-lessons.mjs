// Verifies every lesson with the REAL checkers:
//  - Python: Pyodide in Node, using the same engine the browser worker uses
//  - HTML/CSS: jsdom, using the same check code the preview iframe runs
//  - SQL: sql.js in Node, using the same engine the browser worker uses; each task's
//    solution runs after the earlier solutions, exactly as Check replays them
// Checks that each task's solution passes that task's tests, that the starter
// code fails at least one test of the first task, and that the JSON is well formed.
// Exits non-zero on any problem.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { JSDOM } from 'jsdom'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const lessonDir = join(root, 'src', 'lessons')
const problems = []
const problem = (lesson, msg) => problems.push(`${lesson}: ${msg}`)

const PY_KEYS = ['label', 'hint', 'stdin', 'stdoutEquals', 'stdoutIncludes', 'stdoutMatches', 'minLines', 'assert', 'sourceIncludes']
const PY_CONDITIONS = PY_KEYS.filter((k) => !['label', 'hint', 'stdin'].includes(k))
const SQL_KEYS = ['label', 'hint', 'resultEquals', 'columnsEqual', 'rowCount', 'sourceIncludes', 'sourceExcludes', 'afterQuery']
const SQL_CONDITIONS = SQL_KEYS.filter((k) => !['label', 'hint'].includes(k))
const RUNTIMES = ['python', 'web', 'sql']
const WEB_KEYS = ['label', 'hint', 'selector', 'exists', 'minCount', 'maxCount', 'textIncludes', 'textMinLength', 'attribute', 'style']

// The built-in courses (shared with the Frappe app and the local demo mode).
const courses = JSON.parse(readFileSync(join(root, '..', 'codelab', 'data', 'courses.json'), 'utf8'))
const courseSlugs = new Set(courses.map((c) => c.slug))
const trackSlug = (title) => title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
const SLUG = /^[a-z0-9][a-z0-9-]{0,99}$/

const lessons = readdirSync(lessonDir)
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((f) => ({ file: f, data: JSON.parse(readFileSync(join(lessonDir, f), 'utf8')) }))

// Optional translations: an "ar" object on a lesson (title, story), a task (instruction, hints) or a course (title, description).
function checkTranslation(where, node, allowed) {
  if (node.ar === undefined) return
  if (!node.ar || typeof node.ar !== 'object' || Array.isArray(node.ar)) return problem(where, '"ar" must be an object')
  for (const [k, v] of Object.entries(node.ar)) {
    if (!allowed.includes(k)) problem(where, `"ar" has an unknown key "${k}" (allowed: ${allowed.join(', ')})`)
    else if (k === 'hints' ? !(Array.isArray(v) && v.every((h) => typeof h === 'string')) : typeof v !== 'string') problem(where, `"ar.${k}" has the wrong type`)
  }
}

// ---- structure -------------------------------------------------------------
const ids = new Set()
for (const { file, data: l } of lessons) {
  const name = l.id ?? file
  for (const k of ['id', 'track', 'runtime', 'title', 'grade', 'story', 'starter', 'tasks']) {
    if (l[k] === undefined) problem(name, `missing "${k}"`)
  }
  if (ids.has(l.id)) problem(name, 'duplicate lesson id')
  ids.add(l.id)
  // "course" is optional: without it the track decides (Python -> python-basics, ...), as in the importer.
  if (l.course !== undefined && !(typeof l.course === 'string' && SLUG.test(l.course))) problem(name, `"course" must be a course slug, got ${JSON.stringify(l.course)}`)
  const course = l.course ?? courses.find((c) => c.tracks?.includes(trackSlug(l.track ?? '')))?.slug
  if (!course) problem(name, `no course: add "course" or use a track that maps to one (${courses.flatMap((c) => c.tracks ?? []).join(', ')})`)
  else if (!courseSlugs.has(course)) problem(name, `course "${course}" is not in codelab/data/courses.json`)
  if (!RUNTIMES.includes(l.runtime)) problem(name, `unknown runtime "${l.runtime}"`)
  if (l.runtime === 'sql' && !existsSync(join(root, 'src', 'databases', `${l.database}.sql`))) problem(name, `database "${l.database}" has no file in src/databases`)
  if (!Array.isArray(l.tasks) || l.tasks.length === 0) {
    problem(name, 'has no tasks')
    continue
  }
  checkTranslation(name, l, ['title', 'story'])
  const taskIds = new Set()
  for (const t of l.tasks) {
    checkTranslation(`${name}/${t.id ?? '?'}`, t, ['instruction', 'hints'])
    for (const k of ['id', 'instruction', 'hints', 'solution', 'tests']) {
      if (t[k] === undefined) problem(`${name}/${t.id ?? '?'}`, `missing "${k}"`)
    }
    if (taskIds.has(t.id)) problem(name, `duplicate task id "${t.id}"`)
    taskIds.add(t.id)
    if (!t.tests?.length) problem(`${name}/${t.id}`, 'has no tests')
    for (const test of t.tests ?? []) {
      const where = `${name}/${t.id} test "${test.label}"`
      if (!test.label) problem(where, 'test has no label')
      const allowed = l.runtime === 'python' ? PY_KEYS : l.runtime === 'sql' ? SQL_KEYS : WEB_KEYS
      for (const k of Object.keys(test)) if (!allowed.includes(k)) problem(where, `unknown test key "${k}"`)
      if (l.runtime === 'python' && !PY_CONDITIONS.some((k) => test[k] !== undefined)) problem(where, 'has no condition')
      if (l.runtime === 'web' && !test.selector) problem(where, 'needs a selector')
      if (l.runtime === 'sql') {
        if (!SQL_CONDITIONS.some((k) => test[k] !== undefined)) problem(where, 'has no condition')
        if (test.resultEquals && typeof test.resultEquals.solutionQuery !== 'string') problem(where, 'resultEquals needs a solutionQuery')
        const a = test.afterQuery
        if (a && (typeof a.query !== 'string' || !/^\s*(SELECT|WITH|PRAGMA)\b/i.test(a.query))) problem(where, 'afterQuery.query must be a read-only SELECT')
        if (a && !Array.isArray(a.expected)) problem(where, 'afterQuery.expected must be a list of rows')
      }
    }
  }
}

// ---- courses ---------------------------------------------------------------
const ICONS = ['code', 'terminal', 'globe', 'database', 'git-branch', 'server', 'box', 'cpu', 'book-open', 'rocket', 'puzzle', 'layout', 'palette', 'braces']
const COLORS = ['blue', 'indigo', 'purple', 'pink', 'orange', 'amber', 'green', 'teal']
const CATEGORIES = ['Python', 'Web', 'Databases', 'Linux', 'Git', 'Docker', 'Other']
const usedCourses = new Set(lessons.map(({ data: l }) => l.course ?? courses.find((c) => c.tracks?.includes(trackSlug(l.track ?? '')))?.slug))
for (const c of courses) {
  checkTranslation(`course ${c.slug}`, c, ['title', 'description'])
  if (!SLUG.test(c.slug ?? '')) problem(`course ${c.slug}`, 'bad slug')
  if (!c.title) problem(`course ${c.slug}`, 'missing title')
  if (!ICONS.includes(c.icon)) problem(`course ${c.slug}`, `icon "${c.icon}" is not in the fixed set`)
  if (!COLORS.includes(c.accent_color)) problem(`course ${c.slug}`, `accent_color "${c.accent_color}" is not in the palette`)
  if (!CATEGORIES.includes(c.category)) problem(`course ${c.slug}`, `category "${c.category}" is not allowed`)
  if (!usedCourses.has(c.slug)) problem(`course ${c.slug}`, 'has no lessons')
}
if (new Set(courses.map((c) => c.slug)).size !== courses.length) problem('courses.json', 'duplicate course slug')

// ---- checkers --------------------------------------------------------------
let pyodide = null
let engine = null
async function pythonCheck(code, tests) {
  if (!pyodide) {
    const { loadPyodide } = await import(pathToFileURL(join(root, 'node_modules/pyodide/pyodide.mjs')).href)
    engine = await import(pathToFileURL(join(root, 'src/runners/pythonEngine.js')).href)
    pyodide = await loadPyodide({ indexURL: join(root, 'node_modules/pyodide') + '/' })
    engine.setupEngine(pyodide)
  }
  return engine.checkProgram(pyodide, code, tests)
}

let SQL = null
let sqlEngine = null
async function sqlCheck(lesson, taskIndex, code, tests) {
  if (!SQL) {
    const initSqlJs = createRequire(import.meta.url)('sql.js/dist/sql-wasm.js')
    SQL = await initSqlJs()
    sqlEngine = await import(pathToFileURL(join(root, 'src/runners/sqlEngine.js')).href)
  }
  const dbSql = readFileSync(join(root, 'src', 'databases', `${lesson.database}.sql`), 'utf8')
  const prior = lesson.tasks.slice(0, taskIndex).map((t) => t.solution)
  return sqlEngine.checkSql(SQL, { dbSql, prior, code, tests })
}

const { buildDocument } = await import(pathToFileURL(join(root, 'src/runners/webDocument.js')).href)
const runWebTests = new Function(`${readFileSync(join(root, 'src/runners/webChecksCore.js'), 'utf8')}\nreturn runWebTests`)()
async function webCheck(code, tests) {
  const dom = new JSDOM(buildDocument(code))
  const results = runWebTests(dom.window.document, tests)
  dom.window.close()
  return { results, runError: null }
}

const asCode = (l, v) => (typeof v === 'string' ? v : { html: '', css: '', js: '', ...v })

let taskCount = 0
for (const { data: l } of lessons) {
  if (!RUNTIMES.includes(l.runtime) || !Array.isArray(l.tasks)) continue
  const check =
    l.runtime === 'python' ? pythonCheck : l.runtime === 'sql' ? (code, tests, i) => sqlCheck(l, i, code, tests) : webCheck
  if (l.runtime === 'python' && typeof l.starter !== 'string') problem(l.id, 'python starter must be a string')
  if (l.runtime === 'sql' && typeof l.starter !== 'string') problem(l.id, 'sql starter must be a string')
  if (l.runtime === 'web' && typeof l.starter !== 'object') problem(l.id, 'web starter must be {html, css, js}')

  // Each task's solution is the whole program at that point; check it against that task's tests.
  for (const [taskIndex, t] of l.tasks.entries()) {
    taskCount++
    if (l.runtime !== 'web' && typeof t.solution !== 'string') {
      problem(`${l.id}/${t.id}`, `${l.runtime} solution must be a string`)
      continue
    }
    try {
      const { results, runError } = await check(asCode(l, t.solution), t.tests, taskIndex)
      const failed = results.filter((r) => !r.pass)
      for (const r of failed) problem(`${l.id}/${t.id}`, `solution fails test "${r.label}"${runError ? ` (${runError})` : ''}`)
    } catch (e) {
      problem(`${l.id}/${t.id}`, `checker crashed: ${e.message}`)
    }
  }

  // The starter must not already pass the first task.
  try {
    const { results } = await check(asCode(l, l.starter), l.tasks[0].tests, 0)
    if (results.every((r) => r.pass)) problem(l.id, 'starter code already passes every test of the first task')
  } catch (e) {
    problem(l.id, `checker crashed on starter: ${e.message}`)
  }
  console.log(`checked ${l.id} (${l.tasks.length} tasks)`)
}

if (problems.length) {
  console.error(`\n${problems.length} problem(s):`)
  for (const p of problems) console.error(`  ✗ ${p}`)
  process.exit(1)
}
console.log(`\nAll good: ${lessons.length} lessons, ${taskCount} tasks verified.`)
