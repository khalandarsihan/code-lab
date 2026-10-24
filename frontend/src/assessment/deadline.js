// Watches the deadline. It checks every second against the SERVER clock (not one long timeout), so a laptop
// that was asleep, or a throttled background tab, still ends the test the moment it wakes up.

export function createDeadlineWatcher({
  clock,
  deadlineMs,
  onExpire,
  onTick = () => {},
  everyMs = 1000,
  setTimer = (fn, ms) => setInterval(fn, ms),
  clearTimer = (id) => clearInterval(id),
}) {
  let expired = false
  let id = null

  function check() {
    const remaining = clock.remainingMs(deadlineMs)
    onTick(remaining)
    if (remaining <= 0 && !expired) {
      expired = true
      stop()
      onExpire()
    }
    return remaining
  }
  function start() {
    if (id != null || expired) return
    check()
    if (!expired) id = setTimer(check, everyMs)
  }
  function stop() {
    if (id != null) clearTimer(id)
    id = null
  }
  return { start, stop, check, get expired() { return expired } }
}
