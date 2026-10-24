// Small formatting helpers for dates, durations and names. Plain functions.

/** The server sends "2026-10-24 17:07:49.123456" (its own local time, no zone). */
export function parseServerDate(value) {
  if (!value) return null
  if (value instanceof Date) return value
  const d = new Date(String(value).replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1'))
  return Number.isNaN(d.getTime()) ? null : d
}

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate())

/** "just now", "5 min ago", "3 h ago", "yesterday", "4 days ago", "12 Oct". */
export function timeAgo(value, now = new Date()) {
  const d = parseServerDate(value)
  if (!d) return ''
  const seconds = Math.max(0, Math.round((now - d) / 1000))
  if (seconds < 45) return 'just now'
  if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))} min ago`
  const days = Math.round((startOfDay(now) - startOfDay(d)) / 86_400_000)
  if (days <= 0) return `${Math.floor(seconds / 3600)} h ago`
  if (days === 1) return 'yesterday'
  if (days < 7) return `${days} days ago`
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

/** Seconds -> "45 s", "3 min", "1 h 5 min". */
export function formatDuration(seconds) {
  const s = Math.max(0, Math.round(seconds ?? 0))
  if (s < 60) return `${s} s`
  const m = Math.floor(s / 60)
  if (m < 60) return m < 10 && s % 60 ? `${m} min ${s % 60} s` : `${m} min`
  const h = Math.floor(m / 60)
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`
}

/** estimated_hours -> "3 h", "45 min", "" when unknown. */
export function formatHours(hours) {
  if (!hours) return ''
  if (hours < 1) return `${Math.round(hours * 60)} min`
  return `${Number.isInteger(hours) ? hours : Math.round(hours * 10) / 10} h`
}

export const firstName = (fullName) => (fullName ?? '').trim().split(/\s+/)[0] || 'there'

export function initials(name) {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '?'
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase()
}

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** 'YYYY-MM-DD' -> "Mon" (for the weekly chart). */
export function weekdayShort(day) {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'short' })
}
