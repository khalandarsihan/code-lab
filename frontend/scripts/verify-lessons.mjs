// Verifies every lesson with the REAL checkers:
//  - Python: Pyodide in Node, using the same engine the browser worker uses
//  - HTML/CSS: jsdom, using the same check code the preview iframe runs
// Checks that each task's solution passes that task's tests, that the starter
// code fails at least one test of the first task, and that the JSON is well formed.
// Exits non-zero on any problem.
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { JSDOM } from 'jsdom'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const lessonDir = join(root, 'src', 'lessons')
const problems = []
const problem = (lesson, msg) => problems.push(`${lesson}: ${msg}`)

const PY_KEYS = ['label', 'hint', 'stdin', 'stdoutEquals', 'stdoutIncludes', 'stdoutMatches', 'minLines', 'assert', 'sourceIncludes']
const PY_CONDITIONS = PY_KEYS.filter((k) => !['label', 'hint', 'stdin'].includes(k))
const WEB_KEYS = ['label', 'hint', 'selector', 'exists', 'minCount', 'maxCount', 'textIncludes', 'textMinLength', 'attribute', 'style']

const lessons = readdirSync(lessonDir)
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((f) => ({ file: f, data: JSON.parse(readFileSync(join(lessonDir, f), 'utf8')) }))

// ---- structure -------------------------------------------------------------
const ids = new Set()
for (const { file, data: l } of lessons) {
  const name = l.id ?? file
  for (const k of ['id', 'track', 'runtime', 'title', 'grade', 'story', 'starter', 'tasks']) {
    if (l[k] === undefined) problem(name, `missing "${k}"`)
  }
  if (ids.has(l.id)) problem(name, 'duplicate lesson id')
  ids.add(l.id)
  if (!['python', 'web'].includes(l.runtime)) problem(name, `unknown runtime "${l.runtime}"`)
  if (!Array.isArray(l.tasks) || l.tasks.length === 0) {
    problem(name, 'has no tasks')
    continue
  }
  const taskIds = new Set()
  for (const t of l.tasks) {
    for (const k of ['id', 'instruction', 'hints', 'solution', 'tests']) {
      if (t[k] === undefined) problem(`${name}/${t.id ?? '?'}`, `missing "${k}"`)
    }
    if (taskIds.has(t.id)) problem(name, `duplicate task id "${t.id}"`)
    taskIds.add(t.id)
    if (!t.tests?.length) problem(`${name}/${t.id}`, 'has no tests')
    for (const test of t.tests ?? []) {
      const where = `${name}/${t.id} test "${test.label}"`
      if (!test.label) problem(where, 'test has no label')
      const allowed = l.runtime === 'python' ? PY_KEYS : WEB_KEYS
      for (const k of Object.keys(test)) if (!allowed.includes(k)) problem(where, `unknown test key "${k}"`)
      if (l.runtime === 'python' && !PY_CONDITIONS.some((k) => test[k] !== undefined)) problem(where, 'has no condition')
      if (l.runtime === 'web' && !test.selector) problem(where, 'needs a selector')
    }
  }
}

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
  if (!['python', 'web'].includes(l.runtime) || !Array.isArray(l.tasks)) continue
  const check = l.runtime === 'python' ? pythonCheck : webCheck
  if (l.runtime === 'python' && typeof l.starter !== 'string') problem(l.id, 'python starter must be a string')
  if (l.runtime === 'web' && typeof l.starter !== 'object') problem(l.id, 'web starter must be {html, css, js}')

  // Each task's solution is the whole program at that point; check it against that task's tests.
  for (const t of l.tasks) {
    taskCount++
    if (l.runtime === 'python' && typeof t.solution !== 'string') {
      problem(`${l.id}/${t.id}`, 'python solution must be a string')
      continue
    }
    try {
      const { results, runError } = await check(asCode(l, t.solution), t.tests)
      const failed = results.filter((r) => !r.pass)
      for (const r of failed) problem(`${l.id}/${t.id}`, `solution fails test "${r.label}"${runError ? ` (${runError})` : ''}`)
    } catch (e) {
      problem(`${l.id}/${t.id}`, `checker crashed: ${e.message}`)
    }
  }

  // The starter must not already pass the first task.
  try {
    const { results } = await check(asCode(l, l.starter), l.tasks[0].tests)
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
