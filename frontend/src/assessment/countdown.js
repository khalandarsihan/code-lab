// Formatting and thresholds for the test countdown. Plain functions.

export const WARNING_MS = 5 * 60 * 1000
export const URGENT_MS = 60 * 1000
/** Times at which the countdown is announced to screen readers (largest first). */
export const MILESTONES = [10 * 60 * 1000, 5 * 60 * 1000, 60 * 1000]

/** 1:05:09 above an hour, 4:07 below it, 0:00 when over. Digits are plain; formatting for the language is done by the caller. */
export function clockParts(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000))
  return { hours: Math.floor(total / 3600), minutes: Math.floor((total % 3600) / 60), seconds: total % 60 }
}

export function formatClock(ms) {
  const { hours, minutes, seconds } = clockParts(ms)
  const ss = String(seconds).padStart(2, '0')
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${ss}` : `${minutes}:${ss}`
}

/** 'over' | 'urgent' (last minute) | 'warning' (last five minutes) | 'normal' */
export function urgency(ms) {
  if (ms <= 0) return 'over'
  if (ms <= URGENT_MS) return 'urgent'
  if (ms <= WARNING_MS) return 'warning'
  return 'normal'
}

/** The milestone that was crossed between two readings of the remaining time, or null. */
export function crossedMilestone(previousMs, currentMs) {
  if (previousMs == null) return null
  return MILESTONES.filter((m) => previousMs > m && currentMs <= m).pop() ?? null
}

/** A rough "starts in" text split into a unit and an amount, for the home page. */
export function coarseDuration(ms) {
  const seconds = Math.max(0, Math.round(ms / 1000))
  if (seconds < 60) return { unit: 'second', amount: seconds }
  if (seconds < 3600) return { unit: 'minute', amount: Math.round(seconds / 60) }
  if (seconds < 86400) return { unit: 'hour', amount: Math.round(seconds / 3600) }
  return { unit: 'day', amount: Math.round(seconds / 86400) }
}
