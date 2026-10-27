// k-nearest-neighbours: a new item gets the most common label among the k taught examples that are closest to it.
//
//   const model = fitKnn(features, examples, { k: 3, distance: 'euclidean', scale: 'minmax', labelOrder })
//   predictKnn(model, x) -> { label, neighbours: [{ index, id, label, distance }], votes: { label: count }, tie }
//
//   features   the dataset's feature list ({ name, kind: "numeric"|"categorical", min?, max? })
//   examples   [{ id?, x: { feature: value }, y: label }]  (what the student taught)
//   distance   "euclidean" (square root of the sum of squared differences) or "manhattan" (sum of absolute differences)
//   scale      "none", "minmax" (a numeric feature becomes (v - min) / (max - min), using the feature's own min and max, or the examples' range
//              when it has none) or "zscore" ((v - mean) / standard deviation of the examples)
//   A categorical feature adds 0 when two items have the same value and 1 when they differ (after scaling nothing).
//
// Ties between labels are settled by (1) the smaller sum of distances among the voters, then (2) the order in `labelOrder`, so the same
// input always gives the same answer. With no examples there is no prediction (`label` is null). Pure and deterministic; no randomness.
import { LIMITS, isNum, need } from './limits.js'

export const DISTANCES = ['euclidean', 'manhattan']
export const SCALES = ['none', 'minmax', 'zscore']

export function fitKnn(features, examples, options = {}) {
  need(Array.isArray(features) && features.length >= 1 && features.length <= LIMITS.features, 'features must be a list')
  need(Array.isArray(examples) && examples.length <= LIMITS.examples, `at most ${LIMITS.examples} examples`)
  const k = options.k ?? 3
  const distance = options.distance ?? 'euclidean'
  const scale = options.scale ?? 'minmax'
  need(Number.isInteger(k) && k >= 1 && k <= LIMITS.k, `k must be a whole number from 1 to ${LIMITS.k}`)
  need(DISTANCES.includes(distance), `distance must be one of ${DISTANCES.join(', ')}`)
  need(SCALES.includes(scale), `scale must be one of ${SCALES.join(', ')}`)
  for (const e of examples) {
    need(e && typeof e === 'object' && e.x && typeof e.x === 'object' && typeof e.y === 'string', 'an example needs x and y')
    for (const f of features) need(f.kind !== 'numeric' || isNum(e.x[f.name]), `example: ${f.name} must be a number`)
  }
  // how each numeric feature is scaled: [offset, divisor]
  const scaling = features.map((f) => {
    if (f.kind !== 'numeric' || scale === 'none') return [0, 1]
    const values = examples.map((e) => e.x[f.name])
    if (scale === 'minmax') {
      const lo = isNum(f.min) ? f.min : Math.min(...values)
      const hi = isNum(f.max) ? f.max : Math.max(...values)
      return [lo, hi > lo ? hi - lo : 1]
    }
    const mean = values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0
    const sd = values.length ? Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length) : 0
    return [mean, sd > 0 ? sd : 1]
  })
  const model = { features, examples, k, distance, scale, scaling, labelOrder: options.labelOrder ?? [] }
  model.points = examples.map((e) => pointOf(model, e.x))
  return model
}

/** An item as numbers: scaled values for numeric features, the raw category for categorical ones. */
function pointOf(model, x) {
  return model.features.map((f, i) => (f.kind === 'numeric' ? (x[f.name] - model.scaling[i][0]) / model.scaling[i][1] : x[f.name]))
}

/** Distance between two points made by pointOf. */
function between(model, a, b) {
  let sum = 0
  for (let i = 0; i < model.features.length; i++) {
    const d = model.features[i].kind === 'numeric' ? a[i] - b[i] : a[i] === b[i] ? 0 : 1
    sum += model.distance === 'euclidean' ? d * d : Math.abs(d)
  }
  return model.distance === 'euclidean' ? Math.sqrt(sum) : sum
}

export function predictKnn(model, x) {
  need(x && typeof x === 'object', 'predict needs the features of an item')
  for (const f of model.features) need(f.kind !== 'numeric' || isNum(x[f.name]), `${f.name} must be a number`)
  if (model.examples.length === 0) return { label: null, neighbours: [], votes: {}, tie: false }
  const point = pointOf(model, x)
  const all = model.points.map((p, index) => ({ index, id: model.examples[index].id ?? null, label: model.examples[index].y, distance: between(model, point, p) }))
  all.sort((a, b) => a.distance - b.distance || a.index - b.index)
  const neighbours = all.slice(0, Math.min(model.k, all.length))
  const votes = {}
  const spread = {}
  for (const n of neighbours) {
    votes[n.label] = (votes[n.label] ?? 0) + 1
    spread[n.label] = (spread[n.label] ?? 0) + n.distance
  }
  const rank = (l) => (model.labelOrder.includes(l) ? model.labelOrder.indexOf(l) : model.labelOrder.length)
  const names = Object.keys(votes).sort((a, b) => votes[b] - votes[a] || spread[a] - spread[b] || rank(a) - rank(b) || (a < b ? -1 : 1))
  const tie = names.length > 1 && votes[names[0]] === votes[names[1]]
  return { label: names[0], neighbours, votes, tie }
}

/** Predicts a list of items: [{ x }] -> [prediction]. */
export function predictAllKnn(model, items) {
  need(Array.isArray(items) && items.length <= LIMITS.queries, `at most ${LIMITS.queries} items`)
  return items.map((it) => predictKnn(model, it.x))
}
