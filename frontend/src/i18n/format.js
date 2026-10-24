// Dates, times and numbers in the language the person reads, always through Intl.
//   English  -> en-GB (24 Oct 2026, 17:05): what the app has always shown
//   Arabic   -> ar with Western digits (0-9) and the Gregorian calendar. Digits are Western on purpose: they match code,
//               SQL results and numbers typed into forms. To use Arabic-Indic digits (٠-٩) change ARABIC_LOCALE to 'ar'.
import i18n from './index.js'

export const ARABIC_LOCALE = 'ar-u-nu-latn-ca-gregory'
export const localeFor = (language) => (language === 'ar' ? ARABIC_LOCALE : 'en-GB')
const locale = () => localeFor(i18n.language || 'en')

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

/** Short day name for a 'YYYY-MM-DD' (the weekly chart). */
export function weekdayShort(day) {
  const [y, m, d] = day.split('-').map(Number)
  return new Intl.DateTimeFormat(locale(), { weekday: 'short' }).format(new Date(y, m - 1, d))
}

export const formatDayMonth = (value) => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short' }).format(asDate(value))
