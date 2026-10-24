// Runner registry. Each runtime ("python", "web", later "sql") has a runner with:
//   subscribe(fn) -> unsubscribe   (fn gets { status })
//   warmUp()                       start loading in the background
//   run(code, opts) -> Promise<RunResult>
//   check(code, tests, context) -> Promise<{ results: [{label, pass, hint, detail?}], runError }>
//   prepare?(lesson)               optional: called when a lesson opens (SQL builds its database)
const stub = {
  subscribe: () => () => {},
  warmUp() {},
  getStatus: () => 'ready',
  async run() {
    return { output: [], error: { message: 'This runner is not built yet.' } }
  },
  async check(_code, tests) {
    return {
      results: tests.map((t) => ({ label: t.label, pass: false, hint: 'Checking is not available yet.' })),
      runError: null,
    }
  },
}

import { PythonRunner } from './pythonRunner.js'
import { webRunner } from './webRunner.js'
import { SqlRunner } from './sqlRunner.js'

const runners = { python: new PythonRunner(), web: webRunner, sql: new SqlRunner() }

export function getRunner(runtime) {
  return runners[runtime] ?? stub
}
