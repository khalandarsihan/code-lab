// The server's clock, as seen from this browser. The countdown must follow the SERVER, never the
// computer's clock: a child who sets their clock back must not get more time.
//
// Every test API answer carries `server_time_ms`. We note it together with the (monotonic) moment the
// request was sent and the answer arrived, assume the answer was made halfway between, and keep the
// sample with the shortest round trip (the most precise one). From then on "now" is that server time
// plus the time that passed on the monotonic clock `performance.now()`, which the user cannot change.

export function createServerClock({ mono = () => globalThis.performance.now(), keep = 8 } = {}) {
  let samples = []
  let best = null

  const pick = () => samples.reduce((a, b) => (b.rtt <= a.rtt ? b : a))

  return {
    /** serverMs: the server's time in the answer; sentMono/receivedMono: performance.now() before and after the request. */
    observe(serverMs, sentMono, receivedMono) {
      if (!Number.isFinite(serverMs)) return
      const rtt = Math.max(0, receivedMono - sentMono)
      samples = [...samples.slice(-(keep - 1)), { serverMs, at: (sentMono + receivedMono) / 2, rtt }]
      best = pick()
    },
    get synced() {
      return best !== null
    },
    /** The server's current time in ms. Before the first sample it is the local time (and `synced` is false). */
    nowMs() {
      return best ? best.serverMs + (mono() - best.at) : Date.now()
    },
    remainingMs(deadlineMs) {
      return deadlineMs - this.nowMs()
    },
    /** Estimated error of nowMs() in ms (half the shortest round trip). */
    get uncertaintyMs() {
      return best ? best.rtt / 2 : Infinity
    },
    reset() {
      samples = []
      best = null
    },
  }
}

/** The one clock the app uses. */
export const serverClock = createServerClock()
