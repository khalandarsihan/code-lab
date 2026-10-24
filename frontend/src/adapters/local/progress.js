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

/** Called after every Check. Local mode keeps progress in localStorage only (see useProgress). */
export async function recordCheck() {
  return { state: 'local' }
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
