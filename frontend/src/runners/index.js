// Runner registry. Each runtime ("python", "web", later "sql") has a runner with:
//   subscribe(fn) -> unsubscribe   (fn gets { status })
//   warmUp()                       start loading in the background
//   run(code, opts) -> Promise<RunResult>
//   check(code, tests) -> Promise<{ results: [{label, pass, hint}], runError }>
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

const runners = { python: new PythonRunner(), web: webRunner }

export function getRunner(runtime) {
  return runners[runtime] ?? stub
}
