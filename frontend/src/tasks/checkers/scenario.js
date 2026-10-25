// scenario: a short branching story. spec:
//   { title?, start: "id", passRule?: { type: "safeEnding", maxUnsafe?: n },
//     nodes: { "id": { text, choices: [{ label, next, feedback, safe }] } | { text, end: "safe" | "unsafe" } } }
// answer: { path: [choice index, ...] }   (choices made from the start node, in order)
import { ID, isInt, isNonEmptyText, isObject, onlyKeys, result } from './util.js'

export const FIELDS = ['title', 'start', 'nodes', 'passRule']
const MAX_STEPS = 40

export const emptyAnswer = () => ({ path: [] })
export const hasAnswer = (_spec, answer) => Array.isArray(answer?.path) && answer.path.length > 0

export function check(spec, answer) {
  const path = Array.isArray(answer?.path) ? answer.path.slice(0, MAX_STEPS) : []
  const steps = []
  let node = spec.nodes[spec.start]
  let ending = null
  for (const index of path) {
    if (!node || node.end || !isInt(index) || !node.choices?.[index]) break
    const choice = node.choices[index]
    steps.push({ feedback: choice.feedback, safe: choice.safe === true })
    node = spec.nodes[choice.next]
  }
  const complete = Boolean(node?.end)
  if (complete) ending = node.end
  const unsafe = steps.filter((s) => !s.safe).length
  const maxUnsafe = spec.passRule?.maxUnsafe
  const passed = complete && ending === 'safe' && (maxUnsafe === undefined || unsafe <= maxUnsafe)
  const score = passed ? 1 : complete && steps.length ? (0.5 * (steps.length - unsafe)) / steps.length : 0
  return result(passed, score, { steps, complete, ending, unsafeCount: unsafe })
}

/** Story text and choice labels with their next node, but no `safe` tags, no feedback and no kind of ending. */
export function publicSpec(spec) {
  const nodes = {}
  for (const [id, node] of Object.entries(spec.nodes)) {
    nodes[id] = node.end
      ? { text: node.text, end: true }
      : { text: node.text, choices: node.choices.map((c) => ({ label: c.label, next: c.next })) }
  }
  return { title: spec.title ?? '', start: spec.start, nodes }
}

export function validateSpec(spec, solution) {
  const problems = []
  if (!isObject(spec)) return ['spec must be an object']
  onlyKeys(spec, FIELDS, 'spec', problems)
  if (!isObject(spec.nodes) || Object.keys(spec.nodes).length < 2) return [...problems, 'spec.nodes needs at least 2 nodes']
  const ids = Object.keys(spec.nodes)
  if (ids.length > 30) problems.push('too many nodes (30 at most)')
  if (!isNonEmptyText(spec.start) || !spec.nodes[spec.start]) problems.push('spec.start must name a node')
  if (spec.passRule !== undefined) {
    if (!isObject(spec.passRule) || spec.passRule.type !== 'safeEnding') problems.push('spec.passRule.type must be "safeEnding"')
    else {
      onlyKeys(spec.passRule, ['type', 'maxUnsafe'], 'passRule', problems)
      if (spec.passRule.maxUnsafe !== undefined && !(isInt(spec.passRule.maxUnsafe) && spec.passRule.maxUnsafe >= 0)) problems.push('passRule.maxUnsafe must be a whole number')
    }
  }
  for (const [id, node] of Object.entries(spec.nodes)) {
    const where = `node "${id}"`
    if (!ID.test(id)) problems.push(`${where}: id must be letters, digits and dashes`)
    if (/safe|unsafe|good|bad|right|wrong|win|lose|best|worst/i.test(id)) problems.push(`${where}: ids are visible to students, so they must not hint at the outcome (use n1, n2, ...)`)
    if (!isObject(node)) { problems.push(`${where} must be an object`); continue }
    if (!isNonEmptyText(node.text)) problems.push(`${where}: text is required`)
    if (node.end !== undefined) {
      onlyKeys(node, ['text', 'end'], where, problems)
      if (!['safe', 'unsafe'].includes(node.end)) problems.push(`${where}: end must be "safe" or "unsafe"`)
    } else {
      onlyKeys(node, ['text', 'choices'], where, problems)
      if (!Array.isArray(node.choices) || node.choices.length < 2 || node.choices.length > 4) { problems.push(`${where}: needs 2 to 4 choices (or "end")`); continue }
      node.choices.forEach((c, i) => {
        const w = `${where} choice ${i + 1}`
        if (!isObject(c)) return problems.push(`${w} must be an object`)
        onlyKeys(c, ['label', 'next', 'feedback', 'safe'], w, problems)
        if (!isNonEmptyText(c.label)) problems.push(`${w}: label is required`)
        if (!isNonEmptyText(c.feedback)) problems.push(`${w}: feedback is required`)
        if (typeof c.safe !== 'boolean') problems.push(`${w}: safe must be true or false`)
        if (!spec.nodes[c.next]) problems.push(`${w}: next "${c.next}" is not a node`)
      })
    }
  }
  if (problems.length) return problems
  // Reachability: every node can be reached from the start, and a safe ending can be reached from every reachable node.
  const seen = new Set()
  const walk = (id) => {
    if (seen.has(id)) return
    seen.add(id)
    for (const c of spec.nodes[id].choices ?? []) walk(c.next)
  }
  walk(spec.start)
  for (const id of ids) if (!seen.has(id)) problems.push(`node "${id}" cannot be reached from the start (unreachable)`)
  const canWin = new Set(ids.filter((id) => spec.nodes[id].end === 'safe'))
  for (let changed = true; changed; ) {
    changed = false
    for (const id of ids) {
      if (!canWin.has(id) && (spec.nodes[id].choices ?? []).some((c) => canWin.has(c.next))) { canWin.add(id); changed = true }
    }
  }
  for (const id of seen) if (!canWin.has(id) && !spec.nodes[id].end) problems.push(`node "${id}": no safe ending can be reached from here`)
  if (!ids.some((id) => spec.nodes[id].end === 'safe')) problems.push('there is no safe ending')
  void solution
  return problems
}

/** The shortest all-safe path to a safe ending, for tests and as a fallback canonical answer. */
export function safePath(spec) {
  const queue = [{ id: spec.start, path: [] }]
  const seen = new Set([spec.start])
  while (queue.length) {
    const { id, path } = queue.shift()
    const node = spec.nodes[id]
    if (node.end) { if (node.end === 'safe') return { path }; continue }
    node.choices.forEach((c, i) => {
      if (c.safe && !seen.has(c.next)) { seen.add(c.next); queue.push({ id: c.next, path: [...path, i] }) }
    })
  }
  return null
}
