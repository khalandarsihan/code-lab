// sort: put items in order, or into named buckets.
//   order mode:   spec { prompt?, items: [text], order: [index into items, in the right sequence] }
//                 answer { order: [text, ...] }
//   bucket mode:  spec { prompt?, buckets: { "Input": [text], "Output": [text] } }
//                 answer { placement: { "<item text>": "<bucket name>" } }
import { publicFigure, validateFlowchart } from './flowchart.js'
import { byCodePoint, isInt, isNonEmptyText, isObject, onlyKeys, result, unique } from './util.js'

export const FIELDS = ['prompt', 'items', 'order', 'buckets', 'figure']
// (the public spec has mode: 'buckets' and a list of bucket names; the full spec has the buckets object)
export const isBuckets = (spec) => spec.mode === 'buckets' || isObject(spec.buckets)

export const emptyAnswer = (spec) => (isBuckets(spec) ? { placement: {} } : { order: [] })
export const hasAnswer = (spec, answer) =>
  isBuckets(spec) ? isObject(answer?.placement) && Object.keys(answer.placement).length > 0 : Array.isArray(answer?.order) && answer.order.length > 0

export function check(spec, answer) {
  if (isBuckets(spec)) {
    const placement = isObject(answer?.placement) ? answer.placement : {}
    const items = Object.entries(spec.buckets).flatMap(([bucket, list]) => list.map((item) => ({ item, bucket })))
    const marks = items.map(({ item, bucket }) => ({ item, correct: placement[item] === bucket }))
    const right = marks.filter((m) => m.correct).length
    return result(right === items.length, right / items.length, { items: marks })
  }
  const wanted = spec.order.map((i) => spec.items[i])
  const given = Array.isArray(answer?.order) ? answer.order : []
  const positions = wanted.map((text, i) => given[i] === text)
  const right = positions.filter(Boolean).length
  return result(right === wanted.length && given.length === wanted.length, right / wanted.length, { positions })
}

const figure = (spec) => (spec.figure ? { figure: publicFigure(spec.figure) } : {})

/** Items sorted by text (never in the right order); in bucket mode, only the bucket names and the items. */
export function publicSpec(spec) {
  if (isBuckets(spec)) {
    return { prompt: spec.prompt ?? '', mode: 'buckets', buckets: Object.keys(spec.buckets), items: Object.values(spec.buckets).flat().sort(byCodePoint), ...figure(spec) }
  }
  return { prompt: spec.prompt ?? '', mode: 'order', items: [...spec.items].sort(byCodePoint), ...figure(spec) }
}

export function validateSpec(spec, solution) {
  const problems = []
  if (!isObject(spec)) return ['spec must be an object']
  onlyKeys(spec, FIELDS, 'spec', problems)
  if (spec.figure !== undefined) problems.push(...validateFlowchart(spec.figure, 'spec.figure'))
  if (isBuckets(spec)) {
    if (spec.items !== undefined || spec.order !== undefined) problems.push('use either buckets, or items with order (not both)')
    const names = Object.keys(spec.buckets)
    if (names.length < 2 || names.length > 6) problems.push('spec.buckets needs 2 to 6 buckets')
    const all = []
    for (const [name, list] of Object.entries(spec.buckets)) {
      if (!isNonEmptyText(name)) problems.push('a bucket needs a name')
      if (!Array.isArray(list) || list.length === 0 || !list.every(isNonEmptyText)) problems.push(`bucket "${name}" must list one or more items`)
      else all.push(...list)
    }
    if (!unique(all)) problems.push('an item appears twice in the buckets')
    if (all.length > 24) problems.push('too many items (24 at most)')
  } else {
    const { items, order } = spec
    if (!Array.isArray(items) || items.length < 2 || items.length > 12 || !items.every(isNonEmptyText)) problems.push('spec.items must be 2 to 12 non-empty texts')
    else if (!unique(items)) problems.push('spec.items has duplicates')
    if (!Array.isArray(order)) problems.push('spec.order is missing (the correct sequence, as positions in spec.items)')
    else if (Array.isArray(items) && (order.length !== items.length || !order.every((i) => isInt(i) && i >= 0 && i < items.length) || !unique(order))) {
      problems.push('spec.order must use every position of spec.items exactly once')
    }
  }
  void solution
  return problems
}

export const solutionFor = (spec) =>
  isBuckets(spec)
    ? { placement: Object.fromEntries(Object.entries(spec.buckets).flatMap(([bucket, list]) => list.map((item) => [item, bucket]))) }
    : { order: spec.order.map((i) => spec.items[i]) }
