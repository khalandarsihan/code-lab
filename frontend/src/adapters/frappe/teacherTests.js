// Teacher side of timed tests (codelab/assess/teacher.py). Test definitions keep their exact keys.
import { camelKeys } from '../camelKeys.js'
import { serverClock } from '../../assessment/serverClock.js'
import { get, post } from './api.js'

const now = () => globalThis.performance.now()
async function timed(call) {
  const sent = now()
  const result = await call()
  if (result && !Array.isArray(result)) serverClock.observe(result.server_time_ms, sent, now())
  return result
}

export const listTests = async (filters = {}) => camelKeys(await get('list_tests', { class_name: filters.className, status: filters.status }))
export const getTest = async (test) => camelKeys(await timed(() => get('get_test', { test })))
export const createTest = async (data) => camelKeys(await post('create_test', { data }))
export const updateTest = async (test, data) => camelKeys(await post('update_test', { test, data }))
export const publishTest = async (test) => camelKeys(await post('publish_test', { test }))
export const unpublishTest = async (test) => camelKeys(await post('unpublish_test', { test }))
export const duplicateTest = async (test) => camelKeys(await post('duplicate_test', { test }))
export const closeTest = async (test) => camelKeys(await post('close_test', { test }))
export const deleteTest = async (test) => post('delete_test', { test })
export const previewTest = async (test) => {
  const raw = await timed(() => get('preview_test', { test }))
  const session = camelKeys(raw)
  session.items.forEach((item, i) => {
    if (item.task) item.task.tests = raw.items[i].task.tests
  })
  return session
}
export const browseCourseTasks = async (course) => camelKeys(await get('browse_course_tasks', { course }))
export const getTestResults = async (test) => camelKeys(await get('get_test_results', { test }))
export const getAttemptDetail = async (attempt) => camelKeys(await get('get_attempt_detail', { attempt }))
export const overrideScore = async (answer, score, comment) => camelKeys(await post('override_score', { answer, score, comment }))
export const setAttemptComment = async (attempt, comment) => camelKeys(await post('set_attempt_comment', { attempt, comment }))
export const releaseResults = async (test, attempt) => camelKeys(await post('release_results', { test, attempt }))
export const retryMarking = async (test, attempt) => camelKeys(await post('retry_marking', { test, attempt }))
export const exportResultsCsv = async (test) => get('export_results_csv', { test })
