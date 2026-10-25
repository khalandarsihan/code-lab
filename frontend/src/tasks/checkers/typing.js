// typing: type a passage; pass at a target accuracy (and an optional speed). Works for English or Arabic (RTL).
// spec: { passage, minAccuracy?: 90, minWpm?: 0, language?: "en" | "ar" }
// answer: { typed: "...", elapsedMs: 41000 }   (elapsedMs is measured by the page from the first key to the last)
import { isInt, isNonEmptyText, isObject, onlyKeys, result } from './util.js'

export const FIELDS = ['passage', 'minAccuracy', 'minWpm', 'language']
const MAX_EXTRA = 80

export const emptyAnswer = () => ({ typed: '', elapsedMs: 0 })
export const hasAnswer = (_spec, answer) => typeof answer?.typed === 'string' && answer.typed.length > 0

/** One line-ending style and Unicode NFC, so the same text typed on any computer compares equal. */
export const normalizePassage = (text) => String(text ?? '').normalize('NFC').replace(/\r\n?/g, '\n')

export function measure(spec, answer) {
  const passage = [...normalizePassage(spec.passage)]
  const typed = [...normalizePassage(typeof answer?.typed === 'string' ? answer.typed : '')].slice(0, passage.length + MAX_EXTRA)
  let correct = 0
  for (let i = 0; i < Math.min(typed.length, passage.length); i++) if (typed[i] === passage[i]) correct++
  const total = Math.max(passage.length, typed.length)
  const accuracy = total === 0 ? 0 : (100 * correct) / total
  const elapsed = Math.min(3_600_000, Math.max(1000, Number(answer?.elapsedMs) || 0))
  const wpm = typed.length === 0 ? 0 : correct / 5 / (elapsed / 60000)
  return { accuracy, wpm, completed: typed.length >= passage.length, errors: total - correct, length: passage.length }
}

export function check(spec, answer) {
  const m = measure(spec, answer)
  const minAccuracy = spec.minAccuracy ?? 90
  const minWpm = spec.minWpm ?? 0
  const passed = m.completed && m.accuracy >= minAccuracy && m.wpm >= minWpm
  const score = m.completed ? Math.min(m.accuracy / minAccuracy, 1) * (minWpm ? Math.min(m.wpm / minWpm, 1) : 1) : 0
  const round1 = (n) => Math.round(n * 10) / 10
  return result(passed, passed ? 1 : score * 0.9, { accuracy: round1(m.accuracy), wpm: round1(m.wpm), completed: m.completed, errors: m.errors, minAccuracy, minWpm })
}

export function publicSpec(spec) {
  return { passage: normalizePassage(spec.passage), minAccuracy: spec.minAccuracy ?? 90, minWpm: spec.minWpm ?? 0, language: spec.language ?? 'en' }
}

export function validateSpec(spec, solution) {
  const problems = []
  if (!isObject(spec)) return ['spec must be an object']
  onlyKeys(spec, FIELDS, 'spec', problems)
  if (!isNonEmptyText(spec.passage) || spec.passage.length > 1200) problems.push('spec.passage must be 1 to 1200 characters')
  else if (/\t/.test(spec.passage)) problems.push('spec.passage must not contain tab characters')
  if (spec.minAccuracy !== undefined && !(typeof spec.minAccuracy === 'number' && spec.minAccuracy >= 50 && spec.minAccuracy <= 100)) problems.push('spec.minAccuracy must be 50 to 100')
  if (spec.minWpm !== undefined && !(typeof spec.minWpm === 'number' && spec.minWpm >= 0 && spec.minWpm <= 120)) problems.push('spec.minWpm must be 0 to 120')
  if (spec.language !== undefined && !['en', 'ar'].includes(spec.language)) problems.push('spec.language must be "en" or "ar"')
  if (isObject(solution) && !isInt(solution.elapsedMs)) problems.push('solution.elapsedMs must be a whole number of milliseconds')
  return problems
}
