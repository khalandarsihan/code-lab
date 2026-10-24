// Dates, times and numbers in the language the person reads. Always go through these so Arabic gets
// its own digits and calendar conventions from Intl rather than from hand-made strings.
import i18n from './index.js'

const locale = () => i18n.language || 'en'

const asDate = (value) => (value instanceof Date ? value : new Date(value))

export const formatNumber = (n, options) => new Intl.NumberFormat(locale(), options).format(n ?? 0)

export const formatPercent = (n) => `${formatNumber(Math.round((n ?? 0) * 10) / 10, { maximumFractionDigits: 1 })}%`

export const formatDateTime = (value, options = { dateStyle: 'medium', timeStyle: 'short' }) =>
  value ? new Intl.DateTimeFormat(locale(), options).format(asDate(value)) : ''

export const formatDate = (value) => formatDateTime(value, { dateStyle: 'medium' })

export const formatTime = (value) => formatDateTime(value, { timeStyle: 'short' })

/** "in 2 hours", "3 minutes ago" for a moment relative to `nowMs`. */
export function formatRelative(valueMs, nowMs = Date.now()) {
  const seconds = Math.round((valueMs - nowMs) / 1000)
  const rtf = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' })
  const abs = Math.abs(seconds)
  if (abs < 60) return rtf.format(seconds, 'second')
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), 'minute')
  if (abs < 86400) return rtf.format(Math.round(seconds / 3600), 'hour')
  return rtf.format(Math.round(seconds / 86400), 'day')
}
