// Local demo: lessons are bundled JSON that carries the full spec (task.fullSpec), so the shared checker runs right here.
import { checkTask } from '../../tasks/checkers/index.js'
import { classStat } from '../../tasks/classStat.js'
import { readAll, writeAll } from '../draftStore.js'

export async function checkTaskAnswer({ task, answer }) {
  return checkTask(task.type, task.fullSpec, answer)
}

// There are no classes in the demo, so the class leaderboard shows a made-up class (clearly labelled in the page).
const BEST_KEY = 'codelab.taskBest.v1'
const DEMO_CLASSMATES = [23, 26, 31, 38, 44, 52]

/** Keeps the student's best in this browser and compares it with the demo class. `steps` is the result of the answer that just passed. */
export async function getTaskStat({ lesson, task, steps }) {
  const key = `${lesson.id}/${task.id}`
  const all = readAll(BEST_KEY)
  const old = Number.isInteger(all[key]) ? all[key] : null
  const best = Number.isInteger(steps) && steps > 0 ? Math.min(old ?? Infinity, steps) : old
  if (best !== old) writeAll(BEST_KEY, { ...all, [key]: best })
  return { available: true, inClass: true, demo: true, metric: 'steps', ...classStat(best, DEMO_CLASSMATES) }
}
