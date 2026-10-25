// passwordmeter: the student makes up a password in a PRACTICE meter that runs only in the page. The password text is
// never put into the answer, never stored and never sent: the answer is only which rules it satisfies.
//   spec:   { prompt?, minLength?: 12, required: ["length", "lower", ...], avoid?: ["Asha"] }
//   answer: { rules: { length: true, lower: true, ... }, passed: true }
// The server cannot see the password, so (like the typing speed) the rule results are reported by the page and trusted.
import { isInt, isNonEmptyText, isObject, onlyKeys, result } from './util.js'

export const FIELDS = ['prompt', 'minLength', 'required', 'avoid']
export const RULES = ['length', 'lower', 'upper', 'digit', 'symbol', 'notCommon', 'noRepeat', 'noPersonal']

// Letters-only forms of passwords that are in every attacker's first list. (Words only: no real passwords.)
const COMMON_WORDS = ['password', 'qwerty', 'letmein', 'iloveyou', 'admin', 'welcome', 'monkey', 'dragon', 'football', 'cricket', 'login', 'sunshine', 'princess', 'master', 'hello', 'school', 'freedom', 'whatever', 'abc', 'secret']
const COMMON_FULL = ['123456', '12345678', '123456789', '1234', '12345', '111111', '000000', '123123', 'qwerty123', 'abc123', 'passw0rd']

const hasSequence = (text) => {
  const cps = [...text.toLowerCase()].map((c) => c.codePointAt(0))
  for (let i = 0; i + 3 < cps.length; i++) {
    const step = cps[i + 1] - cps[i]
    if (Math.abs(step) === 1 && cps[i + 2] - cps[i + 1] === step && cps[i + 3] - cps[i + 2] === step) return true
  }
  return false
}

/** Which rules a password satisfies. Pure; the page calls it on every key press. */
export function evaluateRules(password, spec = {}) {
  const text = String(password ?? '')
  const lower = text.toLowerCase()
  const letters = lower.replace(/[^a-z]/g, '')
  const length = [...text].length
  return {
    length: length >= (spec.minLength ?? 12),
    lower: /\p{Ll}/u.test(text),
    upper: /\p{Lu}/u.test(text),
    digit: /\p{Nd}/u.test(text),
    symbol: /[^\p{L}\p{N}]/u.test(text),
    notCommon: length > 0 && !COMMON_FULL.includes(lower) && !COMMON_WORDS.includes(letters),
    noRepeat: length > 0 && !/(.)\1{2,}/u.test(text) && !hasSequence(text),
    noPersonal: length > 0 && !(spec.avoid ?? []).some((w) => w && lower.includes(String(w).toLowerCase())),
  }
}

/** 'weak' | 'fair' | 'strong' from the rules satisfied and the length (a long password is never "weak" for being short of a symbol). */
export function strengthOf(rules, length) {
  const met = RULES.filter((r) => rules[r]).length
  if (length === 0) return 'empty'
  if (met >= 7 || (met >= 6 && length >= 16)) return 'strong'
  if (met >= 4) return 'fair'
  return 'weak'
}

export const emptyAnswer = () => ({ rules: {}, passed: false })
export const hasAnswer = (_spec, answer) => isObject(answer?.rules) && Object.keys(answer.rules).length > 0

export function check(spec, answer) {
  const rules = isObject(answer?.rules) ? answer.rules : {}
  const marks = Object.fromEntries(spec.required.map((r) => [r, rules[r] === true]))
  const met = Object.values(marks).filter(Boolean).length
  const passed = met === spec.required.length && answer?.passed === true
  return result(passed, met / spec.required.length, { rules: marks })
}

export const publicSpec = (spec) => ({
  prompt: spec.prompt ?? '',
  minLength: spec.minLength ?? 12,
  required: [...spec.required],
  avoid: [...(spec.avoid ?? [])],
})

export function validateSpec(spec, solution) {
  const problems = []
  if (!isObject(spec)) return ['spec must be an object']
  onlyKeys(spec, FIELDS, 'spec', problems)
  if (spec.minLength !== undefined && !(isInt(spec.minLength) && spec.minLength >= 8 && spec.minLength <= 32)) problems.push('spec.minLength must be 8 to 32')
  if (!Array.isArray(spec.required) || spec.required.length === 0 || !spec.required.every((r) => RULES.includes(r))) problems.push(`spec.required must list rules from ${RULES.join(', ')} (missing required rules)`)
  else if (new Set(spec.required).size !== spec.required.length) problems.push('spec.required has a rule twice')
  if (spec.avoid !== undefined && !(Array.isArray(spec.avoid) && spec.avoid.length <= 5 && spec.avoid.every((w) => isNonEmptyText(w) && w.length <= 20))) problems.push('spec.avoid must be up to 5 short words')
  if (isObject(solution) && JSON.stringify(solution).length > 400) problems.push('the solution should only hold rule results')
  return problems
}
