import assert from 'node:assert/strict'
import test from 'node:test'
import { balancedColumns, gridProps } from '../../src/home/gridLayout.js'

test('the columns follow the number of cards, never leaving one lonely card', () => {
  const at = (max) => [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => balancedColumns(n, max))
  assert.deepEqual(at(4), [1, 2, 3, 4, 3, 3, 4, 4, 3, 2])
  assert.deepEqual(at(3), [1, 2, 3, 2, 3, 3, 2, 2, 3, 2])
  assert.deepEqual(at(2), [1, 2, 2, 2, 2, 2, 2, 2, 2, 2])
  assert.equal(balancedColumns(5, 1), 1)
  assert.equal(balancedColumns(0, 4), 1)
})

test('the grid props carry a column count per width and the card count', () => {
  const p = gridProps(4)
  assert.equal(p['data-count'], 4)
  assert.deepEqual(p.style, { '--cols-md': 2, '--cols-lg': 2, '--cols-xl': 4 })
})
