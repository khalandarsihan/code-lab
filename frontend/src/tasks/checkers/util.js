// Small helpers shared by the task checkers. Pure functions, no imports: this folder is also copied into the marker.

export const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
export const isText = (v) => typeof v === 'string'
export const isNonEmptyText = (v) => typeof v === 'string' && v.trim() !== ''
export const isInt = (v) => Number.isInteger(v)

/** Ids used as object keys and in answers: letters, digits and dashes only (no underscore: the API turns snake_case keys into camelCase). */
export const ID = /^[A-Za-z0-9-]{1,40}$/

/** Pushes a problem for every key of `obj` that is not in `allowed`. */
export function onlyKeys(obj, allowed, where, problems) {
  for (const key of Object.keys(obj)) if (!allowed.includes(key)) problems.push(`${where}: unknown field "${key}"`)
}

export const unique = (list) => new Set(list).size === list.length

/** Code-point order, the same in every language (the Python side sorts the same way). */
export const byCodePoint = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

export const clamp01 = (n) => Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0))
export const round2 = (n) => Math.round(n * 100) / 100

/** Text for comparing typed answers: Unicode NFC, trimmed, inner whitespace collapsed. */
export function normalizeLoose(value, caseSensitive = false) {
  const text = String(value ?? '').normalize('NFC').replace(/\s+/g, ' ').trim()
  return caseSensitive ? text : text.toLocaleLowerCase('en')
}

/** A result in the one shape every checker returns. `details` may only carry feedback that is safe after answering. */
export const result = (passed, score, details = {}) => ({ passed: Boolean(passed), score: round2(clamp01(score)), details })

/** Deterministic shuffle (mulberry32), so a page can keep an order for a session and tests can fix it. */
export function shuffled(list, seed = 1) {
  let s = (Number(seed) || 1) >>> 0
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

const REAL_TLDS = 'com|net|org|in|co|uk|io|ly|me|xyz|info|biz|app|gov|edu|us|ae|sa|om|pk|lk'
const DOMAIN_LIKE = new RegExp(`\\b[a-z0-9-]+(?:\\.[a-z0-9-]+)*\\.(?:${REAL_TLDS})\\b`, 'i')

/** True for text that looks like a real web address (a scheme, "www.", or a well-known ending such as .com). Mock content uses ".example" instead. */
export const looksLikeRealLink = (text) => /https?:\/\/|\bwww\.|\bdata:|\bjavascript:|\bftp:/i.test(String(text)) || DOMAIN_LIKE.test(String(text))

/** True for text that looks like a phone number (8 or more digits, possibly with spaces, dashes or a plus). */
export const looksLikePhoneNumber = (text) => /(?:\+|\b)\d(?:[ -]?\d){7,}\b/.test(String(text))
