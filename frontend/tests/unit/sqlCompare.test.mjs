import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compareResults, valueKey } from '../../src/runners/sqlCompare.js'

const rs = (columns, rows) => ({ columns, rows })
const expected = rs(['name', 'score'], [['Asha', 90], ['Ravi', 75], ['Meena', null]])

test('identical results are equal', () => {
  assert.equal(compareResults(expected, rs(['name', 'score'], expected.rows)).equal, true)
})

test('row order is ignored by default', () => {
  const shuffled = rs(['name', 'score'], [['Meena', null], ['Asha', 90], ['Ravi', 75]])
  assert.equal(compareResults(expected, shuffled).equal, true)
})

test('row order matters when ignoreRowOrder is false, and the first different row is reported', () => {
  const shuffled = rs(['name', 'score'], [['Ravi', 75], ['Asha', 90], ['Meena', null]])
  const r = compareResults(expected, shuffled, { ignoreRowOrder: false })
  assert.equal(r.equal, false)
  assert.match(r.detail, /Row 1 is different/)
  assert.match(r.detail, /\('Ravi', 75\)/)
})

test('duplicate rows are counted, not collapsed', () => {
  const a = rs(['x'], [[1], [1], [2]])
  assert.equal(compareResults(a, rs(['x'], [[1], [2], [2]])).equal, false)
  assert.equal(compareResults(a, rs(['x'], [[2], [1], [1]])).equal, true)
})

test('column names are compared case-insensitively and must match by default', () => {
  assert.equal(compareResults(expected, rs(['NAME', 'Score'], expected.rows)).equal, true)
  const renamed = compareResults(expected, rs(['name', 'marks'], expected.rows))
  assert.equal(renamed.equal, false)
  assert.match(renamed.detail, /column names/)
})

test('ignoreColumnNames compares by position only', () => {
  assert.equal(compareResults(expected, rs(['a', 'b'], expected.rows), { ignoreColumnNames: true }).equal, true)
})

test('column order matters unless ignoreColumnOrder is set', () => {
  const swapped = rs(['score', 'name'], expected.rows.map(([n, s]) => [s, n]))
  assert.equal(compareResults(expected, swapped).equal, false)
  assert.equal(compareResults(expected, swapped, { ignoreColumnOrder: true }).equal, true)
})

test('ignoring both column names and order sorts the values inside each row', () => {
  const a = rs(['a', 'b'], [[1, 2]])
  assert.equal(compareResults(a, rs(['x', 'y'], [[2, 1]]), { ignoreColumnNames: true, ignoreColumnOrder: true }).equal, true)
  assert.equal(compareResults(a, rs(['x', 'y'], [[2, 3]]), { ignoreColumnNames: true, ignoreColumnOrder: true }).equal, false)
})

test('a different number of columns is reported', () => {
  const r = compareResults(expected, rs(['name'], [['Asha'], ['Ravi'], ['Meena']]))
  assert.equal(r.equal, false)
  assert.match(r.detail, /Expected 2 columns, but your result has 1/)
})

test('NULL equals NULL but nothing else', () => {
  assert.equal(compareResults(rs(['x'], [[null]]), rs(['x'], [[null]])).equal, true)
  assert.equal(compareResults(rs(['x'], [[null]]), rs(['x'], [[0]])).equal, false)
  assert.equal(compareResults(rs(['x'], [[null]]), rs(['x'], [['']])).equal, false)
  assert.equal(compareResults(rs(['x'], [[null]]), rs(['x'], [['null']])).equal, false)
  assert.equal(compareResults(rs(['x'], [[null]]), rs(['x'], [[undefined]])).equal, true)
})

test('1 and 1.0 are the same number, and float noise is ignored', () => {
  assert.equal(valueKey(1), valueKey(1.0))
  assert.equal(compareResults(rs(['x'], [[75]]), rs(['x'], [[75.0]])).equal, true)
  assert.equal(compareResults(rs(['x'], [[0.1 + 0.2]]), rs(['x'], [[0.3]])).equal, true)
  assert.equal(compareResults(rs(['x'], [[37.5]]), rs(['x'], [[37.6]])).equal, false)
})

test('text and numbers are different types: 1 is not the text "1"', () => {
  assert.equal(compareResults(rs(['x'], [[1]]), rs(['x'], [['1']])).equal, false)
})

test('text is case-sensitive', () => {
  assert.equal(compareResults(rs(['x'], [['Kochi']]), rs(['x'], [['kochi']])).equal, false)
})

test('blobs compare by content', () => {
  assert.equal(compareResults(rs(['x'], [[new Uint8Array([1, 2])]]), rs(['x'], [[new Uint8Array([1, 2])]])).equal, true)
  assert.equal(compareResults(rs(['x'], [[new Uint8Array([1, 2])]]), rs(['x'], [[new Uint8Array([1, 3])]])).equal, false)
})

test('row count differences are reported with both counts', () => {
  const r = compareResults(expected, rs(['name', 'score'], [['Asha', 90]]))
  assert.equal(r.equal, false)
  assert.match(r.detail, /Expected 3 rows, your result has 1/)
  assert.match(r.detail, /missing/)
})

test('an extra row is named from the student result, never from the expected one', () => {
  const r = compareResults(expected, rs(['name', 'score'], [...expected.rows, ['Zed', 1]]))
  assert.equal(r.equal, false)
  assert.match(r.detail, /Expected 3 rows, your result has 4/)
  assert.match(r.detail, /\('Zed', 1\)/)
})

test('the detail never shows an expected row the student did not have', () => {
  const r = compareResults(rs(['x'], [['secret-answer']]), rs(['x'], [['wrong']]))
  assert.equal(r.equal, false)
  assert.doesNotMatch(r.detail, /secret-answer/)
})

test('no result at all is a clear failure', () => {
  const r = compareResults(expected, null)
  assert.equal(r.equal, false)
  assert.match(r.detail, /SELECT/)
})

test('empty results are equal to each other', () => {
  assert.equal(compareResults(rs(['x'], []), rs(['x'], [])).equal, true)
})
