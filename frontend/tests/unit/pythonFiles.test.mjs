import test from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { checkProgram, runProgram, setupEngine } from '../../src/runners/pythonEngine.js'

const root = new URL('../..', import.meta.url).pathname
const { loadPyodide } = await import(pathToFileURL(join(root, 'node_modules/pyodide/pyodide.mjs')).href)
const pyodide = await loadPyodide({ indexURL: join(root, 'node_modules/pyodide') + '/' })
setupEngine(pyodide)

test('a program can write a file and read it back in the same run', async () => {
  const run = await runProgram(pyodide, "with open('a.txt', 'w') as f:\n    f.write('hi\\n')\nprint(open('a.txt').read().strip())", '')
  assert.equal(run.error, null)
  assert.equal(run.stdout.trim(), 'hi')
  run.ns.destroy()
})

test('every run starts in an empty folder: a file from an earlier run is gone', async () => {
  const first = await runProgram(pyodide, "open('left.txt', 'w').write('x')\nimport os\nprint(sorted(os.listdir('.')))", '')
  first.ns.destroy()
  const second = await runProgram(pyodide, "import os\nprint(sorted(os.listdir('.')))", '')
  assert.equal(second.stdout.trim(), '[]')
  second.ns.destroy()
})

test('a crash still leaves the next run in a clean folder, and checks see the same files as a run', async () => {
  const crash = await runProgram(pyodide, "open('c.txt', 'w').write('x')\nraise ValueError('boom')", '')
  assert.match(crash.error.message, /ValueError/)
  crash.ns.destroy()
  const { results } = await checkProgram(pyodide, "import os\nprint(len(os.listdir('.')))", [{ label: 'no files', stdoutEquals: '0' }])
  assert.equal(results[0].pass, true)
})
