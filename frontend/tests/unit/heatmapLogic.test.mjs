import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lessonGroups, visibleColumns, visibleRows } from '../../src/teacher/heatmapLogic.js'

const tasks = [
  { lesson: 'a', lessonTitle: 'A', taskId: '1' }, { lesson: 'a', lessonTitle: 'A', taskId: '2' }, { lesson: 'b', lessonTitle: 'B', taskId: '1' },
]
const cell = (state) => [state, 1, 10, 0]
const students = [
  { user: 'u1', fullName: 'Zed', cells: [cell('passed_first'), cell('stuck'), cell('not_started')] },
  { user: 'u2', fullName: 'Amy', cells: [cell('passed_first'), cell('passed_later'), cell('passed_first')] },
  { user: 'u3', fullName: 'Bo', cells: [cell('not_started'), cell('not_started'), cell('stuck')] },
]

test('columns can be limited to one lesson and keep their position', () => {
  assert.deepEqual(visibleColumns(tasks, '').map((c) => c.index), [0, 1, 2])
  assert.deepEqual(visibleColumns(tasks, 'b').map((c) => c.index), [2])
  assert.deepEqual(lessonGroups(visibleColumns(tasks, '')), [{ lesson: 'a', title: 'A', span: 2 }, { lesson: 'b', title: 'B', span: 1 }])
})

test('rows sort by name or completion and can be limited to stuck students in the visible columns', () => {
  const all = visibleColumns(tasks, '')
  assert.deepEqual(visibleRows(students, all).map((s) => s.fullName), ['Amy', 'Bo', 'Zed'])
  assert.deepEqual(visibleRows(students, all, { sort: 'completion' }).map((s) => s.fullName), ['Amy', 'Zed', 'Bo'])
  assert.deepEqual(visibleRows(students, all, { onlyStuck: true }).map((s) => s.fullName), ['Bo', 'Zed'])
  assert.deepEqual(visibleRows(students, visibleColumns(tasks, 'a'), { onlyStuck: true }).map((s) => s.fullName), ['Zed'])
})

test('a 40 x 60 class is prepared quickly', () => {
  const cols = Array.from({ length: 60 }, (_, i) => ({ lesson: `l${i % 6}`, lessonTitle: 'L', taskId: String(i), index: i }))
  const big = Array.from({ length: 40 }, (_, s) => ({ user: `u${s}`, fullName: `S${s}`, cells: cols.map((_, i) => cell(['stuck', 'passed_first', 'attempted', 'not_started'][(s + i) % 4])) }))
  const t0 = performance.now()
  for (let n = 0; n < 50; n++) visibleRows(big, cols, { onlyStuck: true, sort: 'completion' })
  assert.ok((performance.now() - t0) / 50 < 20, 'one pass takes well under a frame budget')
})
