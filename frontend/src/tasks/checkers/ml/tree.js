// Decision trees: an evaluator for a tree a student builds, and an automatic learner (Gini impurity, a depth limit) that is used only
// to compare with the student's tree and to check lessons.
//
// A tree is plain JSON (it is what a student's answer holds):
//   a leaf      { label: "apple" }                     (label null = "not decided yet": it predicts nothing)
//   a number    { feature: "size", op: "<=", threshold: 5, yes: node, no: node }     op is "<=" (default, "at most") or ">" ("more than")
//   a category  { feature: "colour", category: "red", yes: node, no: node }          "yes" when the item's colour is red
// Depth counts questions along the longest path (a lone leaf is 0). Pure and deterministic; no randomness anywhere.
import { LIMITS, MlError, isNum, need } from './limits.js'

export const OPS = ['<=', '>']
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isQuestion = (n) => isObject(n) && n.feature !== undefined

/** { depth, nodes } of a tree. Stops (and throws) when the tree is larger than the limits, so a hostile answer cannot cost much. */
export function measureTree(tree) {
  let nodes = 0
  const walk = (n, d) => {
    need(isObject(n), 'every node must be an object')
    need(d <= LIMITS.depth + 1, `a tree may have at most ${LIMITS.depth} questions in a row`)
    nodes++
    need(nodes <= LIMITS.nodes, `a tree may have at most ${LIMITS.nodes} nodes`)
    if (!isQuestion(n)) return 0
    return 1 + Math.max(walk(n.yes, d + 1), walk(n.no, d + 1))
  }
  const depth = walk(tree, 0)
  return { depth, nodes }
}
export const depthOf = (tree) => measureTree(tree).depth
export const countNodes = (tree) => measureTree(tree).nodes

/** Problems with a tree (an empty list = a finished, valid tree). Never throws. `labelIds` and `features` come from the dataset. */
export function validateTree(tree, features, labelIds, { maxDepth = LIMITS.depth } = {}) {
  const problems = []
  let size
  try {
    size = measureTree(tree)
  } catch (e) {
    return [e.message]
  }
  if (size.depth > maxDepth) problems.push(`the tree has ${size.depth} questions in a row; at most ${maxDepth}`)
  const walk = (n, where) => {
    if (!isQuestion(n)) {
      for (const k of Object.keys(n)) if (k !== 'label') problems.push(`${where}: unknown field "${k}"`)
      if (n.label === null || n.label === undefined || n.label === '') problems.push(`${where}: this leaf has no label yet`)
      else if (!labelIds.includes(n.label)) problems.push(`${where}: "${n.label}" is not a label`)
      return
    }
    for (const k of Object.keys(n)) if (!['feature', 'op', 'threshold', 'category', 'yes', 'no'].includes(k)) problems.push(`${where}: unknown field "${k}"`)
    const f = features.find((x) => x.name === n.feature)
    if (!f) problems.push(`${where}: no feature "${n.feature}"`)
    else if (f.kind === 'numeric') {
      if (!isNum(n.threshold)) problems.push(`${where}: ${n.feature} needs a number`)
      if (n.op !== undefined && !OPS.includes(n.op)) problems.push(`${where}: op must be "<=" or ">"`)
      if (n.category !== undefined) problems.push(`${where}: a number question has no category`)
    } else {
      if (!f.values.includes(n.category)) problems.push(`${where}: "${n.category}" is not a value of ${n.feature}`)
      if (n.threshold !== undefined || n.op !== undefined) problems.push(`${where}: a category question has no threshold`)
    }
    walk(n.yes, `${where}/yes`)
    walk(n.no, `${where}/no`)
  }
  walk(tree, 'root')
  return problems
}

/** Does the item answer "yes" to this question? */
export function answersYes(node, x) {
  const v = x[node.feature]
  if (node.category !== undefined) return v === node.category
  need(isNum(v), `${node.feature} must be a number`)
  return node.op === '>' ? v > node.threshold : v <= node.threshold
}

/** Follows an item down the tree. { label, path: [{ node, feature, op?, threshold?, category?, value, answer }], leaf } (label null: unfinished leaf). */
export function predictTree(tree, x) {
  need(isObject(x), 'predict needs the features of an item')
  const path = []
  let node = tree
  for (let guard = 0; guard <= LIMITS.depth + 1; guard++) {
    need(isObject(node), 'every node must be an object')
    if (!isQuestion(node)) return { label: typeof node.label === 'string' && node.label ? node.label : null, path, leaf: node }
    const yes = answersYes(node, x)
    path.push({ feature: node.feature, ...(node.category !== undefined ? { category: node.category } : { op: node.op ?? '<=', threshold: node.threshold }), value: x[node.feature], answer: yes ? 'yes' : 'no' })
    node = yes ? node.yes : node.no
  }
  throw new MlError('the tree is too deep')
}

// ---- the automatic learner ----------------------------------------------------------------------------------------------
const gini = (counts, total) => (total === 0 ? 0 : 1 - Object.values(counts).reduce((s, c) => s + (c / total) ** 2, 0))
function tally(rows) {
  const counts = {}
  for (const r of rows) counts[r.y] = (counts[r.y] ?? 0) + 1
  return counts
}
function majority(counts, order) {
  let best = null
  for (const label of order) if (counts[label] && (best === null || counts[label] > counts[best])) best = label
  return best
}

/**
 * Learns a tree from labelled rows ({ x, y }) by trying every question and keeping the one that leaves the least Gini impurity
 * (the weighted average of the two sides). A number question tries the midpoint between each pair of neighbouring values;
 * a category question tries each category. Ties go to the first question tried (features in order, then thresholds upwards,
 * then categories in order). A leaf says its most common label (ties: the first in `labelOrder`).
 */
export function learnTree(features, rows, labelOrder, { maxDepth = 3, minSplit = 2 } = {}) {
  need(Array.isArray(rows) && rows.length >= 1 && rows.length <= LIMITS.examples, `learn from 1 to ${LIMITS.examples} rows`)
  need(Number.isInteger(maxDepth) && maxDepth >= 0 && maxDepth <= LIMITS.depth, `maxDepth must be 0 to ${LIMITS.depth}`)
  const grow = (subset, depth) => {
    const counts = tally(subset)
    const leaf = { label: majority(counts, labelOrder) }
    if (depth >= maxDepth || subset.length < minSplit || Object.keys(counts).length === 1) return leaf
    const parent = gini(counts, subset.length)
    let best = null
    const consider = (question, yesRows, noRows) => {
      if (yesRows.length === 0 || noRows.length === 0) return
      const score = (yesRows.length * gini(tally(yesRows), yesRows.length) + noRows.length * gini(tally(noRows), noRows.length)) / subset.length
      if (best === null || score < best.score - 1e-12) best = { score, question, yesRows, noRows }
    }
    for (const f of features) {
      if (f.kind === 'numeric') {
        const values = [...new Set(subset.map((r) => r.x[f.name]))].sort((a, b) => a - b)
        for (let i = 0; i + 1 < values.length; i++) {
          const threshold = (values[i] + values[i + 1]) / 2
          consider({ feature: f.name, op: '<=', threshold }, subset.filter((r) => r.x[f.name] <= threshold), subset.filter((r) => r.x[f.name] > threshold))
        }
      } else {
        for (const c of f.values) consider({ feature: f.name, category: c }, subset.filter((r) => r.x[f.name] === c), subset.filter((r) => r.x[f.name] !== c))
      }
    }
    if (best === null || best.score >= parent - 1e-12) return leaf
    return { ...best.question, yes: grow(best.yesRows, depth + 1), no: grow(best.noRows, depth + 1) }
  }
  return grow(rows, 0)
}
