// ml_classify: teach a classifier. The student puts examples from a pool into labelled groups; a k-nearest-neighbours model learns from
// exactly those examples, then predicts held-out items. The page shows the predictions for the practice items (`test` split) live; the
// task is passed on a HIDDEN test set that never leaves the server.
//
//   spec:   { prompt?, dataset, classes?: [label id], model?: { k, distance, scale }, plot?: [feature, feature], start?: { taught },
//             goals: { minAccuracy?, maxExamples?, minExamples?, minPerClass?, findWrong? }, challenge? }
//           dataset splits:  train = the pool the student teaches from · test = practice items shown live · hidden_test = the real test
//   answer: { taught: { "<pool row id>": "<label id>" }, picked?: "<row id of an item the model gets wrong>" }
//
//   goals   minAccuracy  accuracy on hidden_test (0 to 1) at or above this          maxExamples / minExamples  how many examples may be taught
//           minPerClass  every group gets at least this many                        findWrong  `picked` is a practice item the model gets wrong
//   challenge  { metric: "accuracy" | "examples", better, tiers }  Bronze / Silver / Gold on the hidden accuracy (percent) or the examples used
//
// The same function runs in the browser (local demo), in `npm run verify-lessons` and in the marker. Everything is deterministic.
import { challengeDetails, challengeProblems, publicChallenge, validateChallenge } from './challenge.js'
import { DISTANCES, HIDDEN_SPLIT, LIMITS, MlError, SCALES, accuracy, confusionMatrix, fitKnn, labelIds, perClassAccuracy, predictKnn, publicDataset, rowById, rowsOf, validateDataset } from './ml/index.js'
import { isObject, isText, onlyKeys, result } from './util.js'

export const FIELDS = ['prompt', 'dataset', 'classes', 'model', 'plot', 'start', 'goals', 'challenge']
const GOALS = ['minAccuracy', 'maxExamples', 'minExamples', 'minPerClass', 'findWrong']
export const DEFAULT_MODEL = { k: 3, distance: 'euclidean', scale: 'minmax' }
/** How many whole items of slack the canonical solution must have over a threshold, so a result does not hang on one item. */
const MIN_SLACK_ITEMS = 1
const clone = (v) => JSON.parse(JSON.stringify(v))
const pct = (f) => Math.round(f * 10000) / 100

export const modelOf = (spec) => ({ ...DEFAULT_MODEL, ...(spec.model ?? {}) })
export const classesOf = (spec) => spec.classes ?? labelIds(spec.dataset)

/** The taught examples of an answer as [{ id, x, y }], in pool order. Throws MlError for an answer that is not allowed. */
export function taughtOf(spec, answer) {
  const taught = isObject(answer?.taught) ? answer.taught : {}
  const classes = classesOf(spec)
  const pool = rowsOf(spec.dataset, 'train')
  const ids = Object.keys(taught)
  if (ids.length > LIMITS.examples) throw new MlError('too many taught examples')
  const inPool = new Set(pool.map((r) => r.id))
  for (const id of ids) if (!inPool.has(id) || !classes.includes(taught[id])) throw new MlError('a taught example is not in the pool or its group does not exist')
  return pool.filter((r) => Object.hasOwn(taught, r.id)).map((r) => ({ id: r.id, x: r.x, y: taught[r.id], truth: r.y }))
}

/** Fits the model on the taught examples. */
export function modelFor(spec, examples) {
  const m = modelOf(spec)
  return fitKnn(spec.dataset.features, examples, { ...m, labelOrder: classesOf(spec) })
}

/** Predictions for the rows of one split: [{ row, prediction }]. */
export function predictSplit(spec, model, split) {
  return rowsOf(spec.dataset, split).map((row) => ({ row, prediction: predictKnn(model, row.x) }))
}

const hasSplit = (spec, name) => Array.isArray(spec.dataset?.splits?.[name])
export const emptyAnswer = (spec) => (isObject(spec.start?.taught) ? { taught: clone(spec.start.taught) } : { taught: {} })
const sortedEntries = (o) => Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1))
/** True when the student has taught something different from the starting examples, or picked an item. */
export function hasAnswer(spec, answer) {
  if (!isObject(answer)) return false
  const taught = isObject(answer.taught) ? answer.taught : {}
  return JSON.stringify(sortedEntries(taught)) !== JSON.stringify(sortedEntries(spec.start?.taught ?? {})) || (isText(answer.picked) && answer.picked !== '')
}

export function check(spec, answer) {
  const examples = taughtOf(spec, answer)
  const classes = classesOf(spec)
  const goals = spec.goals ?? {}
  const model = modelFor(spec, examples)
  const details = { taught: examples.length, wronglyTaught: examples.filter((e) => e.y !== e.truth).length, perGroup: Object.fromEntries(classes.map((c) => [c, examples.filter((e) => e.y === c).length])), goals: [] }
  const add = (rule, ok, extra = {}) => details.goals.push({ rule, ok, ...extra })

  if (goals.minExamples !== undefined) add('minExamples', examples.length >= goals.minExamples)
  if (goals.maxExamples !== undefined) add('maxExamples', examples.length <= goals.maxExamples)
  if (goals.minPerClass !== undefined) add('minPerClass', classes.every((c) => details.perGroup[c] >= goals.minPerClass))
  if (examples.length === 0 && goals.minExamples === undefined) add('minExamples', false)

  if (hasSplit(spec, 'test')) {
    const shown = predictSplit(spec, model, 'test')
    details.practice = { total: shown.length, correct: shown.filter((s) => s.prediction.label === s.row.y).length }
    details.practice.accuracy = pct(details.practice.correct / shown.length)
  }
  let hiddenAccuracy = null
  if (hasSplit(spec, HIDDEN_SPLIT) && (goals.minAccuracy !== undefined || spec.challenge)) {
    const rows = rowsOf(spec.dataset, HIDDEN_SPLIT)
    const predicted = rows.map((r) => predictKnn(model, r.x).label)
    const truth = rows.map((r) => r.y)
    hiddenAccuracy = accuracy(truth, predicted)
    details.hidden = {
      total: rows.length,
      correct: truth.filter((y, i) => predicted[i] === y).length,
      accuracy: pct(hiddenAccuracy),
      perClass: perClassAccuracy(classes, truth, predicted),
      confusion: confusionMatrix(classes, truth, predicted),
    }
  }
  if (goals.minAccuracy !== undefined) add('minAccuracy', hiddenAccuracy !== null && hiddenAccuracy >= goals.minAccuracy - 1e-9)
  if (goals.findWrong) {
    const id = isText(answer?.picked) ? answer.picked : null
    const row = id ? rowById(spec.dataset).get(id) : null
    const candidate = row && (spec.dataset.splits.test ?? []).includes(id)
    const p = candidate ? predictKnn(model, row.x) : null
    const found = Boolean(p && p.label !== null && p.label !== row.y && examples.length > 0)
    add('findWrong', found)
    if (p) details.picked = { id, found, predicted: p.label, truth: row.y, neighbours: p.neighbours.map((n) => n.id) }
  }

  let passed = details.goals.length > 0 && details.goals.every((g) => g.ok)
  let total = details.goals.length
  let good = details.goals.filter((g) => g.ok).length
  if (spec.challenge) {
    const value = spec.challenge.metric === 'accuracy' ? (hiddenAccuracy === null ? 0 : pct(hiddenAccuracy)) : examples.length
    const c = challengeDetails(spec.challenge, value, passed)
    details.challenge = c
    total += 1
    if (passed && c.stars >= 1) good += 1
    passed = passed && c.stars >= 1
  }
  // The threshold is shown once the task is passed, so there is something to aim at.
  if (passed && goals.minAccuracy !== undefined) details.reveal = { minAccuracy: pct(goals.minAccuracy) }
  return result(passed, total === 0 ? 0 : good / total, details)
}

// ---- what a student's page gets ---------------------------------------------------------------------------------------------
/** The pool WITHOUT its true labels, the practice items with theirs, the model's settings and the goals that are a budget. Never hidden_test, minAccuracy or a solution. */
export function publicSpec(spec) {
  const ds = publicDataset(spec.dataset, ['train', 'test'])
  const pool = new Set(spec.dataset.splits.train)
  ds.rows = ds.rows.map((r) => {
    if (!pool.has(r.id)) return r
    const { y, ...rest } = r
    void y
    return rest
  })
  const g = spec.goals ?? {}
  return {
    prompt: spec.prompt ?? '',
    dataset: ds,
    classes: [...classesOf(spec)],
    model: modelOf(spec),
    plot: clone(spec.plot ?? null),
    start: clone(spec.start ?? null),
    goals: Object.fromEntries(['maxExamples', 'minExamples', 'minPerClass', 'findWrong'].filter((k) => g[k] !== undefined).map((k) => [k, g[k]])),
    hiddenCount: hasSplit(spec, HIDDEN_SPLIT) ? spec.dataset.splits[HIDDEN_SPLIT].length : 0,
    ...(spec.challenge ? { challenge: publicChallenge(spec.challenge) } : {}),
  }
}

/** Texts that must never be in a public spec or the Frappe build: the hidden items. */
export const secretTexts = (spec) => (hasSplit(spec, HIDDEN_SPLIT) ? rowsOf(spec.dataset, HIDDEN_SPLIT).map((r) => JSON.stringify(r)) : [])

// ---- authoring checks -------------------------------------------------------------------------------------------------------
export function validateSpec(spec, solution) {
  const problems = []
  if (!isObject(spec)) return ['spec must be an object']
  onlyKeys(spec, FIELDS, 'spec', problems)
  if (spec.prompt !== undefined && !isText(spec.prompt)) problems.push('spec.prompt must be text')
  const dsProblems = validateDataset(spec.dataset, 'spec.dataset')
  if (dsProblems.length) return [...problems, ...dsProblems]
  const ds = spec.dataset
  if (!hasSplit(spec, 'train')) problems.push('spec.dataset needs a "train" split (the pool the student teaches from)')
  if (spec.classes !== undefined && !(Array.isArray(spec.classes) && spec.classes.length >= 2 && spec.classes.every((c) => labelIds(ds).includes(c)))) problems.push('spec.classes must list at least two label ids of the dataset')
  const m = spec.model
  if (m !== undefined) {
    if (!isObject(m)) problems.push('spec.model must be an object')
    else {
      onlyKeys(m, ['k', 'distance', 'scale'], 'spec.model', problems)
      if (m.k !== undefined && !(Number.isInteger(m.k) && m.k >= 1 && m.k <= LIMITS.k)) problems.push(`spec.model.k must be a whole number from 1 to ${LIMITS.k}`)
      if (m.distance !== undefined && !DISTANCES.includes(m.distance)) problems.push(`spec.model.distance must be one of ${DISTANCES.join(', ')}`)
      if (m.scale !== undefined && !SCALES.includes(m.scale)) problems.push(`spec.model.scale must be one of ${SCALES.join(', ')}`)
    }
  }
  if (spec.plot !== undefined) {
    const numeric = ds.features.filter((f) => f.kind === 'numeric').map((f) => f.name)
    if (!(Array.isArray(spec.plot) && spec.plot.length === 2 && spec.plot.every((n) => numeric.includes(n)) && spec.plot[0] !== spec.plot[1])) problems.push('spec.plot must name two different numeric features')
  }
  const g = spec.goals
  if (!isObject(g)) problems.push('spec.goals is required')
  else {
    onlyKeys(g, GOALS, 'spec.goals', problems)
    if (g.minAccuracy !== undefined && !(typeof g.minAccuracy === 'number' && g.minAccuracy > 0 && g.minAccuracy <= 1)) problems.push('spec.goals.minAccuracy must be a number above 0 and at most 1')
    for (const k of ['maxExamples', 'minExamples', 'minPerClass']) if (g[k] !== undefined && !(Number.isInteger(g[k]) && g[k] >= 1 && g[k] <= (ds.splits.train?.length ?? 1))) problems.push(`spec.goals.${k} must be a whole number from 1 to the size of the pool`)
    if (g.findWrong !== undefined && typeof g.findWrong !== 'boolean') problems.push('spec.goals.findWrong must be true or false')
    if (g.minAccuracy !== undefined && !hasSplit(spec, HIDDEN_SPLIT)) problems.push('spec.goals.minAccuracy needs a "hidden_test" split')
    if (g.findWrong && !hasSplit(spec, 'test')) problems.push('spec.goals.findWrong needs a "test" split (the practice items the student looks through)')
    if (g.minExamples !== undefined && g.maxExamples !== undefined && g.minExamples > g.maxExamples) problems.push('spec.goals: minExamples is more than maxExamples')
    if (g.minAccuracy === undefined && !g.findWrong && g.minExamples === undefined && g.minPerClass === undefined) problems.push('spec.goals needs a goal about what was learned (minAccuracy or findWrong) or about how many examples were taught')
  }
  if (spec.challenge !== undefined) {
    problems.push(...validateChallenge(spec.challenge, 'ml_classify'))
    if (spec.challenge.metric === 'accuracy' && !hasSplit(spec, HIDDEN_SPLIT)) problems.push('an accuracy challenge needs a "hidden_test" split')
  }
  if (!isObject(solution) || !isObject(solution.taught)) return [...problems, 'the solution must be { taught: { rowId: labelId }, picked? }']
  if (spec.start !== undefined) {
    if (!isObject(spec.start) || !isObject(spec.start.taught)) problems.push('spec.start must be { taught: {...} }')
    else try { taughtOf(spec, spec.start) } catch { problems.push('spec.start.taught has an example that is not in the pool or a group that does not exist') }
  }
  try { taughtOf(spec, solution) } catch { return [...problems, 'the solution teaches an example that is not in the pool, or uses a group that does not exist'] }
  if (problems.length === 0) problems.push(...marginProblems(spec, solution))
  return problems
}

/** The canonical solution must have room to spare, and obviously bad teaching must fail. */
function marginProblems(spec, solution) {
  const problems = []
  const g = spec.goals
  const out = check(spec, solution)
  for (const goal of out.details.goals) if (!goal.ok) problems.push(`the solution does not meet "${goal.rule}"`)
  if (out.details.hidden && g.minAccuracy !== undefined) {
    const n = out.details.hidden.total
    const needed = Math.ceil(g.minAccuracy * n - 1e-9)
    if (out.details.hidden.correct < needed + MIN_SLACK_ITEMS) problems.push(`the solution gets ${out.details.hidden.correct} of ${n} hidden items right but the goal needs ${needed}: leave at least ${MIN_SLACK_ITEMS} item of room so the result is not borderline`)
    // Taught as one group only: a model that always says the same thing must fail.
    const classes = classesOf(spec)
    const lazy = { taught: Object.fromEntries(Object.keys(solution.taught).map((id) => [id, classes[0]])) }
    if (check(spec, lazy).passed) problems.push('teaching every example as the first group still passes (the goal is too easy)')
  }
  if (spec.challenge) for (const p of challengeProblems(spec.challenge, out.details, true)) problems.push(p)
  return problems
}
