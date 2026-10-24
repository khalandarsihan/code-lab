import assert from 'node:assert/strict'
import { test } from 'node:test'
import { actionsFor, codeItem, emptyForm, emptyMcq, filterTests, fromTest, localInputToMs, msToLocalInput, statusCounts, toPayload, totalMarks, validateStep } from '../../src/teacher/testForm.js'

const valid = () => {
  const f = emptyForm(Date.UTC(2026, 10, 1, 8, 0))
  return { ...f, title: 'Quiz', classes: ['CLASS-1'], items: [{ ...emptyMcq(), question: 'q?', options: ['a', 'b'] }, codeItem('py-1', 'task1', { marks: 3 })] }
}

test('datetime-local values round-trip through milliseconds', () => {
  const ms = new Date(2026, 10, 2, 9, 30).getTime()
  assert.equal(msToLocalInput(ms), '2026-11-02T09:30')
  assert.equal(localInputToMs('2026-11-02T09:30'), ms)
  assert.ok(Number.isNaN(localInputToMs('')))
})

test('a valid form has no errors on any step and a payload with epoch times', () => {
  const f = valid()
  for (const step of ['details', 'classes', 'items']) assert.deepEqual(validateStep(step, f), {})
  const p = toPayload(f)
  assert.equal(typeof p.start_ms, 'number')
  assert.ok(p.end_ms > p.start_ms)
  assert.deepEqual(p.items.map((i) => i.item_type), ['Multiple choice', 'Code task'])
  assert.equal(p.items[1].task_id, 'task1')
  assert.equal(totalMarks(f), 4)
})

test('each step reports what is wrong', () => {
  const f = valid()
  assert.equal(validateStep('details', { ...f, title: '  ' }).title, 'title')
  assert.equal(validateStep('details', { ...f, endLocal: f.startLocal }).end, 'endAfterStart')
  assert.equal(validateStep('details', { ...f, durationMinutes: 0 }).duration, 'duration')
  assert.equal(validateStep('details', { ...f, durationMinutes: 1.5 }).duration, 'duration')
  assert.equal(validateStep('details', { ...f, passPercentage: 101 }).pass, 'pass')
  assert.equal(validateStep('classes', { ...f, classes: [] }).classes, 'classes')
  assert.equal(validateStep('items', { ...f, items: [] }).items, 'noItems')
  const bad = { ...f, items: [{ ...emptyMcq(), question: '', options: ['a', ''], correctOption: 5, marks: 0 }, codeItem('', '')] }
  assert.deepEqual(Object.keys(validateStep('items', bad)).sort(), ['correct0', 'marks0', 'options0', 'question0', 'task1'])
})

test('a saved test loads back into the form and out again unchanged', () => {
  const f = valid()
  const p = toPayload(f)
  const server = {
    title: p.title, instructions: '', startMs: p.start_ms, endMs: p.end_ms, durationMinutes: 45, passPercentage: 40, allowHints: false,
    allowCheckDuringTest: false, resultsRelease: p.results_release, classes: [{ name: 'CLASS-1' }],
    items: [{ itemType: 'Multiple choice', marks: 1, question: 'q?', options: ['a', 'b'], correctOption: 0, explanation: '' }, { itemType: 'Code task', marks: 3, lesson: 'py-1', taskId: 'task1', explanation: '' }],
  }
  assert.deepEqual(toPayload(fromTest(server)), p)
})

test('list filters and action rules', () => {
  const mk = (status, title, counts = { started: 0, submitted: 0, released: 0 }) => ({ status, title, classes: [{ title: 'Class 7A' }], counts })
  const tests = [mk('Draft', 'Loops'), mk('Open', 'Print', { started: 3, submitted: 2, released: 0 }), mk('Closed', 'SQL')]
  assert.deepEqual(statusCounts(tests), { all: 3, Draft: 1, Open: 1, Closed: 1 })
  assert.equal(filterTests(tests, { status: 'Open' }).length, 1)
  assert.equal(filterTests(tests, { query: '7a loops' }).length, 1)
  assert.equal(actionsFor(tests[0]).publish, true)
  assert.equal(actionsFor(tests[0]).results, false)
  assert.equal(actionsFor(tests[1]).close, true)
  assert.equal(actionsFor(tests[1]).release, true)
  assert.equal(actionsFor(tests[1]).delete, false)
})
