// Small formatting helpers for dates, durations and names. Plain functions.
// Text comes from the locale files: pass the `t` of react-i18next to get the active language (English by default).
import { formatDayMonth, weekdayShort } from '../i18n/format.js'
import { plainT } from '../i18n/plain.js'

export { weekdayShort }

/** The server sends "2026-10-24 17:07:49.123456" (its own local time, no zone). */
export function parseServerDate(value) {
  if (!value) return null
  if (value instanceof Date) return value
  const d = new Date(String(value).replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1'))
  return Number.isNaN(d.getTime()) ? null : d
}

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate())

/** "just now", "5 min ago", "3 h ago", "yesterday", "4 days ago", "12 Oct". */
export function timeAgo(value, now = new Date(), t = plainT) {
  const d = parseServerDate(value)
  if (!d) return ''
  const seconds = Math.max(0, Math.round((now - d) / 1000))
  if (seconds < 45) return t('time.justNow')
  if (seconds < 3600) return t('time.minutesAgo', { count: Math.max(1, Math.round(seconds / 60)) })
  const days = Math.round((startOfDay(now) - startOfDay(d)) / 86_400_000)
  if (days <= 0) return t('time.hoursAgo', { count: Math.floor(seconds / 3600) })
  if (days === 1) return t('time.yesterday')
  if (days < 7) return t('time.daysAgo', { count: days })
  return formatDayMonth(d)
}

/** Seconds -> "45 s", "3 min", "1 h 5 min". */
export function formatDuration(seconds, t = plainT) {
  const s = Math.max(0, Math.round(seconds ?? 0))
  if (s < 60) return t('duration.s', { s })
  const m = Math.floor(s / 60)
  if (m < 60) return m < 10 && s % 60 ? t('duration.minS', { m, s: s % 60 }) : t('duration.min', { m })
  const h = Math.floor(m / 60)
  return m % 60 ? t('duration.hMin', { h, m: m % 60 }) : t('duration.h', { h })
}

/** estimated_hours -> "3 h", "45 min", "" when unknown. */
export function formatHours(hours, t = plainT) {
  if (!hours) return ''
  if (hours < 1) return t('duration.min', { m: Math.round(hours * 60) })
  return t('duration.h', { h: Number.isInteger(hours) ? hours : Math.round(hours * 10) / 10 })
}

export const firstName = (fullName, fallback = 'there') => (fullName ?? '').trim().split(/\s+/)[0] || fallback

export function initials(name) {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '?'
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase()
}

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
