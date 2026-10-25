// The rewards rules, on the same cases as codelab/tests/test_rewards.py (codelab/tests/rewards_cases.json).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { badgesEarned, levelFor, LEVEL_STARTS, pointsFor, taskStars } from '../../src/rewards/rules.js'

const cases = JSON.parse(readFileSync(new URL('../../../codelab/tests/rewards_cases.json', import.meta.url), 'utf8'))

test('stars for a task: 1 passed, 2 without help, 3 on the first try without help', () => {
  for (const c of cases.stars) assert.equal(taskStars(c.firstTry, c.hints, c.solutionViewed), c.stars, JSON.stringify(c))
})

test('points: 10 a task and 5 a star, never negative', () => {
  for (const c of cases.points) assert.equal(pointsFor(c.tasks, c.stars), c.points, JSON.stringify(c))
})

test('levels: every threshold starts its level', () => {
  for (const c of cases.levels) {
    const got = levelFor(c.points)
    assert.equal(got.level, c.level, `points ${c.points}`)
    assert.equal(got.percent, c.percent, `points ${c.points}`)
    assert.equal(got.to, c.to)
  }
  assert.equal(LEVEL_STARTS.length, 10)
})

test('badges: earned from the facts, once, in order', () => {
  for (const c of cases.badges) assert.deepEqual(badgesEarned(c.facts), c.badges, c.name)
})

test('a badge needs its whole limit (nine tasks is not ten)', () => {
  const ids = badgesEarned({ completed_tasks: 9, total_stars: 24, two_plus_star_tasks: 9, streak_days: 2 }).map(([id]) => id)
  assert.deepEqual(ids, ['first-task'])
})

test('rewardsDelta: the stars gained, the new badges and a new level', async () => {
  const { rewardsDelta } = await import('../../src/rewards/rules.js')
  const before = { stars: 4, level: { level: 1 }, badges: [{ badge: 'first-task', ref: null }] }
  const after = { stars: 7, level: { level: 2 }, badges: [{ badge: 'first-task', ref: null }, { badge: 'course', ref: 'web' }] }
  assert.deepEqual(rewardsDelta(before, after), { stars: 3, badges: [{ badge: 'course', ref: 'web' }], levelUp: 2 })
  assert.deepEqual(rewardsDelta(after, after), { stars: 0, badges: [], levelUp: null })
  assert.deepEqual(rewardsDelta(after, before), { stars: 0, badges: [], levelUp: null }, 'nothing is ever taken away')
})
