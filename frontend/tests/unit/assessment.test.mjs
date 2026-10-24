import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createAnswerQueue } from '../../src/assessment/answerQueue.js'
import { clockParts, crossedMilestone, formatClock, urgency } from '../../src/assessment/countdown.js'
import { createDeadlineWatcher } from '../../src/assessment/deadline.js'
import { decodeAnswer, encodeAnswer, isAnswered, pseudoLesson, summarise } from '../../src/assessment/answers.js'
import { createServerClock } from '../../src/assessment/serverClock.js'
import { actionFor, liveState } from '../../src/assessment/states.js'

// ---- server clock -----------------------------------------------------------------------------------
test('the clock follows the server and ignores the wall clock', () => {
  let mono = 1000
  const clock = createServerClock({ mono: () => mono })
  assert.equal(clock.synced, false)
  clock.observe(5_000_000, 990, 1010) // answer made at mono 1000, server said 5,000,000
  mono = 4000
  assert.equal(clock.nowMs(), 5_003_000)
  assert.equal(clock.remainingMs(5_010_000), 7000)
})

test('the sample with the shortest round trip wins', () => {
  let mono = 0
  const clock = createServerClock({ mono: () => mono })
  clock.observe(10_000, 0, 2000) // rtt 2000, midpoint 1000 -> offset 9000
  clock.observe(10_500, 400, 600) // rtt 200, midpoint 500 -> offset 10000
  mono = 500
  assert.equal(clock.nowMs(), 10_500)
  assert.equal(clock.uncertaintyMs, 100)
})

// ---- countdown ---------------------------------------------------------------------------------------
test('countdown formatting and urgency', () => {
  assert.equal(formatClock(65_000), '1:05')
  assert.equal(formatClock(3_725_000), '1:02:05')
  assert.equal(formatClock(-5), '0:00')
  assert.deepEqual(clockParts(59_001), { hours: 0, minutes: 1, seconds: 0 })
  assert.deepEqual(['normal', 'warning', 'urgent', 'over'], [urgency(600_000), urgency(300_000), urgency(60_000), urgency(0)])
  assert.equal(crossedMilestone(301_000, 299_000), 300_000)
  assert.equal(crossedMilestone(299_000, 298_000), null)
  assert.equal(crossedMilestone(null, 1), null)
})

// ---- deadline and auto-submit (fake server time) ------------------------------------------------------
test('auto-submit fires once, at the server deadline, even if the tab was asleep', () => {
  let mono = 0
  const clock = createServerClock({ mono: () => mono })
  clock.observe(1_000_000, 0, 0)
  let tick
  let expired = 0
  const ticks = []
  const w = createDeadlineWatcher({
    clock, deadlineMs: 1_060_000, onExpire: () => expired++, onTick: (r) => ticks.push(r),
    setTimer: (fn) => ((tick = fn), 1), clearTimer: () => (tick = null),
  })
  w.start()
  assert.equal(ticks[0], 60_000)
  mono = 59_000
  tick()
  assert.equal(expired, 0)
  mono = 600_000 // the laptop slept for ten minutes
  tick()
  assert.equal(expired, 1)
  assert.equal(w.expired, true)
  assert.equal(tick, null) // stopped
  w.start()
  assert.equal(expired, 1)
})

test('changing the computer clock changes nothing', () => {
  const realNow = Date.now
  let mono = 0
  const clock = createServerClock({ mono: () => mono })
  clock.observe(2_000_000, 0, 0)
  Date.now = () => realNow() + 3_600_000 // the child sets the clock forward / back
  mono = 10_000
  assert.equal(clock.nowMs(), 2_010_000)
  Date.now = realNow
})

// ---- autosave queue ------------------------------------------------------------------------------------
function makeStorage() {
  const data = {}
  return { getItem: (k) => data[k] ?? null, setItem: (k, v) => (data[k] = v), data }
}
function makeQueue(send, storage = makeStorage(), extra = {}) {
  const timers = []
  const q = createAnswerQueue({
    storage, send, getUser: () => 'u1', setTimer: (fn) => (timers.push(fn), timers.length), clearTimer: () => {}, ...extra,
  })
  return { q, storage, timers, fire: () => timers.splice(0).forEach((f) => f()) }
}

test('only the newest answer per item is sent, after the debounce', async () => {
  const sent = []
  const { q, fire } = makeQueue(async (p) => sent.push(p))
  q.set('A', 'i1', 'a')
  q.set('A', 'i1', 'ab')
  q.set('A', 'i2', 'x')
  assert.equal(sent.length, 0)
  fire()
  await q.flush()
  assert.deepEqual(sent, [{ attempt: 'A', item: 'i1', answer: 'ab' }, { attempt: 'A', item: 'i2', answer: 'x' }])
  assert.equal(q.getState().status, 'saved')
  assert.equal(q.pending(), 0)
})

test('offline: answers stay queued (and on disk), then are sent when the network is back', async () => {
  let online = false
  const sent = []
  const { q, storage, timers } = makeQueue(async (p) => {
    if (!online) throw Object.assign(new Error('offline'), { kind: 'network' })
    sent.push(p)
  })
  await q.set('A', 'i1', 'typed offline', { immediate: true })
  assert.equal(q.getState().status, 'offline')
  assert.equal(q.pending(), 1)
  assert.deepEqual(q.pendingFor('A'), { i1: 'typed offline' })
  assert.match(storage.data['codelab.answerQueue.v1'], /typed offline/)
  assert.ok(timers.length > 0, 'a retry is scheduled')
  online = true
  await q.flush()
  assert.deepEqual(sent, [{ attempt: 'A', item: 'i1', answer: 'typed offline' }])
  assert.equal(q.getState().status, 'saved')
})

test('the queue survives a page reload (read back from storage)', async () => {
  const storage = makeStorage()
  const first = makeQueue(async () => { throw Object.assign(new Error('x'), { kind: 'network' }) }, storage)
  await first.q.set('A', 'i1', 'kept', { immediate: true })
  const sent = []
  const second = makeQueue(async (p) => sent.push(p), storage)
  assert.deepEqual(second.q.pendingFor('A'), { i1: 'kept' })
  await second.q.flush()
  assert.equal(sent.length, 1)
})

test('a 409 closes the attempt: pending answers are dropped and the page is told', async () => {
  const closed = []
  const { q } = makeQueue(async () => { throw Object.assign(new Error('over'), { kind: 'permanent', status: 409 }) }, makeStorage(), { onClosed: (a) => closed.push(a) })
  await q.set('A', 'i1', 'late', { immediate: true })
  assert.deepEqual(closed, ['A'])
  assert.equal(q.getState().status, 'closed')
  assert.equal(q.pending(), 0)
})

test('an answer changed while it was being sent is sent again, not forgotten', async () => {
  const sent = []
  let release
  let calls = 0
  const { q } = makeQueue((p) => {
    sent.push(p.answer)
    return calls++ === 0 ? new Promise((res) => (release = res)) : Promise.resolve()
  })
  const first = q.set('A', 'i1', 'one', { immediate: true })
  q.set('A', 'i1', 'two')
  release()
  await first
  assert.deepEqual(sent, ['one', 'two'])
  assert.equal(q.pending(), 0)
})

test("another user's answers are never sent", async () => {
  const sent = []
  let user = 'u1'
  const q = createAnswerQueue({ storage: makeStorage(), getUser: () => user, send: async (p) => sent.push(p), setTimer: () => 1, clearTimer: () => {} })
  q.set('A', 'i1', 'mine')
  user = 'u2'
  await q.flush()
  assert.equal(sent.length, 0)
})

// ---- answers ---------------------------------------------------------------------------------------------
const pyItem = { id: 'c', type: 'code', runtime: 'python', starter: '# start\n', task: { id: 't', tests: [] }, lessonId: 'L', replay: [] }
const webItem = { id: 'w', type: 'code', runtime: 'web', starter: { html: '<p>', css: '', js: '' }, task: { id: 't', tests: [] } }
const mcq = { id: 'm', type: 'mcq', sequence: 1 }

test('answers round-trip and "answered" ignores an untouched starter', () => {
  assert.equal(isAnswered(pyItem, '# start\n'), false)
  assert.equal(isAnswered(pyItem, 'print(1)'), true)
  assert.equal(isAnswered(mcq, ''), false)
  assert.equal(isAnswered(mcq, '0'), true)
  assert.equal(isAnswered(webItem, { html: '<p>', css: '', js: '' }), false)
  assert.deepEqual(decodeAnswer(webItem, encodeAnswer(webItem, { html: '<h1>', css: '', js: '' })), { html: '<h1>', css: '', js: '' })
  assert.deepEqual(decodeAnswer(webItem, 'garbage{'), { html: '<p>', css: '', js: '' })
  assert.equal(decodeAnswer(pyItem, ''), '# start\n')
})

test('the submit summary lists unanswered and flagged questions', () => {
  const items = [{ ...mcq, id: 'a', sequence: 1 }, { ...mcq, id: 'b', sequence: 2 }, { ...mcq, id: 'c', sequence: 3 }]
  const s = summarise(items, { a: '1', b: '', c: '' }, new Set(['b']))
  assert.deepEqual([s.answered, s.unanswered, s.flagged, s.unansweredNumbers, s.flaggedNumbers], [1, 2, 1, [2, 3], [2]])
})

test('a SQL item becomes a lesson whose earlier data changes are replayed first', () => {
  const lesson = pseudoLesson({ ...pyItem, runtime: 'sql', database: 'school', replay: ['INSERT 1'], task: { id: 't9', instruction: 'x', tests: [{ label: 'l' }] } })
  assert.equal(lesson.database, 'school')
  assert.deepEqual(lesson.tasks.map((t) => t.replay ?? t.id), ['INSERT 1', 't9'])
})

// ---- home card states -------------------------------------------------------------------------------------
test('a card changes state by itself as the server clock moves on', () => {
  const later = { id: 'T', state: 'opens_later', startMs: 1000, endMs: 5000 }
  assert.equal(liveState(later, 999), 'opens_later')
  assert.equal(liveState(later, 1000), 'open')
  assert.equal(liveState(later, 5000), 'missed')
  assert.equal(liveState({ state: 'in_progress', deadlineMs: 100 }, 101), 'submitted')
  assert.equal(liveState({ state: 'result_available' }, 1e12), 'result_available')
  assert.equal(actionFor({ id: 'T-1' }, 'open').kind, 'start')
  assert.equal(actionFor({ id: 'T-1' }, 'result_available').to, '/test/T-1/result')
})

// ---- route guard for the test pages ----------------------------------------------------------------------
import { decide } from '../../src/auth/routing.js'

test('test pages: guests go to login and come back; students and teachers are let in', () => {
  const guest = decide({ status: 'guest', pathname: '/test/TEST-00001/take' })
  assert.equal(guest.action, 'redirect')
  assert.equal(decodeURIComponent(guest.to.split('next=')[1]), '/test/TEST-00001/take')
  for (const role of ['student', 'teacher']) {
    assert.deepEqual(decide({ status: 'authed', session: { role, local: false }, pathname: '/test/TEST-00001' }), { action: 'allow' })
    assert.deepEqual(decide({ status: 'authed', session: { role, local: false }, pathname: '/test/TEST-00001/result' }), { action: 'allow' })
  }
})
