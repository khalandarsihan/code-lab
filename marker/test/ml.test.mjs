// The AI task types through the marker's sandbox: the same checkers as the browser, the hidden-data rule (a reply carries scores and numbers,
// never a hidden item, an accuracy goal, a challenge tier or the solution), hostile answers, and the real lesson solutions.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, describe, test } from 'node:test'
import { FIXTURES } from '../../frontend/tests/unit/taskFixtures.mjs'
import { startMarker } from './helpers.mjs'

let marker
before(async () => { marker = await startMarker({ concurrency: 3, queueMax: 20 }) })
after(async () => marker.close())

const job = (type, spec, answer) => ({ runtime: 'task', taskType: type, spec, answer })
const lesson = (id) => JSON.parse(readFileSync(new URL(`../../frontend/src/lessons/${id}.json`, import.meta.url), 'utf8'))
const TYPES = ['ml_classify', 'ml_tree', 'ml_intent', 'ai_check']

describe('the AI tasks are marked in the sandbox', () => {
  for (const type of TYPES) {
    test(`${type}: the canonical answer passes, wrong answers fail, the reply is only a score and safe feedback`, async () => {
      const f = FIXTURES[type]
      const good = await marker.post(job(type, f.spec, f.solution))
      assert.equal(good.status, 200, JSON.stringify(good.body))
      assert.equal(good.body.task.passed, true)
      assert.deepEqual(Object.keys(good.body.task).sort(), ['details', 'passed', 'score'])
      for (const wrong of f.wrong) {
        const bad = await marker.post(job(type, f.spec, wrong))
        assert.equal(bad.status, 200)
        assert.equal(bad.body.task.passed, false)
      }
    })
  }

  test('a failed reply never carries a hidden item, an accuracy goal or the solution', async () => {
    for (const [type, secrets] of [['ml_classify', ['"h1"', '"h6"', 'hidden_test', '"minAccuracy":']], ['ml_tree', ['"h4"', 'hidden_test', '"minAccuracy":']], ['ml_intent', ['water bottle', 'What is for lunch?', '"learnAccuracy":']], ['ai_check', ['Cheese is a joke']]]) {
      const f = FIXTURES[type]
      const bad = await marker.post(job(type, f.spec, f.wrong[1]))
      const text = JSON.stringify(bad.body)
      for (const secret of secrets) assert.equal(text.includes(secret), false, `${type} reply leaks ${secret}`)
    }
  })

  test('a passed ml_tree reply shows the goal and the comparison only because it passed', async () => {
    const f = FIXTURES.ml_tree
    const good = await marker.post(job('ml_tree', f.spec, f.solution))
    assert.ok(good.body.task.details.reveal)
    assert.ok(good.body.task.details.compare)
  })

  test('hostile answers (huge, deep, wrong shapes) are failed answers that end quickly', async () => {
    const f = FIXTURES.ml_tree
    let deep = { label: 'apple' }
    for (let i = 0; i < 3000; i++) deep = { feature: 'length', threshold: 1, yes: deep, no: { label: 'banana' } }
    const t0 = Date.now()
    for (const answer of [{ tree: deep }, { tree: 5 }, null, 'x', [], { tree: { feature: 'length', threshold: 'x' } }]) {
      const r = await marker.post(job('ml_tree', f.spec, answer))
      assert.ok(r.status === 200 || r.status === 400, `status ${r.status}`)
      if (r.status === 200) assert.equal(r.body.task.passed, false)
    }
    const c = FIXTURES.ml_classify
    const many = { taught: Object.fromEntries(Array.from({ length: 450 }, (_, i) => [`z${i}`, 'apple'])) }
    const r = await marker.post(job('ml_classify', c.spec, many))
    assert.equal(r.body.task.passed, false)
    assert.ok(Date.now() - t0 < 10_000)
  })

  test('every canonical solution of the AI Awareness lessons passes', async () => {
    for (const id of ['aw-02-teach-a-classifier', 'aw-03-decision-trees', 'aw-04-chatbots-rules-or-learning', 'aw-05-can-we-trust-ai-answers', 'aw-06-mini-challenges']) {
      for (const t of lesson(id).tasks.filter((x) => TYPES.includes(x.type))) {
        const r = await marker.post(job(t.type, t.spec, t.solution))
        assert.equal(r.body.task.passed, true, `${id}/${t.id}`)
      }
    }
  })
})
