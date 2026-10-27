// Scores for a model's predictions, and a deterministic train/test split. `truth` and `predicted` are lists of label ids of the same
// length; a prediction of null ("no answer") counts as wrong and is shown in the confusion matrix as "unknown".
import { LIMITS, need } from './limits.js'
import { makeRng } from './rng.js'

function lists(truth, predicted) {
  need(Array.isArray(truth) && Array.isArray(predicted) && truth.length === predicted.length, 'truth and predicted must be lists of the same length')
  need(truth.length <= LIMITS.queries, `at most ${LIMITS.queries} items`)
}

/** Share of items predicted correctly, 0 to 1 (0 for an empty list). */
export function accuracy(truth, predicted) {
  lists(truth, predicted)
  return truth.length === 0 ? 0 : truth.filter((y, i) => predicted[i] === y).length / truth.length
}

/** { label: { correct, total, accuracy } } for each label (accuracy is null when no item has that label). */
export function perClassAccuracy(labels, truth, predicted) {
  lists(truth, predicted)
  const out = Object.fromEntries(labels.map((l) => [l, { correct: 0, total: 0, accuracy: null }]))
  truth.forEach((y, i) => {
    if (!out[y]) return
    out[y].total++
    if (predicted[i] === y) out[y].correct++
  })
  for (const o of Object.values(out)) o.accuracy = o.total === 0 ? null : o.correct / o.total
  return out
}

/** counts[t][p] = how many items of true label labels[t] were predicted as labels[p]; unknown[t] = how many got no answer. */
export function confusionMatrix(labels, truth, predicted) {
  lists(truth, predicted)
  const at = new Map(labels.map((l, i) => [l, i]))
  const counts = labels.map(() => labels.map(() => 0))
  const unknown = labels.map(() => 0)
  truth.forEach((y, i) => {
    const t = at.get(y)
    if (t === undefined) return
    const p = at.get(predicted[i])
    if (p === undefined) unknown[t]++
    else counts[t][p]++
  })
  return { labels: [...labels], counts, unknown }
}

/** The items the model got wrong: [{ index, id, truth, predicted }] in the original order. `ids` is optional. */
export function misclassified(truth, predicted, ids = []) {
  lists(truth, predicted)
  const out = []
  truth.forEach((y, index) => {
    if (predicted[index] !== y) out.push({ index, id: ids[index] ?? null, truth: y, predicted: predicted[index] ?? null })
  })
  return out
}

/** All of the above in one object: { total, correct, accuracy, perClass, confusion, wrong }. */
export function evaluate(labels, truth, predicted, ids = []) {
  lists(truth, predicted)
  const correct = truth.filter((y, i) => predicted[i] === y).length
  return {
    total: truth.length,
    correct,
    accuracy: truth.length === 0 ? 0 : correct / truth.length,
    perClass: perClassAccuracy(labels, truth, predicted),
    confusion: confusionMatrix(labels, truth, predicted),
    wrong: misclassified(truth, predicted, ids),
  }
}

/**
 * Splits items into a train list and a test list. The same ids, fraction and seed always give the same split.
 * With `labels` (a label for each id) every class is split on its own, so each class with 2 or more items has one in the test list.
 * Both lists keep the original order of `ids`.
 */
export function splitIds(ids, { testFraction = 0.3, seed = 1, labels = null } = {}) {
  need(Array.isArray(ids) && ids.length <= LIMITS.rows, `at most ${LIMITS.rows} items`)
  need(testFraction > 0 && testFraction < 1, 'testFraction must be between 0 and 1')
  const rng = makeRng(seed)
  const groups = new Map()
  ids.forEach((id, i) => {
    const key = labels ? labels[i] : ''
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(id)
  })
  const test = new Set()
  for (const group of groups.values()) {
    const n = group.length < 2 ? 0 : Math.min(group.length - 1, Math.max(1, Math.round(group.length * testFraction)))
    for (const id of rng.shuffle(group).slice(0, n)) test.add(id)
  }
  return { train: ids.filter((id) => !test.has(id)), test: ids.filter((id) => test.has(id)) }
}
