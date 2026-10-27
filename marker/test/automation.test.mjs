// automation and trace_table through the marker's sandbox: the same checkers as the browser, the hidden-scenario rule (the reply never
// carries a hidden scenario, a threshold of one or the solution), hostile and endless programs, and the real lesson solutions.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, describe, test } from 'node:test'
import { FIXTURES } from '../../frontend/tests/unit/taskFixtures.mjs'
import { startMarker } from './helpers.mjs'

let marker
before(async () => {
  marker = await startMarker({ concurrency: 3, queueMax: 20 })
})
after(async () => marker.close())

const job = (type, spec, answer) => ({ runtime: 'task', taskType: type, spec, answer })
const lesson = (id) => JSON.parse(readFileSync(new URL(`../../frontend/src/lessons/${id}.json`, import.meta.url), 'utf8'))

describe('automation is marked in the sandbox', () => {
  test('the canonical answer passes, wrong programs fail, and the reply has only a score and safe feedback', async () => {
    const f = FIXTURES.automation
    const good = await marker.post(job('automation', f.spec, f.solution))
    assert.equal(good.status, 200, JSON.stringify(good.body))
    assert.equal(good.body.task.passed, true)
    assert.deepEqual(Object.keys(good.body.task).sort(), ['details', 'passed', 'score'])
    for (const wrong of f.wrong) {
      const bad = await marker.post(job('automation', f.spec, wrong))
      assert.equal(bad.status, 200)
      assert.equal(bad.body.task.passed, false)
    }
  })

  test('the reply never carries the hidden scenarios, the threshold a hidden scenario changes, or the solution', async () => {
    const f = FIXTURES.automation
    const bad = await marker.post(job('automation', f.spec, f.wrong[0]))
    const text = JSON.stringify(bad.body)
    for (const secret of [...f.secrets, 'hiddenScenarios', '"atLeast":70', 'heating = True']) assert.equal(text.includes(secret), false, `reply leaks ${secret}`)
    // it says that a hidden scenario failed or passed, and nothing more about it
    const scenarios = bad.body.task.details.scenarios
    assert.deepEqual(scenarios.map((s) => s.hidden), [false, true, true])
    for (const s of scenarios.filter((x) => x.hidden)) assert.deepEqual(Object.keys(s).sort(), ['code', 'end', 'hidden', 'passed'])
    const goals = bad.body.task.details.goals
    assert.ok(goals.every((g) => !('threshold' in g)))
  })

  test('endless, recursive and enormous programs are failed answers that end quickly', async () => {
    const f = FIXTURES.automation
    const t0 = Date.now()
    const codes = [
      'while True:\n    pass',
      'while True:\n    while True:\n        pass',
      'def f():\n    f()\nf()',
      'for _ in range(1000):\n    for _ in range(1000):\n        for _ in range(1000):\n            x = 1',
      'x = 0\nwhile x < 900000:\n    x = x + 1',
      'wait(100000)\nturn_on("heater")',
      'x = 1\n'.repeat(500),
    ]
    for (const text of codes) {
      const r = await marker.post(job('automation', f.spec, { mode: 'text', text }))
      assert.equal(r.status, 200)
      assert.equal(r.body.task.passed, false)
    }
    assert.ok(Date.now() - t0 < 20_000, 'stopped by the engine limits, not by the sandbox timeout')
  })

  test('hostile answers are a failed answer, not an error', async () => {
    const f = FIXTURES.automation
    for (const answer of [null, 'text', [], { mode: 'blocks', blocks: { blocks: { blocks: [7, null, { type: 'auto_turn_on', fields: { ACT: 3 } }] } } }, { mode: 'text', text: 7 }, { mode: 'text', text: '(' .repeat(5000) }]) {
      const r = await marker.post(job('automation', f.spec, answer))
      assert.equal(r.status, 200, JSON.stringify(answer)?.slice(0, 60))
      assert.equal(r.body.task.passed, false)
    }
  })
})

describe('trace_table is marked in the sandbox', () => {
  test('the table is computed from the program: the right cells pass, one wrong cell fails, a hostile answer fails', async () => {
    const f = FIXTURES.trace_table
    assert.equal((await marker.post(job('trace_table', f.spec, f.solution))).body.task.passed, true)
    const off = { cells: { ...f.solution.cells, '6.total': '7' } }
    const r = await marker.post(job('trace_table', f.spec, off))
    assert.equal(r.body.task.passed, false)
    assert.equal(r.body.task.details.cells['6.total'], false)
    assert.equal(r.body.task.details.cells['5.total'], true)
    for (const answer of [null, 'x', { cells: 5 }, { cells: { '0.total': { a: 1 } } }]) assert.equal((await marker.post(job('trace_table', f.spec, answer))).body.task.passed, false)
  })

  test('a program that never ends is an authoring problem, answered as a failed check (the marker does not hang)', async () => {
    const r = await marker.post(job('trace_table', { program: 'x = 0\nwhile x < 10:\n    pass\n' }, { cells: {} }))
    assert.equal(r.status, 200)
    assert.equal(r.body.task.passed, false)
  })
})

describe('every reference solution of the two new courses is marked correct through the sandbox', () => {
  for (const id of ['sm-01-inputs-processes-outputs', 'sm-02-algorithms-and-flowcharts', 'sm-03-thresholds-and-control', 'sm-04-traffic-light-controller', 'sm-05-smart-greenhouse', 'sm-06-mini-projects', 'rs-01-robots-around-us', 'rs-02-safe-robots', 'rs-05-robots-for-good']) {
    test(id, async () => {
      for (const task of lesson(id).tasks) {
        const r = await marker.post(job(task.type, task.spec, task.solution))
        assert.equal(r.status, 200, `${id}/${task.id}`)
        assert.equal(r.body.task.passed, true, `${id}/${task.id}`)
      }
    })
  }
})
