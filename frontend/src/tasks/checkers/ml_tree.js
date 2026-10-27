// ml_tree: build a decision tree. Each node asks one question about a feature (a number: "is it at most 5?", or a category: "is it red?")
// and the leaves give a label. The page shows the accuracy on the TRAINING rows live; the task is passed on HIDDEN test rows, which are
// scored only when the student presses Check and never leave the server.
//
//   spec:   { prompt?, dataset, start?: { tree }, goals: { minAccuracy, maxDepth?, maxNodes?, minTrainAccuracy? }, compare?: { maxDepth },
//             challenge? }          dataset splits:  train = the rows the student sees · hidden_test = the real test
//   answer: { tree }              a tree as in ml/tree.js: { feature, op?, threshold | category, yes, no } or a leaf { label }
//
//   goals   minAccuracy  accuracy on hidden_test (0 to 1) at or above this           maxDepth  questions in a row, at most
//           maxNodes     nodes (questions and leaves), at most                        minTrainAccuracy  accuracy on the training rows
//   compare { maxDepth }  once the task is passed, the automatic (Gini) tree of that depth is shown next to the student's
//   challenge  { metric: "accuracy" | "nodes", better, tiers }
import { challengeDetails, challengeProblems, publicChallenge, validateChallenge } from './challenge.js'
import { HIDDEN_SPLIT, LIMITS, accuracy, confusionMatrix, labelIds, learnTree, measureTree, perClassAccuracy, predictTree, publicDataset, rowsOf, validateDataset, validateTree } from './ml/index.js'
import { isObject, isText, onlyKeys, result } from './util.js'

export const FIELDS = ['prompt', 'dataset', 'start', 'goals', 'compare', 'challenge']
const GOALS = ['minAccuracy', 'maxDepth', 'maxNodes', 'minTrainAccuracy']
const MIN_SLACK_ITEMS = 1
const clone = (v) => JSON.parse(JSON.stringify(v))
const pct = (f) => Math.round(f * 10000) / 100
const EMPTY = { label: null }

export const emptyAnswer = (spec) => ({ tree: clone(spec.start?.tree ?? EMPTY) })
export function hasAnswer(spec, answer) {
  if (!isObject(answer) || !isObject(answer.tree)) return false
  return JSON.stringify(answer.tree) !== JSON.stringify(spec.start?.tree ?? EMPTY)
}

/** Predictions of a tree for the rows of a split. */
export const predictRows = (tree, rows) => rows.map((row) => predictTree(tree, row.x).label)

export function check(spec, answer) {
  const ds = spec.dataset
  const goals = spec.goals ?? {}
  const tree = answer?.tree
  const ids = labelIds(ds)
  if (!isObject(tree)) return result(false, 0, { invalid: true, problems: ['no tree'] })
  const problems = validateTree(tree, ds.features, ids)
  const unfinished = problems.filter((p) => p.includes('no label yet'))
  const broken = problems.filter((p) => !p.includes('no label yet'))
  if (broken.length) return result(false, 0, { invalid: true, problems: broken.slice(0, 5) })
  const { depth, nodes } = measureTree(tree)
  const details = { depth, nodes, unfinished: unfinished.length, goals: [] }
  const add = (rule, ok) => details.goals.push({ rule, ok })
  add('complete', unfinished.length === 0)
  if (goals.maxDepth !== undefined) add('maxDepth', depth <= goals.maxDepth)
  if (goals.maxNodes !== undefined) add('maxNodes', nodes <= goals.maxNodes)

  const train = rowsOf(ds, 'train')
  const trainTruth = train.map((r) => r.y)
  const trainAcc = accuracy(trainTruth, predictRows(tree, train))
  details.train = { total: train.length, correct: trainTruth.filter((y, i) => predictRows(tree, train)[i] === y).length, accuracy: pct(trainAcc) }
  if (goals.minTrainAccuracy !== undefined) add('minTrainAccuracy', trainAcc >= goals.minTrainAccuracy - 1e-9)

  const hiddenRows = rowsOf(ds, HIDDEN_SPLIT)
  const truth = hiddenRows.map((r) => r.y)
  const predicted = predictRows(tree, hiddenRows)
  const hiddenAcc = accuracy(truth, predicted)
  // Hidden rows are shown as numbers only: how many were right, per class and in a confusion matrix, never which rows.
  details.hidden = { total: truth.length, correct: truth.filter((y, i) => predicted[i] === y).length, accuracy: pct(hiddenAcc), perClass: perClassAccuracy(ids, truth, predicted), confusion: confusionMatrix(ids, truth, predicted) }
  add('minAccuracy', hiddenAcc >= goals.minAccuracy - 1e-9)

  let passed = details.goals.every((g) => g.ok)
  let total = details.goals.length
  let good = details.goals.filter((g) => g.ok).length
  if (spec.challenge) {
    const c = challengeDetails(spec.challenge, spec.challenge.metric === 'accuracy' ? pct(hiddenAcc) : nodes, passed)
    details.challenge = c
    total += 1
    if (passed && c.stars >= 1) good += 1
    passed = passed && c.stars >= 1
  }
  if (passed) {
    details.reveal = { minAccuracy: pct(goals.minAccuracy) }
    if (spec.compare) details.compare = compareWith(spec, tree)
  }
  return result(passed, total === 0 ? 0 : good / total, details)
}

/** The automatic tree and how it does, shown after the student has passed. */
export function compareWith(spec, studentTree) {
  const ds = spec.dataset
  const train = rowsOf(ds, 'train')
  const auto = learnTree(ds.features, train, labelIds(ds), { maxDepth: spec.compare.maxDepth })
  const hidden = rowsOf(ds, HIDDEN_SPLIT)
  const score = (tree) => ({ train: pct(accuracy(train.map((r) => r.y), predictRows(tree, train))), hidden: pct(accuracy(hidden.map((r) => r.y), predictRows(tree, hidden))), ...measureTree(tree) })
  return { tree: auto, auto: score(auto), yours: score(studentTree), maxDepth: spec.compare.maxDepth }
}

// ---- what a student's page gets ----------------------------------------------------------------------------------------------
/** The training rows (with labels), the features, the limits on the tree. Never hidden_test, minAccuracy or the comparison tree. */
export function publicSpec(spec) {
  const g = spec.goals ?? {}
  return {
    prompt: spec.prompt ?? '',
    dataset: publicDataset(spec.dataset, ['train']),
    start: clone(spec.start ?? null),
    goals: Object.fromEntries(['maxDepth', 'maxNodes'].filter((k) => g[k] !== undefined).map((k) => [k, g[k]])),
    hiddenCount: spec.dataset.splits[HIDDEN_SPLIT].length,
    compare: Boolean(spec.compare),
    ...(spec.challenge ? { challenge: publicChallenge(spec.challenge) } : {}),
  }
}

export const secretTexts = (spec) => rowsOf(spec.dataset, HIDDEN_SPLIT).map((r) => JSON.stringify(r))

// ---- authoring checks ---------------------------------------------------------------------------------------------------------
export function validateSpec(spec, solution) {
  const problems = []
  if (!isObject(spec)) return ['spec must be an object']
  onlyKeys(spec, FIELDS, 'spec', problems)
  if (spec.prompt !== undefined && !isText(spec.prompt)) problems.push('spec.prompt must be text')
  const dsProblems = validateDataset(spec.dataset, 'spec.dataset')
  if (dsProblems.length) return [...problems, ...dsProblems]
  const ds = spec.dataset
  for (const name of ['train', HIDDEN_SPLIT]) if (!Array.isArray(ds.splits[name])) problems.push(`spec.dataset needs a "${name}" split`)
  const g = spec.goals
  if (!isObject(g)) problems.push('spec.goals is required')
  else {
    onlyKeys(g, GOALS, 'spec.goals', problems)
    if (!(typeof g.minAccuracy === 'number' && g.minAccuracy > 0 && g.minAccuracy <= 1)) problems.push('spec.goals.minAccuracy is required (a number above 0 and at most 1)')
    if (g.minTrainAccuracy !== undefined && !(typeof g.minTrainAccuracy === 'number' && g.minTrainAccuracy > 0 && g.minTrainAccuracy <= 1)) problems.push('spec.goals.minTrainAccuracy must be a number above 0 and at most 1')
    if (g.maxDepth !== undefined && !(Number.isInteger(g.maxDepth) && g.maxDepth >= 1 && g.maxDepth <= LIMITS.depth)) problems.push(`spec.goals.maxDepth must be a whole number from 1 to ${LIMITS.depth}`)
    if (g.maxNodes !== undefined && !(Number.isInteger(g.maxNodes) && g.maxNodes >= 3 && g.maxNodes <= LIMITS.nodes)) problems.push(`spec.goals.maxNodes must be a whole number from 3 to ${LIMITS.nodes}`)
  }
  if (spec.compare !== undefined && !(isObject(spec.compare) && Number.isInteger(spec.compare.maxDepth) && spec.compare.maxDepth >= 1 && spec.compare.maxDepth <= LIMITS.depth)) problems.push('spec.compare must be { maxDepth } (1 to 6)')
  if (spec.compare) onlyKeys(spec.compare, ['maxDepth'], 'spec.compare', problems)
  if (spec.start !== undefined) {
    if (!isObject(spec.start) || !isObject(spec.start.tree)) problems.push('spec.start must be { tree }')
    else if (validateTree(spec.start.tree, ds.features, labelIds(ds)).some((p) => !p.includes('no label yet'))) problems.push('spec.start.tree is not a valid tree')
  }
  if (spec.challenge !== undefined) problems.push(...validateChallenge(spec.challenge, 'ml_tree'))
  if (!isObject(solution) || !isObject(solution.tree)) return [...problems, 'the solution must be { tree }']
  if (problems.length === 0) problems.push(...marginProblems(spec, solution))
  return problems
}

function marginProblems(spec, solution) {
  const problems = []
  const out = check(spec, solution)
  if (out.details.invalid) return [`the solution is not a valid tree: ${out.details.problems?.[0]}`]
  for (const goal of out.details.goals) if (!goal.ok) problems.push(`the solution does not meet "${goal.rule}"`)
  const n = out.details.hidden.total
  const needed = Math.ceil(spec.goals.minAccuracy * n - 1e-9)
  if (out.details.hidden.correct < needed + MIN_SLACK_ITEMS) problems.push(`the solution gets ${out.details.hidden.correct} of ${n} hidden rows right but the goal needs ${needed}: leave at least ${MIN_SLACK_ITEMS} row of room so the result is not borderline`)
  // The most common label for everything (a single leaf) must fail.
  const ids = labelIds(spec.dataset)
  const counts = Object.fromEntries(ids.map((id) => [id, rowsOf(spec.dataset, 'train').filter((r) => r.y === id).length]))
  const common = ids.reduce((a, b) => (counts[b] > counts[a] ? b : a))
  if (check(spec, { tree: { label: common } }).passed) problems.push('a single leaf with the most common label already passes (the goal is too easy)')
  if (spec.compare) {
    const c = compareWith(spec, solution.tree)
    if (c.auto.hidden < spec.goals.minAccuracy * 100 - 1e-9) problems.push(`the automatic tree (depth ${spec.compare.maxDepth}) gets ${c.auto.hidden}% on the hidden rows, below the goal: the comparison would look odd`)
  }
  if (spec.challenge) for (const p of challengeProblems(spec.challenge, out.details, true)) problems.push(p)
  return problems
}
