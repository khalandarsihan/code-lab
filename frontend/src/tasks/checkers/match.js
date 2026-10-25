// match: pair the items of two lists. spec: { prompt?, pairs: [{left, right}], distractors?: [text] }
// answer: { matches: { "<index of the left item>": "<text of the right item>" } }
import { byCodePoint, isNonEmptyText, isObject, onlyKeys, result, unique } from './util.js'

export const FIELDS = ['prompt', 'pairs', 'distractors']

export const emptyAnswer = () => ({ matches: {} })
export const hasAnswer = (_spec, answer) => isObject(answer?.matches) && Object.keys(answer.matches).length > 0

export function check(spec, answer) {
  const given = isObject(answer?.matches) ? answer.matches : {}
  const correct = spec.pairs.map((pair, i) => given[String(i)] === pair.right)
  const right = correct.filter(Boolean).length
  // Per left item only: which ones are right. The right-hand text of a wrong one is never sent back.
  return result(right === spec.pairs.length, right / spec.pairs.length, { correct })
}

/** left[] in the order of the pairs; rights[] sorted by text so the order says nothing about the pairing. */
export function publicSpec(spec) {
  const rights = [...spec.pairs.map((p) => p.right), ...(spec.distractors ?? [])].sort(byCodePoint)
  return { prompt: spec.prompt ?? '', left: spec.pairs.map((p) => p.left), rights }
}

export function validateSpec(spec, solution) {
  const problems = []
  if (!isObject(spec)) return ['spec must be an object']
  onlyKeys(spec, FIELDS, 'spec', problems)
  const pairs = spec.pairs
  if (!Array.isArray(pairs) || pairs.length < 2 || pairs.length > 10) return [...problems, 'spec.pairs must have 2 to 10 pairs']
  if (!pairs.every((p) => isObject(p) && isNonEmptyText(p.left) && isNonEmptyText(p.right))) return [...problems, 'every pair needs a left and a right text']
  pairs.forEach((p) => onlyKeys(p, ['left', 'right'], 'pair', problems))
  const extra = spec.distractors ?? []
  if (!Array.isArray(extra) || !extra.every(isNonEmptyText) || extra.length > 6) problems.push('spec.distractors must be up to 6 non-empty texts')
  if (!unique(pairs.map((p) => p.left))) problems.push('duplicate left item')
  if (!unique([...pairs.map((p) => p.right), ...(Array.isArray(extra) ? extra : [])])) problems.push('duplicate right item (rights and distractors must all differ)')
  void solution
  return problems
}

export const solutionFor = (spec) => ({ matches: Object.fromEntries(spec.pairs.map((p, i) => [String(i), p.right])) })
