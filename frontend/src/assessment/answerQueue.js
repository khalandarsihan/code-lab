// Autosave for test answers, with offline queueing.
//
// set(attempt, item, answer) remembers the newest answer for that item (older ones are replaced, so a
// slow connection never sends a pile of stale versions), writes it to localStorage at once, and sends
// it a moment later. If sending fails (offline, server busy) it stays queued and is retried with a growing
// delay. A 409 from the server means the attempt is over: the queue stops, drops that attempt's answers
// and tells the page (onClosed). Items belong to the user who typed them.
//
// state: { status: 'idle' | 'saving' | 'saved' | 'offline' | 'closed' | 'error', pending, message }

const IDLE = Object.freeze({ status: 'idle', pending: 0, message: null })

export function createAnswerQueue({
  storage,
  send,
  getUser,
  storageKey = 'codelab.answerQueue.v1',
  onClosed = () => {},
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
  debounceMs = 800,
  baseDelayMs = 2000,
  maxDelayMs = 30000,
}) {
  let items = load()
  let state = { ...IDLE, pending: items.length }
  const subs = new Set()
  let debounceTimer = null
  let retryTimer = null
  let failures = 0
  let running = null
  let version = 0

  function load() {
    try {
      const parsed = JSON.parse(storage?.getItem(storageKey))
      return Array.isArray(parsed) ? parsed.filter((i) => i?.user && i.attempt && i.item && typeof i.answer === 'string') : []
    } catch {
      return []
    }
  }
  function persist() {
    try {
      storage?.setItem(storageKey, JSON.stringify(items.map(({ v, ...rest }) => rest)))
    } catch {
      /* storage full or blocked: the queue still works while the page stays open */
    }
  }
  function set(patch) {
    state = Object.freeze({ ...state, pending: mine().length, ...patch })
    subs.forEach((fn) => fn())
  }
  const mine = () => {
    const user = getUser()
    return user ? items.filter((i) => i.user === user) : []
  }
  function scheduleRetry() {
    if (retryTimer) return
    const delay = Math.min(maxDelayMs, baseDelayMs * 2 ** failures)
    failures++
    retryTimer = setTimer(() => {
      retryTimer = null
      flush()
    }, delay)
  }

  async function run() {
    while (mine().length) {
      const next = mine()[0]
      const sentVersion = next.v
      set({ status: 'saving', message: null })
      try {
        await send({ attempt: next.attempt, item: next.item, answer: next.answer })
        // Only forget it if it was not changed while it was on its way.
        if (next.v === sentVersion) items = items.filter((i) => i !== next)
        persist()
        failures = 0
      } catch (e) {
        if (e?.status === 409) {
          items = items.filter((i) => i.attempt !== next.attempt)
          persist()
          set({ status: 'closed', message: e.message ?? null })
          onClosed(next.attempt)
          return
        }
        if (e?.kind === 'permanent') {
          items = items.filter((i) => i !== next)
          persist()
          set({ status: 'error', message: e.message ?? null })
          continue
        }
        if (e?.kind !== 'auth') scheduleRetry()
        set({ status: 'offline', message: e?.message ?? null })
        return
      }
    }
    set({ status: 'saved', message: null })
  }

  function flush() {
    if (debounceTimer) {
      clearTimer(debounceTimer)
      debounceTimer = null
    }
    running ??= run().finally(() => {
      running = null
    })
    return running
  }

  return {
    /** Remember the newest answer for an item and send it soon (or at once with { immediate: true }). */
    set(attempt, item, answer, { immediate = false } = {}) {
      const user = getUser()
      if (!user) return
      const existing = items.find((i) => i.user === user && i.attempt === attempt && i.item === item)
      if (existing) Object.assign(existing, { answer, v: ++version })
      else items.push({ user, attempt, item, answer, v: ++version })
      persist()
      set({ status: state.status === 'offline' ? 'offline' : 'saving' })
      if (immediate) return flush()
      if (debounceTimer) clearTimer(debounceTimer)
      debounceTimer = setTimer(() => {
        debounceTimer = null
        flush()
      }, debounceMs)
    },
    /** Send everything that is waiting now. Resolves when the queue is empty or sending failed. */
    flush,
    /** {item: answer} still waiting for this attempt (newer than what the server has). */
    pendingFor(attempt) {
      return Object.fromEntries(mine().filter((i) => i.attempt === attempt).map((i) => [i.item, i.answer]))
    },
    pending: () => mine().length,
    forget(attempt) {
      items = items.filter((i) => i.attempt !== attempt)
      persist()
      set({})
    },
    subscribe(fn) {
      subs.add(fn)
      return () => subs.delete(fn)
    },
    getState: () => state,
    dispose() {
      if (debounceTimer) clearTimer(debounceTimer)
      if (retryTimer) clearTimer(retryTimer)
      debounceTimer = retryTimer = null
    },
  }
}
