// Local demo: lessons are bundled JSON that carries the full spec (task.fullSpec), so the shared checker runs right here.
import { challengeStat, classStat } from '../../tasks/classStat.js'
import { readAll, writeAll } from '../draftStore.js'

export async function checkTaskAnswer({ task, answer }) {
  const { checkTask } = await import('../../tasks/checkers/index.js') // fetched the first time a task is checked
  return checkTask(task.type, task.fullSpec, answer)
}

// There are no classes in the demo, so the class leaderboard shows a made-up class (clearly labelled in the page).
const BEST_KEY = 'codelab.taskBest.v1'
const DEMO_CLASSMATES = [23, 26, 31, 38, 44, 52]

/** Keeps the student's best in this browser and compares it with the demo class. `steps` is the result of the answer that just passed. */
export async function getTaskStat({ lesson, task, steps, value, challenge }) {
  if (challenge) return demoChallengeStat({ lesson, task, value, challenge })
  const key = `${lesson.id}/${task.id}`
  const all = readAll(BEST_KEY)
  const old = Number.isInteger(all[key]) ? all[key] : null
  const best = Number.isInteger(steps) && steps > 0 ? Math.min(old ?? Infinity, steps) : old
  if (best !== old) writeAll(BEST_KEY, { ...all, [key]: best })
  return { available: true, inClass: true, demo: true, metric: 'steps', ...classStat(best, DEMO_CLASSMATES) }
}

// A challenge scores a decimal (a time) and may be "bigger is better". The demo class is made up around the student's first result.
const CHALLENGE_KEY = 'codelab.challengeBest.v1'
const DEMO_SPREAD = [0.82, 0.94, 1.08, 1.25, 1.5]
function demoChallengeStat({ lesson, task, value, challenge }) {
  const key = `${lesson.id}/${task.id}`
  const lower = (challenge.better ?? 'lower') === 'lower'
  const all = readAll(CHALLENGE_KEY)
  const old = all[key]
  let mine = typeof value === 'number' && value > 0 ? value : null
  if (old && mine !== null) mine = lower ? Math.min(old.best, mine) : Math.max(old.best, mine)
  else if (old) mine = old.best
  const anchor = old?.anchor ?? mine
  if (mine !== null && (!old || old.best !== mine)) writeAll(CHALLENGE_KEY, { ...all, [key]: { best: mine, anchor } })
  const classmates = anchor ? DEMO_SPREAD.map((f) => Math.round(anchor * (lower ? f : 2 - f) * 100) / 100) : []
  return Promise.resolve({ available: true, inClass: true, demo: true, metric: challenge.metric, better: challenge.better ?? 'lower', ...challengeStat(mine, classmates, lower) })
}
