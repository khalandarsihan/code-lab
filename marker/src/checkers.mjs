// Runs one job with the SAME checker code the browser uses (frontend/src/runners/*).
// This file runs inside the sandboxed child process only.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { runInThisContext } from 'node:vm'
import { JSDOM } from 'jsdom'
import { HARDEN_PYTHON } from './harden.mjs'

const require = createRequire(import.meta.url)
const load = (dir, file) => import(pathToFileURL(join(dir, file)).href)

/** {label, pass} only. The hint and any detail text can carry teacher-written or expected data. */
const plain = (results) => results.map((r) => ({ label: String(r.label ?? ''), pass: r.pass === true }))

export async function runPython(job, cfg, options = {}, running = () => {}) {
  const { loadPyodide } = await import('pyodide')
  const engine = await load(cfg.checkersDir, 'pythonEngine.js')
  const indexURL = dirname(require.resolve('pyodide/package.json')) + '/'
  const pyodide = await loadPyodide({ indexURL })
  engine.setupEngine(pyodide, { outputLimit: cfg.maxOutputChars })
  if (!options.skipHardening) pyodide.runPython(HARDEN_PYTHON)
  running()
  const { results, runError } = await engine.checkProgram(pyodide, job.code, job.tests)
  return { results: plain(results), runError }
}

export async function runSql(job, cfg, running = () => {}) {
  const initSqlJs = require('sql.js/dist/sql-wasm.js')
  const SQL = await initSqlJs()
  const engine = await load(cfg.checkersDir, 'sqlEngine.js')
  const dbSql = readFileSync(join(cfg.databasesDir, `${job.database}.sql`), 'utf8')
  running()
  const { results, runError } = engine.checkSql(SQL, { dbSql, prior: job.prior, code: job.code, tests: job.tests })
  return { results: plain(results), runError }
}

export async function runWeb(job, cfg, running = () => {}) {
  const { buildDocument } = await load(cfg.checkersDir, 'webDocument.js')
  // webChecksCore.js is a plain script (it also runs inside the browser's sandboxed iframe as text).
  const source = readFileSync(join(cfg.checkersDir, 'webChecksCore.js'), 'utf8')
  // (Not `new Function`: the child runs with --disallow-code-generation-from-strings.)
  const runWebTests = runInThisContext(`${source}\n;runWebTests`, { filename: 'webChecksCore.js' })
  running()
  // runScripts is left off: the student's JavaScript is never run, and nothing is fetched.
  const dom = new JSDOM(buildDocument(job.code))
  try {
    return { results: plain(runWebTests(dom.window.document, job.tests)), runError: null }
  } finally {
    dom.window.close()
  }
}

/**
 * A non-code task (quiz, match, sort, hotspot, scenario, typing, file explorer, spreadsheet, fill the blanks):
 * the same `checkTask` the browser runs. No student code is executed; the answer is plain JSON data.
 * `results` keeps the shape the other runtimes use ({label, pass}); `task` carries the score and the safe feedback.
 */
export async function runTask(job, cfg, running = () => {}) {
  const { checkTask } = await load(cfg.tasksDir, 'index.js')
  running()
  const task = checkTask(job.taskType, job.spec, job.answer)
  return { results: [{ label: 'Task', pass: task.passed }], runError: null, task }
}

/** `running()` is called once everything is loaded and the student's code is about to be touched. */
export async function runJob(job, cfg, options = {}, running = () => {}) {
  if (job.runtime === 'python') return runPython(job, cfg, options, running)
  if (job.runtime === 'task') return runTask(job, cfg, running)
  if (job.runtime === 'sql') return runSql(job, cfg, running)
  return runWeb(job, cfg, running)
}
