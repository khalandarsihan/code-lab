// Progress adapter: saves and loads a student's progress.
// Default implementation uses localStorage. To use Frappe later, replace the
// functions with REST calls (see README). Keep the return shapes.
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
// getDraft/saveDraft keep the student's unsaved-to-server code in the browser only.

const KEY = 'codelab.progress.v1'
const DRAFT_KEY = 'codelab.draft.v1'

function readAll(key) {
  try {
    return JSON.parse(localStorage.getItem(key)) || {}
  } catch {
    return {}
  }
}

function writeAll(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* storage full or blocked: the app still works, progress just isn't kept */
  }
}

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

export async function getDraft(lessonId) {
  return readAll(DRAFT_KEY)[lessonId] ?? null
}

export async function saveDraft(lessonId, code) {
  const all = readAll(DRAFT_KEY)
  all[lessonId] = code
  writeAll(DRAFT_KEY, all)
}

export async function clearDraft(lessonId) {
  const all = readAll(DRAFT_KEY)
  delete all[lessonId]
  writeAll(DRAFT_KEY, all)
}
