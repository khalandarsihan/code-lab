// Local progress adapter (VITE_BACKEND=local, the default): progress and drafts live in localStorage.
// adapters/frappe/progress.js exports the same functions.
//
//   getProgress(lessonId)        -> Promise<LessonProgress | null>
//   saveProgress(lessonId, data) -> Promise<void>
//   listProgress()               -> Promise<{ [lessonId]: LessonProgress }>
//
// LessonProgress = {
//   status: 'not_started' | 'in_progress' | 'completed',
//   timeSpentSec, hintsUsed, completedOn,
//   tasks: { [taskId]: { status: 'todo' | 'passed', timeSpentSec, hintsUsed, completedOn, solutionViewed } }
// }
//
// getDraft/saveDraft keep the student's unsent code in the browser only.
// recordCheck / revealSolution / flushPending / saveState exist for the server; here they do nothing.

import { createDraftStore, readAll, writeAll } from '../draftStore.js'

const KEY = 'codelab.progress.v1'
export const ACTIVITY_KEY = 'codelab.activity.v1'
export const STARS_KEY = 'codelab.stars.v1' // best Bronze / Silver / Gold stars of challenge tasks, { 'lesson/task': 1..3 }
const MAX_ACTIVITY = 300
const DRAFT_KEY = 'codelab.draft.v1'

export async function getProgress(lessonId) {
  return readAll(KEY)[lessonId] ?? null
}

export async function saveProgress(lessonId, data) {
  const all = readAll(KEY)
  all[lessonId] = data
  writeAll(KEY, all)
}

export async function listProgress() {
  return readAll(KEY)
}

const drafts = createDraftStore(DRAFT_KEY)
export const getDraft = drafts.getDraft
export const saveDraft = drafts.saveDraft
export const clearDraft = drafts.clearDraft

// ---- server-only features: in local mode there is nothing to send ----------------------------

/**
 * Called after every Check. Progress itself is kept by useProgress; here we only add one line to a small
 * activity log (newest last) that the home page uses for "recent results", the streak and the weekly chart.
 */
export async function recordCheck({ lessonId, task, results, timeSpentSec, challengeStars }) {
  const passed = results.filter((r) => r.pass).length
  const log = readAll(ACTIVITY_KEY)
  const list = Array.isArray(log.list) ? log.list : []
  list.push({
    lesson: lessonId,
    task: task.id,
    passed: results.length > 0 && passed === results.length,
    score: results.length ? Math.round((100 * passed) / results.length) : 0,
    seconds: Math.max(0, Math.round(timeSpentSec ?? 0)),
    t: new Date().toISOString(),
  })
  writeAll(ACTIVITY_KEY, { list: list.slice(-MAX_ACTIVITY) })
  if (Number.isInteger(challengeStars) && challengeStars >= 1 && challengeStars <= 3) {
    const stars = readAll(STARS_KEY)
    const key = `${lessonId}/${task.id}`
    if ((stars[key] ?? 0) < challengeStars) writeAll(STARS_KEY, { ...stars, [key]: challengeStars })
  }
  return { state: 'local' }
}

export const readActivity = () => {
  const log = readAll(ACTIVITY_KEY)
  return Array.isArray(log.list) ? log.list : []
}

/** The solution text for "Show solution". Local lessons carry it in the lesson JSON. */
export async function revealSolution(_lessonId, task) {
  return task.solution
}

export function flushPending() {
  return Promise.resolve()
}

export const saveState = {
  subscribe: () => () => {},
  getState: () => IDLE,
}
const IDLE = Object.freeze({ status: 'idle', pending: 0, message: null })
