import assert from 'node:assert/strict'
import { test } from 'node:test'
import { classStat } from '../../src/tasks/classStat.js'

// The same cases as codelab/tests/test_leaderboard.py: the page and the server must agree.
const CASES = [
  [null, [20, 30], { mine: null, shown: false, outOf: 2 }],
  [25, [], { mine: 25, shown: false, outOf: 1 }],
  [25, [30], { mine: 25, shown: false, outOf: 2 }],
  [25, [null, null, 30], { mine: 25, shown: false, outOf: 2 }],
  [25, [20, 30], { mine: 25, shown: true, outOf: 3, best: 20, rank: 2, percentile: 50 }],
  [20, [20, 30, 40, 50], { mine: 20, shown: true, outOf: 5, best: 20, rank: 1, percentile: 75 }],
  [50, [20, 30, 40], { mine: 50, shown: true, outOf: 4, best: 20, rank: 4, percentile: 0 }],
  [30, [30, 30, 30], { mine: 30, shown: true, outOf: 4, best: 30, rank: 1, percentile: 0 }],
]
test('class statistics: numbers only, and nothing until three people have a result', () => {
  for (const [mine, others, expected] of CASES) assert.deepEqual(classStat(mine, others), expected, JSON.stringify([mine, others]))
})
test('class statistics: bad values are ignored', () => {
  assert.equal(classStat(25, [true, '7', 0, -3, 1.5, 30, 40]).outOf, 3)
  assert.equal(classStat(0, [20, 30]).shown, false)
})
