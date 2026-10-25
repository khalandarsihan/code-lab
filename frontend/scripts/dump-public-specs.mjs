// Prints, as JSON, every activity of every lesson (and every example the tests use) with its spec and the public spec
// the JavaScript checkers make from it. codelab/tests/test_taskspec.py runs the Python version on the same specs and
// compares: the two must agree, because the server sends the Python one and the local demo uses the JavaScript one.
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { publicSpec } from '../src/tasks/checkers/index.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = []
const { FIXTURES } = await import(pathToFileURL(join(root, 'tests/unit/taskFixtures.mjs')).href)
for (const [key, f] of Object.entries(FIXTURES)) out.push({ where: `fixture/${key}`, type: f.type ?? key, spec: f.spec, public: publicSpec(f.type ?? key, f.spec) })
const dir = join(root, 'src', 'lessons')
for (const file of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
  const lesson = JSON.parse(readFileSync(join(dir, file), 'utf8'))
  for (const task of lesson.tasks) if (task.type && task.type !== 'code') out.push({ where: `${lesson.id}/${task.id}`, type: task.type, spec: task.spec, public: publicSpec(task.type, task.spec) })
}
process.stdout.write(JSON.stringify(out))
