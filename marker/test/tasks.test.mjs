import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { TASK_TYPES as CHECKER_TYPES } from '../../frontend/src/tasks/checkers/index.js'
import { FIXTURES } from '../../frontend/tests/unit/taskFixtures.mjs'
import { TASK_TYPES, validateRequest } from '../src/validate.mjs'
import { startMarker } from './helpers.mjs'

let marker
before(async () => {
  marker = await startMarker({ concurrency: 3, queueMax: 20 })
})
after(async () => marker.close())

const job = (type, spec, answer) => ({ runtime: 'task', taskType: type, spec, answer })

describe('non-code tasks are marked with the same checkers as the browser', () => {
  test('the marker knows exactly the task types the checker package has', () => {
    assert.deepEqual([...TASK_TYPES].sort(), [...CHECKER_TYPES].sort())
  })

  for (const [key, f] of Object.entries(FIXTURES)) {
    const type = f.type ?? key
    test(`${key}: the canonical answer passes and wrong ones fail, through the sandbox`, async () => {
      const good = await marker.post(job(type, f.spec, f.solution))
      assert.equal(good.status, 200, JSON.stringify(good.body))
      assert.equal(good.body.task.passed, true)
      assert.equal(good.body.task.score, 1)
      assert.deepEqual(good.body.results, [{ label: 'Task', pass: true }])
      for (const wrong of f.wrong) {
        const bad = await marker.post(job(type, f.spec, wrong))
        assert.equal(bad.status, 200)
        assert.equal(bad.body.task.passed, false)
        assert.deepEqual(bad.body.results, [{ label: 'Task', pass: false }])
      }
    })
  }

  test('the reply carries only the score and safe feedback, never the spec', async () => {
    const f = FIXTURES.hotspot
    const r = await marker.post(job('hotspot', f.spec, { selected: ['from'] }))
    assert.deepEqual(Object.keys(r.body.task).sort(), ['details', 'passed', 'score'])
    const text = JSON.stringify(r.body)
    assert.equal(text.includes(f.spec.segments[1].reason), false) // a reason for a part the student did not mark
  })

  test('hostile answers are a failed answer, not an error', async () => {
    const f = FIXTURES.spreadsheet
    for (const answer of [{ cells: { B6: '=' + '('.repeat(5000) } }, { cells: { B6: '=constructor.constructor("return process")()' } }, { cells: { __proto__: { x: 1 }, B6: 1 } }, 'text', null, [], { cells: Object.fromEntries(Array.from({ length: 500 }, (_, i) => [`A${i}`, 'x'])) }]) {
      const r = await marker.post(job('spreadsheet', f.spec, answer))
      assert.equal(r.status, 200, JSON.stringify(answer).slice(0, 60))
      assert.equal(r.body.task.passed, false)
    }
  })

  test('a malformed task request is refused with 400', async () => {
    const f = FIXTURES.mcq
    const bad = [
      { runtime: 'task', spec: f.spec, answer: f.solution },
      { ...job('mcq', f.spec, f.solution), taskType: 'eval' },
      job('mcq', 'spec', f.solution),
      job('mcq', f.spec, undefined),
      job('mcq', { ...f.spec, question: 'x'.repeat(200_000) }, f.solution),
      job('mcq', f.spec, { selected: 'x'.repeat(100_000) }),
    ]
    for (const body of bad) assert.equal((await marker.post(body)).status, 400, JSON.stringify(body).slice(0, 80))
  })

  test('validateRequest does not need tests for a task', () => {
    const f = FIXTURES.mcq
    const out = validateRequest(job('mcq', f.spec, f.solution), marker.cfg)
    assert.equal(out.runtime, 'task')
  })
})
