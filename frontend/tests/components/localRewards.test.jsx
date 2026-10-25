import { beforeEach, describe, expect, it } from 'vitest'
import { getRewards } from '../../src/adapters/local/rewards.js'
import { recordCheck } from '../../src/adapters/local/progress.js'

// The local demo works rewards out in the browser from the saved progress, with the same rules as the server.
const task = (status, extra = {}) => ({ status, timeSpentSec: 0, hintsUsed: 0, completedOn: '2026-10-25', solutionViewed: false, ...extra })
const save = (progress) => localStorage.setItem('codelab.progress.v1', JSON.stringify(progress))
const check = (lessonId, taskId, passed, extra = {}) =>
  recordCheck({ lessonId, task: { id: taskId }, results: [{ pass: passed }], timeSpentSec: 1, ...extra })

beforeEach(() => localStorage.clear())

describe('rewards in the local demo', () => {
  it('start with nothing', async () => {
    const r = await getRewards()
    expect(r).toMatchObject({ enabled: true, stars: 0, points: 0, tasks: 0, badges: [] })
    expect(r.level.level).toBe(1)
  })

  it('give 3 stars for a first try with no help, 2 for a retry, 1 when a hint was used', async () => {
    await check('cb-01-parts-of-a-computer', 'devices', true) // first check passed
    await check('cb-01-parts-of-a-computer', 'input-output-storage', false)
    await check('cb-01-parts-of-a-computer', 'input-output-storage', true) // second try
    await check('cb-01-parts-of-a-computer', 'cpu', true)
    save({
      'cb-01-parts-of-a-computer': {
        status: 'in_progress',
        tasks: { devices: task('passed'), 'input-output-storage': task('passed'), cpu: task('passed', { hintsUsed: 1 }) },
      },
    })
    const r = await getRewards()
    expect(r.tasks).toBe(3)
    expect(r.stars).toBe(3 + 2 + 1)
    expect(r.points).toBe(3 * 10 + 6 * 5)
    expect(r.badges.map((b) => b.badge)).toEqual(['first-task', 'three-stars'])
  })

  it('a viewed solution is worth one star', async () => {
    await check('cb-01-parts-of-a-computer', 'devices', true)
    save({ 'cb-01-parts-of-a-computer': { status: 'in_progress', tasks: { devices: task('passed', { solutionViewed: true }) } } })
    expect((await getRewards()).stars).toBe(1)
  })

  it('a challenge task is worth the stars of its tier, and a robot gold earns the robot badges', async () => {
    await check('rc-01-maze-escape', 'shortest-way', true, { challengeStars: 3 })
    await check('rc-01-maze-escape', 'shortest-way', true, { challengeStars: 1 }) // a worse run never lowers it
    save({ 'rc-01-maze-escape': { status: 'in_progress', tasks: { 'shortest-way': task('passed') } } })
    const r = await getRewards()
    expect(r.stars).toBe(3)
    expect(r.badges.map((b) => b.badge)).toEqual(expect.arrayContaining(['robot-driver', 'robot-gold', 'three-stars']))
  })

  it('finishing a whole lesson earns the lesson badge (but not the course badge while the course has more lessons)', async () => {
    const ids = ['devices', 'input-output-storage', 'cpu', 'memory-and-storage']
    save({ 'cb-01-parts-of-a-computer': { status: 'completed', tasks: Object.fromEntries(ids.map((t) => [t, task('passed')])) } })
    const r = await getRewards()
    expect(r.badges.map((b) => b.badge)).toContain('first-lesson')
    expect(r.badges.some((b) => b.badge === 'course')).toBe(false) // the course has more lessons
  })

  it('ignores progress for tasks that no longer exist', async () => {
    save({ 'gone-lesson': { status: 'completed', tasks: { a: task('passed') } }, 'cb-01-parts-of-a-computer': { status: 'in_progress', tasks: { nope: task('passed') } } })
    expect((await getRewards()).tasks).toBe(0)
  })
})
