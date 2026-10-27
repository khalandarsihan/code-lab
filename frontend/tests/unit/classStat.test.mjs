import assert from 'node:assert/strict'
import { test } from 'node:test'
import { challengeStat, classStat } from '../../src/tasks/classStat.js'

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

// Challenges: decimal scores, and "bigger is better" too. The same cases are in codelab/tests/test_leaderboard.py.
const CHALLENGE_CASES = [
  [null, [20.5, 30.5], true, { mine: null, shown: false, outOf: 2 }],
  [18.74, [20.5], true, { mine: 18.74, shown: false, outOf: 2 }],
  [18.74, [20.5, 30.25], true, { mine: 18.74, shown: true, outOf: 3, best: 18.74, rank: 1, percentile: 100 }],
  [25.1, [20.5, 30.25, 18.0], true, { mine: 25.1, shown: true, outOf: 4, best: 18, rank: 3, percentile: 33 }],
  [25.1, [20.5, 30.25, 18.0], false, { mine: 25.1, shown: true, outOf: 4, best: 30.25, rank: 2, percentile: 67 }],
  [3.004, [3.0, 3.001, 2.9], true, { mine: 3, shown: true, outOf: 4, best: 2.9, rank: 2, percentile: 0 }],
]
test('challenge statistics: decimals, either direction, numbers only', () => {
  for (const [mine, others, lower, expected] of CHALLENGE_CASES) assert.deepEqual(challengeStat(mine, others, lower), expected, JSON.stringify([mine, others, lower]))
  assert.equal(challengeStat(5, [true, '7', 0, -3, NaN, Infinity, 6, 7]).outOf, 3)
})
