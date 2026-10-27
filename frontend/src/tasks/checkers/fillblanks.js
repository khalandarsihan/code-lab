// fillblanks: a paragraph or small piece of pseudocode with dropdown or typed blanks.
// spec: { prompt?, code?: bool, text: "A {blank:cpu} runs ...", blanks: { cpu: { answers: ["CPU"], options?: [..], caseSensitive?: bool } } }
// answer: { blanks: { cpu: "CPU" } }
import { publicFigure, validateFlowchart } from './flowchart.js'
import { ID, isNonEmptyText, isObject, normalizeLoose, onlyKeys, result, unique } from './util.js'

export const FIELDS = ['prompt', 'code', 'text', 'blanks', 'figure']
export const TOKEN = /\{blank:([A-Za-z0-9-]+)\}/g

export const blankIds = (text) => [...String(text).matchAll(TOKEN)].map((m) => m[1])
export const emptyAnswer = () => ({ blanks: {} })
export const hasAnswer = (_spec, answer) => isObject(answer?.blanks) && Object.values(answer.blanks).some((v) => String(v ?? '').trim() !== '')

export function check(spec, answer) {
  const given = isObject(answer?.blanks) ? answer.blanks : {}
  const marks = blankIds(spec.text).map((id) => {
    const blank = spec.blanks[id]
    const cs = blank.caseSensitive === true
    const value = normalizeLoose(given[id], cs)
    return { id, correct: value !== '' && blank.answers.some((a) => normalizeLoose(a, cs) === value) }
  })
  const right = marks.filter((m) => m.correct).length
  return result(right === marks.length, right / marks.length, { blanks: marks })
}

/** Text, and per blank only the type and (for dropdowns) the options: never the accepted answers. */
export function publicSpec(spec) {
  const blanks = {}
  for (const id of blankIds(spec.text)) {
    const b = spec.blanks[id]
    blanks[id] = b.options ? { options: [...b.options] } : {}
    if (b.caseSensitive === true) blanks[id].caseSensitive = true
  }
  return { prompt: spec.prompt ?? '', code: spec.code === true, text: spec.text, blanks, ...(spec.figure ? { figure: publicFigure(spec.figure) } : {}) }
}

export function validateSpec(spec, solution) {
  const problems = []
  if (!isObject(spec)) return ['spec must be an object']
  onlyKeys(spec, FIELDS, 'spec', problems)
  if (spec.figure !== undefined) problems.push(...validateFlowchart(spec.figure, 'spec.figure'))
  if (!isNonEmptyText(spec.text)) return [...problems, 'spec.text is required']
  const ids = blankIds(spec.text)
  if (ids.length === 0) problems.push('spec.text has no {blank:id} placeholder')
  if (ids.length > 12) problems.push('too many blanks (12 at most)')
  if (!unique(ids)) problems.push('a blank id is used twice in spec.text')
  if (!isObject(spec.blanks)) return [...problems, 'spec.blanks is required']
  for (const id of Object.keys(spec.blanks)) if (!ids.includes(id)) problems.push(`blank "${id}" is not used in spec.text`)
  for (const id of ids) {
    const b = spec.blanks[id]
    const where = `blank "${id}"`
    if (!ID.test(id)) problems.push(`${where}: id must be letters, digits and dashes`)
    if (!isObject(b)) { problems.push(`${where} has no definition (missing correct answer)`); continue }
    onlyKeys(b, ['answers', 'options', 'caseSensitive'], where, problems)
    if (!Array.isArray(b.answers) || b.answers.length === 0 || !b.answers.every(isNonEmptyText)) problems.push(`${where}: answers must list one or more accepted texts (missing correct answer)`)
    if (b.caseSensitive !== undefined && typeof b.caseSensitive !== 'boolean') problems.push(`${where}: caseSensitive must be true or false`)
    if (b.options !== undefined) {
      if (!Array.isArray(b.options) || b.options.length < 2 || b.options.length > 8 || !b.options.every(isNonEmptyText) || !unique(b.options)) problems.push(`${where}: options must be 2 to 8 different texts`)
      else if (Array.isArray(b.answers) && !b.answers.some((a) => b.options.includes(a))) problems.push(`${where}: no accepted answer is among the options`)
    }
  }
  void solution
  return problems
}

export const solutionFor = (spec) => ({ blanks: Object.fromEntries(blankIds(spec.text).map((id) => [id, spec.blanks[id].answers[0]])) })
