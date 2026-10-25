import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { TASK_TYPES, checkTask, emptyAnswer, validateTask } from '../../src/tasks/checkers/index.js'

// The README shows one example per type, each right after an <!-- task-example:name --> marker. They must be true.
const readme = readFileSync(new URL('../../../README.md', import.meta.url), 'utf8')
const examples = [...readme.matchAll(/<!-- task-example:([\w-]+) -->\n```json\n([\s\S]*?)\n```/g)].map((m) => ({ name: m[1], ...JSON.parse(m[2]) }))

test('the README has an example for every task type', () => {
  const types = new Set(examples.map((e) => e.type ?? e.name))
  assert.deepEqual([...types].sort(), [...TASK_TYPES].sort())
})

for (const example of examples) {
  test(`README example "${example.name}": valid spec, solution passes, empty answer fails`, () => {
    const type = example.type ?? example.name
    assert.deepEqual(validateTask(type, example.spec, example.solution), [])
    assert.equal(checkTask(type, example.spec, example.solution).passed, true)
    assert.equal(checkTask(type, example.spec, emptyAnswer(type, example.spec)).passed, false)
  })
}
