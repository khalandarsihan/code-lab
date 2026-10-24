import test from 'node:test'
import assert from 'node:assert/strict'
import { createAttemptQueue } from '../../src/adapters/frappe/attemptQueue.js'
import { messageFrom } from '../../src/adapters/frappe/api.js'

class MemoryStorage {
  data = {}
  getItem(k) { return k in this.data ? this.data[k] : null }
  setItem(k, v) { this.data[k] = String(v) }
}
const err = (kind, message = kind) => Object.assign(new Error(message), { kind })
const payload = (id) => ({ client_id: id, lesson_id: 'l', task_id: 't' })

/** A queue with a fake clock: timers are collected and fired by hand. */
function make({ send, user = 'ann', storage = new MemoryStorage() } = {}) {
  const timers = []
  let current = user
  const queue = createAttemptQueue({
    storage,
    send,
    getUser: () => current,
    setTimer: (fn, ms) => (timers.push({ fn, ms }), timers.length),
    clearTimer: () => {},
  })
  return { queue, storage, timers, setUser: (u) => (current = u) }
}

test('a successful send resolves with the server answer and leaves nothing queued', async () => {
  const { queue, storage } = make({ send: async (p) => ({ ok: p.client_id }) })
  assert.deepEqual(await queue.enqueue('ann', payload('a1')), { ok: 'a1' })
  assert.equal(queue.pending(), 0)
  assert.equal(queue.getState().status, 'saved')
  assert.deepEqual(JSON.parse(storage.data['codelab.attemptQueue.v1']), [])
})

test('the attempt is on disk before the network is tried', async () => {
  let seen
  const storage = new MemoryStorage()
  const { queue } = make({
    storage,
    send: async () => {
      seen = JSON.parse(storage.data['codelab.attemptQueue.v1'])
      return {}
    },
  })
  await queue.enqueue('ann', payload('a1'))
  assert.equal(seen.length, 1)
  assert.equal(seen[0].payload.client_id, 'a1')
})

test('offline: the attempt stays queued, a retry is scheduled, and it is sent later', async () => {
  let online = false
  const sent = []
  const { queue, timers, storage } = make({
    send: async (p) => {
      if (!online) throw err('network', 'offline')
      sent.push(p.client_id)
      return { ok: true }
    },
  })
  assert.deepEqual(await queue.enqueue('ann', payload('a1')), { queued: true })
  assert.equal(queue.getState().status, 'queued')
  assert.equal(queue.pending(), 1)
  assert.equal(timers.length, 1)
  assert.equal(JSON.parse(storage.data['codelab.attemptQueue.v1']).length, 1)

  online = true
  await timers[0].fn()
  await queue.flush()
  assert.deepEqual(sent, ['a1'])
  assert.equal(queue.pending(), 0)
  assert.equal(queue.getState().status, 'saved')
})

test('retry delays grow and are capped', async () => {
  const { queue, timers } = make({ send: async () => { throw err('retry') } })
  await queue.enqueue('ann', payload('a1'))
  for (let i = 0; i < 8; i++) {
    const t = timers[timers.length - 1]
    await t.fn()
    await queue.flush()
  }
  const delays = timers.map((t) => t.ms)
  assert.equal(delays[0], 2000)
  assert.equal(delays[1], 4000)
  assert.equal(Math.max(...delays), 60000)
})

test('a queue left in storage by an earlier visit is picked up and sent in order', async () => {
  const storage = new MemoryStorage()
  storage.setItem('codelab.attemptQueue.v1', JSON.stringify([{ user: 'ann', payload: payload('old1') }, { user: 'ann', payload: payload('old2') }]))
  const sent = []
  const { queue } = make({ storage, send: async (p) => (sent.push(p.client_id), {}) })
  assert.equal(queue.pending(), 2)
  await queue.flush()
  assert.deepEqual(sent, ['old1', 'old2'])
})

test('order is kept: a failure stops the line instead of skipping ahead', async () => {
  const sent = []
  let fail = true
  const { queue, timers } = make({
    send: async (p) => {
      if (fail && p.client_id === 'a1') throw err('network')
      sent.push(p.client_id)
      return {}
    },
  })
  await queue.enqueue('ann', payload('a1'))
  await queue.enqueue('ann', payload('a2'))
  assert.deepEqual(sent, [])
  assert.equal(queue.pending(), 2)
  fail = false
  await timers[0].fn()
  await queue.flush()
  assert.deepEqual(sent, ['a1', 'a2'])
})

test('a permanent refusal drops that attempt, reports it, and carries on', async () => {
  const sent = []
  const { queue } = make({
    send: async (p) => {
      if (p.client_id === 'bad') throw err('permanent', 'Lesson not found')
      sent.push(p.client_id)
      return {}
    },
  })
  await queue.enqueue('ann', payload('bad'))
  assert.equal(queue.getState().status, 'error')
  assert.equal(queue.getState().message, 'Lesson not found')
  assert.equal(queue.pending(), 0)
  await queue.enqueue('ann', payload('good'))
  assert.deepEqual(sent, ['good'])
})

test('auth failure keeps the attempt and does not spin on a timer', async () => {
  const { queue, timers } = make({ send: async () => { throw err('auth') } })
  assert.deepEqual(await queue.enqueue('ann', payload('a1')), { queued: true })
  assert.equal(queue.pending(), 1)
  assert.equal(timers.length, 0)
})

test("one user's queued attempts are never sent under another user's session", async () => {
  const sent = []
  const { queue, setUser } = make({ send: async (p) => (sent.push(p.client_id), {}) , user: 'bob' })
  await queue.enqueue('ann', payload('ann1')) // ann pressed Check, then bob logged in on the same computer
  assert.deepEqual(sent, [])
  assert.equal(queue.pending(), 1)
  setUser('ann')
  await queue.flush()
  assert.deepEqual(sent, ['ann1'])
})

test('broken or hostile storage content is ignored', () => {
  for (const bad of ['{nope', '"x"', '[1,2]', '[{"user":"a"}]', 'null']) {
    const storage = new MemoryStorage()
    storage.setItem('codelab.attemptQueue.v1', bad)
    assert.equal(make({ storage, send: async () => ({}) }).queue.pending(), 0, bad)
  }
})

test('the same client_id is what gets re-sent on retry (so the server can de-duplicate)', async () => {
  const ids = []
  let calls = 0
  const { queue, timers } = make({
    send: async (p) => {
      ids.push(p.client_id)
      if (++calls === 1) throw err('network')
      return {}
    },
  })
  await queue.enqueue('ann', payload('same'))
  await timers[0].fn()
  await queue.flush()
  assert.deepEqual(ids, ['same', 'same'])
})

test('messageFrom reads Frappe error payloads', () => {
  const server = JSON.stringify([JSON.stringify({ message: 'Try the task first <b>please</b>' })])
  assert.equal(messageFrom({ _server_messages: server }, 'x'), 'Try the task first please')
  assert.equal(messageFrom({ exception: 'frappe.exceptions.PermissionError: Nope' }, 'x'), 'Nope')
  assert.equal(messageFrom(null, 'fallback'), 'fallback')
})
