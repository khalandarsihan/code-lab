// mcq: one or several correct options. spec: { question, options[], correct[], explanation, shuffle? }
// answer: { selected: [optionIndex, ...] }   (indexes into spec.options, whatever order the page showed them in)
import { publicFigure, validateFlowchart } from './flowchart.js'
import { isInt, isNonEmptyText, isObject, onlyKeys, result, unique } from './util.js'

export const FIELDS = ['question', 'options', 'correct', 'explanation', 'shuffle', 'figure']

export const emptyAnswer = () => ({ selected: [] })
export const hasAnswer = (_spec, answer) => Array.isArray(answer?.selected) && answer.selected.length > 0

export function check(spec, answer) {
  const correct = new Set(spec.correct)
  const picked = Array.isArray(answer?.selected) ? answer.selected : []
  const chosen = [...new Set(picked.filter((i) => isInt(i) && i >= 0 && i < spec.options.length))]
  const right = chosen.filter((i) => correct.has(i)).length
  const wrong = chosen.length - right
  const passed = chosen.length > 0 && wrong === 0 && right === correct.size
  const score = chosen.length === 0 ? 0 : Math.max(0, (right - wrong) / correct.size)
  // The explanation is feedback for after Check. It does not say which option was right unless the author wrote that.
  return result(passed, score, { answered: chosen.length > 0, explanation: spec.explanation ?? '' })
}

/** What the student's page gets: no correct[] and no explanation. */
export function publicSpec(spec) {
  return { question: spec.question, options: [...spec.options], multiple: spec.correct.length > 1, shuffle: spec.shuffle !== false, ...(spec.figure ? { figure: publicFigure(spec.figure) } : {}) }
}

export function validateSpec(spec, solution) {
  const problems = []
  if (!isObject(spec)) return ['spec must be an object']
  onlyKeys(spec, FIELDS, 'spec', problems)
  if (spec.figure !== undefined) problems.push(...validateFlowchart(spec.figure, 'spec.figure'))
  if (!isNonEmptyText(spec.question)) problems.push('spec.question is required')
  const options = spec.options
  if (!Array.isArray(options) || options.length < 2 || options.length > 8 || !options.every(isNonEmptyText)) problems.push('spec.options must be 2 to 8 non-empty texts')
  else if (!unique(options.map((o) => o.trim().toLowerCase()))) problems.push('spec.options has duplicate options')
  if (!Array.isArray(spec.correct) || spec.correct.length === 0) problems.push('spec.correct must list the correct option positions (missing correct answer)')
  else if (Array.isArray(options)) {
    if (!spec.correct.every((i) => isInt(i) && i >= 0 && i < options.length)) problems.push('spec.correct has a position outside spec.options')
    else if (!unique(spec.correct)) problems.push('spec.correct has duplicates')
    else if (spec.correct.length >= options.length) problems.push('spec.correct cannot be every option')
  }
  if (!isNonEmptyText(spec.explanation)) problems.push('spec.explanation is required (it is shown after Check)')
  if (spec.shuffle !== undefined && typeof spec.shuffle !== 'boolean') problems.push('spec.shuffle must be true or false')
  void solution
  return problems
}
