// Progress from the Frappe API. The server is the source of truth: it derives progress from the
// attempts the app sends after every Check, so saveProgress() has nothing to do here.
// Same exports as localProgressAdapter.js.
import { ApiError, get, post } from './api.js'
import { createAttemptQueue } from './attemptQueue.js'
import { getSession } from './session.js'
import { createDraftStore } from '../draftStore.js'

const MAX_TASK_SECONDS = 4 * 60 * 60 // keep in step with MAX_TIME_SPENT_SECONDS in codelab/constants.py

// ---- progress (server -> the shapes useProgress expects) --------------------------------------
function toLessonProgress(p) {
  const tasks = {}
  let timeSpentSec = 0
  let hintsUsed = 0
  for (const [id, t] of Object.entries(p.tasks)) {
    const passed = t.status === 'Completed'
    tasks[id] = {
      status: passed ? 'passed' : 'todo',
      timeSpentSec: t.time_spent_seconds,
      hintsUsed: t.hints_used,
      completedOn: passed && t.first_passed_on ? t.first_passed_on.slice(0, 10) : null,
      solutionViewed: t.solution_viewed,
    }
    timeSpentSec += t.time_spent_seconds
    hintsUsed += t.hints_used
  }
  const done = p.status === 'Completed'
  const first = Object.values(p.tasks).map((t) => t.first_passed_on).filter(Boolean).sort().pop()
  return {
    status: done ? 'completed' : 'in_progress',
    timeSpentSec,
    hintsUsed,
    completedOn: done && first ? first.slice(0, 10) : null,
    tasks,
  }
}

export async function getProgress(lessonId) {
  start()
  const all = await get('get_my_progress')
  return all[lessonId] ? toLessonProgress(all[lessonId]) : null
}

export async function saveProgress() {
  /* nothing: attempts are the record, see recordCheck */
}

export async function listProgress() {
  start()
  const all = await get('get_my_progress')
  return Object.fromEntries(Object.entries(all).map(([id, p]) => [id, toLessonProgress(p)]))
}

// ---- drafts: unsent code stays in this browser, but per user (shared school computers) ---------
async function drafts() {
  const { user } = await getSession()
  return createDraftStore(`codelab.draft.v1:${user}`)
}
export const getDraft = async (id) => (await drafts()).getDraft(id)
export const saveDraft = async (id, code) => (await drafts()).saveDraft(id, code)
export const clearDraft = async (id) => (await drafts()).clearDraft(id)

// ---- attempts ---------------------------------------------------------------------------------
let currentUser = null
let started = false

// Nothing runs at import time (the local build bundles this file too, but never calls it).
function start() {
  if (started) return
  started = true
  getSession().then(
    (s) => {
      currentUser = s.user
      queue.flush() // anything left over from a previous visit
    },
    () => {},
  )
  globalThis.addEventListener?.('online', () => queue.flush())
  globalThis.document?.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') queue.flush()
  })
}

const queue = createAttemptQueue({
  storage: safeStorage(),
  getUser: () => currentUser,
  send: (payload) => post('save_attempt', payload),
})

function safeStorage() {
  try {
    return globalThis.localStorage
  } catch {
    return undefined
  }
}

const newId = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`

/**
 * Called after every Check. `code` is a string, or the { html, css, js } object of a web lesson.
 * Resolves with { state: 'saved', result } or { state: 'queued' } when the server could not be reached.
 */
export async function recordCheck({ lessonId, task, code, results, hintsUsed, timeSpentSec }) {
  start()
  const { user } = await getSession()
  currentUser = user
  const activity = Boolean(task.type) && task.type !== 'code' // an activity counts as one check
  const payload = {
    lesson_id: lessonId,
    task_id: task.id,
    code: typeof code === 'string' ? code : JSON.stringify(code),
    tests_passed: results.filter((r) => r.pass).length,
    tests_total: activity ? 1 : task.tests.length,
    hints_used: Math.min(hintsUsed ?? 0, task.hints?.length ?? 0),
    time_spent_seconds: Math.min(Math.max(0, Math.round(timeSpentSec ?? 0)), MAX_TASK_SECONDS),
    client_id: newId(),
  }
  const result = await queue.enqueue(user, payload)
  return result.queued ? { state: 'queued' } : { state: 'saved', result }
}

/** "Show solution": the server hands it over only after at least one saved attempt on the task. */
export async function revealSolution(lessonId, task) {
  start()
  await queue.flush() // the Check the student just pressed must be stored first
  try {
    return (await post('reveal_solution', { lesson_id: lessonId, task_id: task.id })).solution
  } catch (e) {
    if (e instanceof ApiError && queue.pending() > 0 && e.status === 403) {
      throw new ApiError('permanent', 'Your last Check has not been saved yet. Reconnect, then try again.', 403)
    }
    throw e
  }
}

export const flushPending = () => (start(), queue.flush())
export const saveState = { subscribe: queue.subscribe, getState: queue.getState }
