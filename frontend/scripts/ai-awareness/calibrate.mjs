// Helpers that pick canonical solutions for the teaching tasks: the author writes a goal, the script finds a set of examples that meets it.
import { accuracy, fitKnn, predictKnn, rowsOf } from '../../src/tasks/checkers/ml/index.js'

/** Hidden-test correct count for a taught set ({ rowId: label }). */
export function correctOn(ds, classes, model, taught, split = 'hidden_test') {
  const pool = new Map(rowsOf(ds, 'train').map((r) => [r.id, r]))
  const examples = Object.entries(taught).map(([id, y]) => ({ id, x: pool.get(id).x, y }))
  const m = fitKnn(ds.features, examples, { ...model, labelOrder: classes })
  const rows = rowsOf(ds, split)
  return rows.filter((r) => predictKnn(m, r.x).label === r.y).length
}

/**
 * Teaches by greed: one best example per class first (so every group has something), then the example that helps the hidden accuracy most,
 * until `budget` examples are taught. Ties go to the earlier row of the pool, and then to the practice items, so the answer is stable.
 */
export function greedyTaught(ds, classes, model, budget) {
  const pool = rowsOf(ds, 'train')
  const taught = {}
  const score = (candidate) => {
    const next = { ...taught, [candidate.id]: candidate.y }
    return [correctOn(ds, classes, model, next), ds.splits.test ? correctOn(ds, classes, model, next, 'test') : 0]
  }
  const best = (rows) => {
    let top = null
    for (const r of rows) {
      const s = score(r)
      if (!top || s[0] > top.s[0] || (s[0] === top.s[0] && s[1] > top.s[1])) top = { r, s }
    }
    return top.r
  }
  for (const c of classes) {
    if (Object.keys(taught).length >= budget) break
    const pick = best(pool.filter((r) => r.y === c && !taught[r.id]))
    taught[pick.id] = pick.y
  }
  while (Object.keys(taught).length < budget) {
    const pick = best(pool.filter((r) => !taught[r.id]))
    taught[pick.id] = pick.y
  }
  return taught
}

/** Hidden accuracy (0 to 1) of a taught set. */
export function hiddenAccuracy(ds, classes, model, taught) {
  return correctOn(ds, classes, model, taught) / ds.splits.hidden_test.length
}

/** Spread a share of the pool evenly over the classes in pool order: a "typical" teaching that is not tuned to the hidden items. */
export function evenTaught(ds, classes, perClass) {
  const taught = {}
  for (const c of classes) rowsOf(ds, 'train').filter((r) => r.y === c).slice(0, perClass).forEach((r) => { taught[r.id] = r.y })
  return taught
}

export { accuracy }
