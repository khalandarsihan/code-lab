// ml_intent: a school-help chatbot, rules versus learning.
//   Part A  the student writes KEYWORD RULES in a table (a keyword -> an intent).
//   Part B  the student gives EXAMPLE PHRASES for each intent and a TF-IDF matcher learns from them.
// Both are tested on hidden phrases the student never sees, and shown side by side on practice phrases.
//
//   spec:   { prompt?, parts?: ["rules", "learn"], intents: [{ id, name, reply }], fallback?, practice: [{ text, intent }],
//             hiddenPhrases: [{ text, intent }], starter?: { rules, examples }, limits?: { maxRules, maxPhrasesPerIntent },
//             goals: { rulesAccuracy?, learnAccuracy?, learnBeatsRules?, minRules?, minPhrasesPerIntent? } }
//   answer: { rules: [{ keyword, intent }], examples: { "<intent id>": ["phrase", ...] } }
//
//   goals   rulesAccuracy / learnAccuracy  accuracy on the hidden phrases (0 to 1) at or above this
//           learnBeatsRules  the learning matcher is more accurate than the rules on the hidden phrases (by at least one phrase)
//           minRules / minPhrasesPerIntent  the student has written at least this much (public)
import { LIMITS, accuracy, fitIntents, matchRules, predictIntent, tokenize } from './ml/index.js'
import { ID, isObject, isText, onlyKeys, result } from './util.js'

export const FIELDS = ['prompt', 'parts', 'intents', 'fallback', 'practice', 'hiddenPhrases', 'starter', 'limits', 'goals']
const GOALS = ['rulesAccuracy', 'learnAccuracy', 'learnBeatsRules', 'minRules', 'minPhrasesPerIntent']
const PARTS = ['rules', 'learn']
export const DEFAULT_LIMITS = { maxRules: 10, maxPhrasesPerIntent: 6 }
const MIN_SLACK_ITEMS = 1
const MAX_KEYWORD = 40
const clone = (v) => JSON.parse(JSON.stringify(v))
const pct = (f) => Math.round(f * 10000) / 100

export const partsOf = (spec) => spec.parts ?? PARTS
export const limitsOf = (spec) => ({ ...DEFAULT_LIMITS, ...(spec.limits ?? {}) })
export const intentIds = (spec) => spec.intents.map((i) => i.id)

/** The rules and example phrases of an answer, cleaned (trimmed, empty ones dropped). Throws nothing; a bad shape gives empty lists plus `invalid`. */
export function cleanAnswer(spec, answer) {
  const ids = new Set(intentIds(spec))
  const lim = limitsOf(spec)
  let invalid = false
  const rules = []
  for (const r of Array.isArray(answer?.rules) ? answer.rules : []) {
    if (!isObject(r) || typeof r.keyword !== 'string') { invalid = true; continue }
    const keyword = r.keyword.trim()
    if (keyword === '' || r.intent === undefined || r.intent === '') continue // a row still being filled in
    if (keyword.length > MAX_KEYWORD || !ids.has(r.intent)) { invalid = true; continue }
    if (tokenize(keyword).length > 0) rules.push({ keyword, intent: r.intent })
  }
  const examples = Object.fromEntries([...ids].map((id) => [id, []]))
  const given = isObject(answer?.examples) ? answer.examples : {}
  for (const [id, list] of Object.entries(given)) {
    if (!ids.has(id) || !Array.isArray(list)) { invalid = true; continue }
    for (const p of list) {
      if (!isText(p) || p.length > LIMITS.phraseChars) { invalid = true; continue }
      if (p.trim() !== '' && tokenize(p).length > 0) examples[id].push(p.trim())
    }
  }
  if (rules.length > lim.maxRules || Object.values(examples).some((l) => l.length > lim.maxPhrasesPerIntent)) invalid = true
  return { rules, examples, invalid }
}

/** Predictions of both matchers for a list of phrases: [{ rules, learn }] (a label id, or null for "no answer"). */
export function runBoth(spec, cleaned, phrases) {
  const rules = cleaned.rules
  const model = fitIntents(intentIds(spec).map((id) => ({ id, phrases: cleaned.examples[id] })))
  return phrases.map((p) => ({ rules: matchRules(rules, p.text).label, learn: predictIntent(model, p.text).label }))
}

export const emptyAnswer = (spec) => ({ rules: clone(spec.starter?.rules ?? []), examples: clone(spec.starter?.examples ?? {}) })
export function hasAnswer(spec, answer) {
  if (!isObject(answer)) return false
  const c = cleanAnswer(spec, answer)
  const s = cleanAnswer(spec, spec.starter ?? {})
  return JSON.stringify([c.rules, c.examples]) !== JSON.stringify([s.rules, s.examples]) && (c.rules.length > 0 || Object.values(c.examples).some((l) => l.length > 0))
}

export function check(spec, answer) {
  const cleaned = cleanAnswer(spec, answer)
  if (cleaned.invalid) return result(false, 0, { invalid: true })
  const g = spec.goals ?? {}
  const parts = partsOf(spec)
  const hidden = spec.hiddenPhrases
  const truth = hidden.map((p) => p.intent)
  const both = runBoth(spec, cleaned, hidden)
  const rulesAcc = accuracy(truth, both.map((b) => b.rules))
  const learnAcc = accuracy(truth, both.map((b) => b.learn))
  const details = {
    rules: { count: cleaned.rules.length, accuracy: pct(rulesAcc), correct: truth.filter((y, i) => both[i].rules === y).length },
    learn: { phrases: Object.values(cleaned.examples).reduce((n, l) => n + l.length, 0), accuracy: pct(learnAcc), correct: truth.filter((y, i) => both[i].learn === y).length },
    hiddenTotal: hidden.length,
    goals: [],
  }
  const add = (rule, ok) => details.goals.push({ rule, ok })
  if (g.minRules !== undefined) add('minRules', cleaned.rules.length >= g.minRules)
  if (g.minPhrasesPerIntent !== undefined) add('minPhrasesPerIntent', intentIds(spec).every((id) => cleaned.examples[id].length >= g.minPhrasesPerIntent))
  if (g.rulesAccuracy !== undefined) add('rulesAccuracy', rulesAcc >= g.rulesAccuracy - 1e-9)
  if (g.learnAccuracy !== undefined) add('learnAccuracy', learnAcc >= g.learnAccuracy - 1e-9)
  if (g.learnBeatsRules) add('learnBeatsRules', details.learn.correct >= details.rules.correct + 1)
  void parts
  const passed = details.goals.length > 0 && details.goals.every((x) => x.ok)
  if (passed) details.reveal = Object.fromEntries(['rulesAccuracy', 'learnAccuracy'].filter((k) => g[k] !== undefined).map((k) => [k, pct(g[k])]))
  return result(passed, details.goals.length ? details.goals.filter((x) => x.ok).length / details.goals.length : 0, details)
}

// ---- what a student's page gets ---------------------------------------------------------------------------------------------
/** The intents and replies, the practice phrases (with their intents), the limits and the goals that are a budget. Never the hidden phrases or the accuracy goals. */
export function publicSpec(spec) {
  const g = spec.goals ?? {}
  return {
    prompt: spec.prompt ?? '',
    parts: [...partsOf(spec)],
    intents: clone(spec.intents),
    fallback: spec.fallback ?? '',
    practice: clone(spec.practice),
    limits: limitsOf(spec),
    starter: clone(spec.starter ?? null),
    goals: Object.fromEntries(['minRules', 'minPhrasesPerIntent', 'learnBeatsRules'].filter((k) => g[k] !== undefined).map((k) => [k, g[k]])),
    hiddenCount: spec.hiddenPhrases.length,
  }
}

export const secretTexts = (spec) => spec.hiddenPhrases.map((p) => p.text)

// ---- authoring checks -----------------------------------------------------------------------------------------------------------
const phraseList = (list, ids, where, problems) => {
  if (!Array.isArray(list) || list.length === 0 || list.length > 60) { problems.push(`${where} must be a list of 1 to 60 phrases`); return }
  const seen = new Set()
  for (const p of list) {
    if (!isObject(p) || !isText(p.text) || p.text.length > LIMITS.phraseChars || !ids.includes(p.intent)) { problems.push(`${where}: every phrase needs text (at most ${LIMITS.phraseChars} characters) and a known intent`); continue }
    onlyKeys(p, ['text', 'intent'], where, problems)
    const key = tokenize(p.text).join(' ')
    if (seen.has(key)) problems.push(`${where}: duplicate phrase "${p.text}"`)
    seen.add(key)
  }
}

export function validateSpec(spec, solution) {
  const problems = []
  if (!isObject(spec)) return ['spec must be an object']
  onlyKeys(spec, FIELDS, 'spec', problems)
  if (spec.prompt !== undefined && !isText(spec.prompt)) problems.push('spec.prompt must be text')
  if (spec.parts !== undefined && !(Array.isArray(spec.parts) && spec.parts.length >= 1 && spec.parts.every((p) => PARTS.includes(p)))) problems.push('spec.parts must list "rules" and/or "learn"')
  const intents = spec.intents
  if (!Array.isArray(intents) || intents.length < 2 || intents.length > LIMITS.intents) return [...problems, `spec.intents must be a list of 2 to ${LIMITS.intents} intents`]
  const ids = []
  for (const i of intents) {
    if (!isObject(i) || !(typeof i.id === 'string' && ID.test(i.id)) || !isText(i.name) || !isText(i.reply)) { problems.push('every intent needs an id, a name and a reply'); continue }
    onlyKeys(i, ['id', 'name', 'reply', 'ar'], 'spec.intents', problems)
    ids.push(i.id)
  }
  if (new Set(ids).size !== ids.length) problems.push('spec.intents has a repeated id')
  if (spec.fallback !== undefined && !isText(spec.fallback)) problems.push('spec.fallback must be text')
  phraseList(spec.practice, ids, 'spec.practice', problems)
  phraseList(spec.hiddenPhrases, ids, 'spec.hiddenPhrases', problems)
  if (Array.isArray(spec.practice) && Array.isArray(spec.hiddenPhrases)) {
    const practice = new Set(spec.practice.map((p) => tokenize(p.text ?? '').join(' ')))
    for (const p of spec.hiddenPhrases) if (practice.has(tokenize(p.text ?? '').join(' '))) problems.push(`spec.hiddenPhrases: "${p.text}" is also a practice phrase (the hidden test must be new)`)
  }
  if (spec.limits !== undefined) {
    if (!isObject(spec.limits)) problems.push('spec.limits must be an object')
    else {
      onlyKeys(spec.limits, Object.keys(DEFAULT_LIMITS), 'spec.limits', problems)
      for (const [k, v] of Object.entries(spec.limits)) if (!(Number.isInteger(v) && v >= 1 && v <= (k === 'maxRules' ? LIMITS.rules : 10))) problems.push(`spec.limits.${k} is out of range`)
    }
  }
  const g = spec.goals
  if (!isObject(g)) problems.push('spec.goals is required')
  else {
    onlyKeys(g, GOALS, 'spec.goals', problems)
    for (const k of ['rulesAccuracy', 'learnAccuracy']) if (g[k] !== undefined && !(typeof g[k] === 'number' && g[k] > 0 && g[k] <= 1)) problems.push(`spec.goals.${k} must be a number above 0 and at most 1`)
    for (const k of ['minRules', 'minPhrasesPerIntent']) if (g[k] !== undefined && !(Number.isInteger(g[k]) && g[k] >= 1 && g[k] <= 10)) problems.push(`spec.goals.${k} must be a whole number from 1 to 10`)
    if (g.learnBeatsRules !== undefined && typeof g.learnBeatsRules !== 'boolean') problems.push('spec.goals.learnBeatsRules must be true or false')
    if (Object.keys(g).length === 0) problems.push('spec.goals needs at least one goal')
    const parts = spec.parts ?? PARTS
    if ((g.rulesAccuracy !== undefined || g.minRules !== undefined) && !parts.includes('rules')) problems.push('the goals are about rules but the task has no "rules" part')
    if ((g.learnAccuracy !== undefined || g.minPhrasesPerIntent !== undefined) && !parts.includes('learn')) problems.push('the goals are about learning but the task has no "learn" part')
    if (g.learnBeatsRules && parts.length < 2) problems.push('learnBeatsRules needs both parts')
  }
  if (spec.starter !== undefined && !isObject(spec.starter)) problems.push('spec.starter must be { rules?, examples? }')
  if (!isObject(solution)) return [...problems, 'the solution must be { rules, examples }']
  if (problems.length === 0) problems.push(...marginProblems(spec, solution))
  return problems
}

function marginProblems(spec, solution) {
  const problems = []
  const cleaned = cleanAnswer(spec, solution)
  if (cleaned.invalid) return ['the solution has a rule or phrase that is not allowed (unknown intent, too long, or over the limits)']
  const out = check(spec, solution)
  for (const goal of out.details.goals) if (!goal.ok) problems.push(`the solution does not meet "${goal.rule}"`)
  const n = out.details.hiddenTotal
  for (const [rule, key, got] of [['rulesAccuracy', 'rules', out.details.rules.correct], ['learnAccuracy', 'learn', out.details.learn.correct]]) {
    if (spec.goals[rule] === undefined) continue
    const needed = Math.ceil(spec.goals[rule] * n - 1e-9)
    if (got < needed + MIN_SLACK_ITEMS) problems.push(`the solution's ${key} get ${got} of ${n} hidden phrases right but the goal needs ${needed}: leave at least ${MIN_SLACK_ITEMS} phrase of room`)
  }
  return problems
}
