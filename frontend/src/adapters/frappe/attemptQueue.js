// A write-ahead queue for Check results. An attempt is written to localStorage first, then sent;
// if the send fails (offline, server busy, session expired) it stays queued and is retried, so a
// Check result is never lost. The queue is generic: the Frappe adapter plugs in `send`.
//
// Each item: { user, payload } where payload.client_id is a random id. The server stores an attempt
// only once per (student, client_id), so a retry after a lost response is harmless.
//
// Items belong to the user who pressed Check: on a shared computer another student's session never
// sends them.
//
// State for the UI: { status: 'idle' | 'saving' | 'saved' | 'queued' | 'error', pending, message }

const IDLE = Object.freeze({ status: 'idle', pending: 0, message: null })

export function createAttemptQueue({
  storage,
  send,
  getUser,
  storageKey = 'codelab.attemptQueue.v1',
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
  baseDelayMs = 2000,
  maxDelayMs = 60000,
}) {
  let items = load()
  let state = { ...IDLE, pending: items.length }
  const subs = new Set()
  const results = new Map()
  let running = null
  let timer = null
  let failures = 0

  function load() {
    try {
      const parsed = JSON.parse(storage?.getItem(storageKey))
      return Array.isArray(parsed) ? parsed.filter((i) => i?.payload?.client_id && i.user) : []
    } catch {
      return []
    }
  }
  function persist() {
    try {
      storage?.setItem(storageKey, JSON.stringify(items))
    } catch {
      /* storage full or blocked: the queue still works for as long as the page stays open */
    }
  }
  function set(patch) {
    state = Object.freeze({ ...state, pending: items.length, ...patch })
    subs.forEach((fn) => fn())
  }
  function scheduleRetry() {
    if (timer) return
    const delay = Math.min(maxDelayMs, baseDelayMs * 2 ** failures)
    failures++
    timer = setTimer(() => {
      timer = null
      flush()
    }, delay)
  }
  function mine() {
    const user = getUser()
    return user ? items.filter((i) => i.user === user) : []
  }

  async function run() {
    if (!mine().length) return
    set({ status: 'saving', message: null })
    let refused = null
    while (mine().length) {
      const next = mine()[0]
      try {
        results.set(next.payload.client_id, await send(next.payload))
        items = items.filter((i) => i !== next)
        persist()
        failures = 0
      } catch (e) {
        if (e?.kind === 'permanent') {
          // The server refused this attempt for good (for example the lesson was unpublished). Retrying would loop.
          items = items.filter((i) => i !== next)
          persist()
          refused = e.message || 'This attempt could not be saved.'
          continue
        }
        if (e?.kind !== 'auth') scheduleRetry()
        set({ status: 'queued', message: e?.message ?? null })
        return
      }
    }
    // A refusal stays visible: it must not be overwritten by the "Saved" of the attempts that followed.
    set(refused ? { status: 'error', message: refused } : { status: 'saved', message: null })
  }

  function flush() {
    running ??= run().finally(() => {
      running = null
    })
    return running
  }

  return {
    /** Store the attempt, try to send it, and resolve with the server's answer or { queued: true }. */
    async enqueue(user, payload) {
      items.push({ user, payload })
      persist()
      set({ status: state.status === 'queued' ? 'queued' : 'saving' })
      await flush()
      // A flush that was already running may have ended before this item was added: go round again.
      if (!results.has(payload.client_id) && items.some((i) => i.payload === payload)) await flush()
      const result = results.get(payload.client_id)
      results.delete(payload.client_id)
      return result ?? { queued: true }
    },
    flush,
    pending: () => items.length,
    subscribe(fn) {
      subs.add(fn)
      return () => subs.delete(fn)
    },
    getState: () => state,
    /** For tests and for logout: stop timers. */
    dispose() {
      if (timer) clearTimer(timer)
      timer = null
    },
  }
}
