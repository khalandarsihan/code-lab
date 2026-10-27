// ai_check: can we trust this AI answer? The page shows an INVENTED example answer, labelled "Example answer from an AI helper (made up for
// this lesson)", split into claims. The student marks each claim as correct, incorrect or cannot tell, then chooses how they would check it.
// Nothing here is a real AI answer, a real person's words, or a live service.
//
//   spec:   { prompt?, asked: "the question the AI helper was asked", claims: [{ id, text, verdict: "correct"|"incorrect"|"unknown", reason }],
//             how: { question, options[], correct[], explanation, shuffle? } }
//   answer: { verdicts: { "<claim id>": "correct"|"incorrect"|"unknown" }, how: { selected: [option positions] } }
//
// The "how would you check it" step uses the quiz checker (mcq.js). A claim's reason is shown after Check only for claims the student got
// right, so the reasons of the others do not give the answer away.
import * as mcq from './mcq.js'
import { ID, isNonEmptyText, isObject, isText, onlyKeys, result, unique } from './util.js'

export const FIELDS = ['prompt', 'asked', 'claims', 'how']
export const VERDICTS = ['correct', 'incorrect', 'unknown']

export const emptyAnswer = () => ({ verdicts: {}, how: { selected: [] } })
export const hasAnswer = (_spec, answer) => isObject(answer) && (Object.keys(answer.verdicts ?? {}).length > 0 || (answer.how?.selected ?? []).length > 0)

export function check(spec, answer) {
  const given = isObject(answer?.verdicts) ? answer.verdicts : {}
  const claims = spec.claims.map((c, index) => {
    const v = Object.hasOwn(given, c.id) ? given[c.id] : null
    const ok = v === c.verdict
    return { id: c.id, index, answered: VERDICTS.includes(v), ok, ...(ok ? { reason: c.reason } : {}) }
  })
  const how = mcq.check(spec.how, { selected: answer?.how?.selected })
  const right = claims.filter((c) => c.ok).length + (how.passed ? 1 : 0)
  const total = claims.length + 1
  const answered = Object.values(claims).filter((c) => c.answered).length
  return result(claims.every((c) => c.ok) && how.passed, right / total, {
    claims,
    answered,
    how: { ok: how.passed, answered: how.details.answered, explanation: how.details.answered ? how.details.explanation : '' },
  })
}

/** The example answer and the question about checking it, without any verdict, reason or explanation. */
export function publicSpec(spec) {
  return {
    prompt: spec.prompt ?? '',
    asked: spec.asked,
    claims: spec.claims.map((c) => ({ id: c.id, text: c.text })),
    how: mcq.publicSpec(spec.how),
  }
}

export const secretTexts = (spec) => [...spec.claims.map((c) => c.reason), spec.how.explanation]

export function validateSpec(spec, solution) {
  const problems = []
  if (!isObject(spec)) return ['spec must be an object']
  onlyKeys(spec, FIELDS, 'spec', problems)
  if (spec.prompt !== undefined && !isText(spec.prompt)) problems.push('spec.prompt must be text')
  if (!isNonEmptyText(spec.asked)) problems.push('spec.asked is required (the question the AI helper was asked)')
  const claims = spec.claims
  if (!Array.isArray(claims) || claims.length < 3 || claims.length > 8) problems.push('spec.claims must be a list of 3 to 8 claims')
  else {
    for (const c of claims) {
      if (!isObject(c) || !(typeof c.id === 'string' && ID.test(c.id)) || !isNonEmptyText(c.text) || !VERDICTS.includes(c.verdict) || !isNonEmptyText(c.reason)) { problems.push('every claim needs an id, text, a verdict (correct, incorrect or unknown) and a reason'); continue }
      onlyKeys(c, ['id', 'text', 'verdict', 'reason'], 'spec.claims', problems)
    }
    if (!unique(claims.map((c) => c?.id))) problems.push('spec.claims has a repeated id')
    if (!unique(claims.map((c) => String(c?.text).trim().toLowerCase()))) problems.push('spec.claims has a repeated claim')
    if (new Set(claims.map((c) => c?.verdict)).size < 2) problems.push('spec.claims must not all have the same verdict')
    if (!claims.some((c) => c?.verdict !== 'correct')) problems.push('spec.claims needs at least one claim that is not correct (a planted error or a claim nobody can check)')
  }
  if (!isObject(spec.how)) problems.push('spec.how is required (the quiz question about how to check)')
  else problems.push(...mcq.validateSpec(spec.how).map((p) => p.replace('spec.', 'spec.how.')))
  if (!isObject(solution) || !isObject(solution.verdicts) || !isObject(solution.how)) problems.push('the solution must be { verdicts, how: { selected } }')
  return problems
}

