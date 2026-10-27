// Checks a /mark request before anything touches student code. Every limit is enforced here.
import { readdirSync } from 'node:fs'

export class BadRequest extends Error {
  constructor(message) {
    super(message)
    this.status = 400
  }
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const DB_NAME = /^[a-z0-9][a-z0-9_-]{0,39}$/
const RUNTIMES = ['python', 'web', 'sql', 'task']
// Keep in step with TASK_TYPES in frontend/src/tasks/checkers/index.js (a test compares them).
export const TASK_TYPES = ['mcq', 'match', 'sort', 'hotspot', 'scenario', 'typing', 'fileexplorer', 'spreadsheet', 'fillblanks', 'passwordmeter', 'robot_grid', 'robot_nav', 'robot_sumo', 'circuit', 'automation', 'trace_table', 'ml_classify', 'ml_tree', 'ml_intent', 'ai_check']
const MAX_SPEC_BYTES = 100_000
const MAX_ANSWER_BYTES = 60_000
const MAX_TESTS = 60
const MAX_TESTS_BYTES = 200_000
const MAX_PRIOR = 40

/** The names of the SQL databases the marker knows (file names in the databases folder). */
export function databaseNames(dir) {
  return readdirSync(dir).filter((f) => f.endsWith('.sql')).map((f) => f.slice(0, -4))
}

export function validateRequest(body, cfg) {
  if (!isObject(body)) throw new BadRequest('The request must be a JSON object.')
  const { runtime, code, tests, database, prior } = body
  if (!RUNTIMES.includes(runtime)) throw new BadRequest('Unknown runtime.')

  if (runtime === 'task') {
    // A non-code task: a type, its full spec (with the correct answers) and the student's answer as plain data.
    const { taskType, spec, answer } = body
    if (!TASK_TYPES.includes(taskType)) throw new BadRequest('Unknown task type.')
    if (!isObject(spec) || JSON.stringify(spec).length > MAX_SPEC_BYTES) throw new BadRequest('spec must be an object of reasonable size.')
    if (answer === undefined || JSON.stringify(answer).length > MAX_ANSWER_BYTES) throw new BadRequest('answer must be data of reasonable size.')
    return { runtime, taskType, spec, answer }
  }

  if (!Array.isArray(tests) || tests.length < 1 || tests.length > MAX_TESTS || !tests.every(isObject)) {
    throw new BadRequest(`tests must be a list of 1 to ${MAX_TESTS} objects.`)
  }
  if (JSON.stringify(tests).length > MAX_TESTS_BYTES) throw new BadRequest('tests is too large.')
  if (!tests.every((t) => typeof t.label === 'string')) throw new BadRequest('Every test needs a label.')

  const job = { runtime, tests }
  if (runtime === 'web') {
    if (!isObject(code)) throw new BadRequest('Web code must be {html, css, js}.')
    const parts = {}
    for (const key of ['html', 'css', 'js']) {
      const value = code[key] ?? ''
      if (typeof value !== 'string') throw new BadRequest('Web code must be {html, css, js} text.')
      parts[key] = value
    }
    if (parts.html.length + parts.css.length + parts.js.length > cfg.maxCodeChars) throw new BadRequest('The code is too long.')
    job.code = parts
  } else {
    if (typeof code !== 'string') throw new BadRequest('code must be text.')
    if (code.length > cfg.maxCodeChars) throw new BadRequest('The code is too long.')
    job.code = code
  }

  if (runtime === 'sql') {
    if (typeof database !== 'string' || !DB_NAME.test(database) || !databaseNames(cfg.databasesDir).includes(database)) {
      throw new BadRequest('Unknown database.')
    }
    job.database = database
    const list = prior ?? []
    if (!Array.isArray(list) || list.length > MAX_PRIOR || !list.every((p) => typeof p === 'string' && p.length <= cfg.maxCodeChars)) {
      throw new BadRequest('prior must be a list of SQL texts.')
    }
    job.prior = list
  }
  return job
}
