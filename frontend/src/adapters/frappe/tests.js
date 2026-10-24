// Timed tests from the Frappe API (codelab/assess). Student side here; teacher side is in teacherTests.js.
// Every answer carries the server's clock, which is fed to the countdown clock (assessment/serverClock.js).
import { serverClock } from '../../assessment/serverClock.js'
import { camelKeys } from '../camelKeys.js'
import { ApiError, get, post } from './api.js'

const now = () => globalThis.performance.now()

async function timed(call) {
  const sent = now()
  const result = await call()
  serverClock.observe(result?.server_time_ms, sent, now())
  return result
}

export async function getUpcomingTests() {
  const res = await timed(() => get('get_upcoming_tests'))
  return camelKeys(res.tests)
}

export async function getTestIntro(test) {
  return camelKeys(await timed(() => get('get_test_intro', { test })))
}

export async function startTest(test) {
  return camelKeys(await timed(() => post('start_test', { test })))
}

export async function getTestSession(test) {
  const raw = await timed(() => get('get_test_session', { test }))
  const session = camelKeys(raw)
  // Test definitions keep the exact keys the lesson JSON uses.
  session.items.forEach((item, i) => {
    if (item.task) item.task.tests = raw.items[i].task.tests
  })
  return session
}

export async function saveAnswer({ attempt, item, answer }) {
  return timed(() => post('save_answer', { attempt, item, answer }))
}

export async function recordFocusLost(attempt) {
  return post('record_focus_lost', { attempt })
}

export async function submitTest(attempt) {
  return camelKeys(await timed(() => post('submit_test', { attempt })))
}

export async function getTestResult(attempt) {
  return camelKeys(await timed(() => get('get_test_result', { attempt })))
}

export const testsAvailable = true
export { ApiError }
