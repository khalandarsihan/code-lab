// fileexplorer: a simulated file system that lives in memory (no real files). The student's answer is the list of
// actions they made; the checker replays them on the starting tree with the same reducer the page uses.
//
// spec:   { prompt?, initial: [node], goals: [goal] }
//   node  { name, type: "folder" | "file", children?: [node] }
//   goal  { label, type: "exists", path, kind? }            the path exists now (kind: "folder" | "file")
//         { label, type: "notExists", path }               nothing is at that path now (a deleted item may be in the bin)
//         { label, type: "renamed", from, to }             the item that STARTED at `from` is now called `to`
//         { label, type: "moved", from, to }               the item that started at `from` now sits in folder `to`
//         { label, type: "inBin", path }                   the item that started at `path` is in the recycle bin
//         { label, type: "restored", path }                the item that started at `path` was deleted and is back there
// answer: { actions: [action] }
//   action { op: "create", in?: "folder path", name } | { op: "rename", path, name } | { op: "move", path, to? }
//          | { op: "delete", path } | { op: "restore", path }      (paths are written from the top, like "Homework/Maths")
import { isNonEmptyText, isObject, onlyKeys, result, unique } from './util.js'

export const FIELDS = ['prompt', 'initial', 'goals']
export const OPS = ['create', 'rename', 'move', 'delete', 'restore']
export const GOAL_TYPES = ['exists', 'notExists', 'renamed', 'moved', 'inBin', 'restored']
export const LIMITS = { nodes: 120, depth: 6, name: 40, actions: 100 }
const BAD_NAME = /[\\/:*?"<>|\u0000-\u001f]/

export const emptyAnswer = () => ({ actions: [] })
export const hasAnswer = (_spec, answer) => Array.isArray(answer?.actions) && answer.actions.length > 0

// ---- the file system -------------------------------------------------------------------------------
/** Names are trimmed; a code is returned instead of a name when it cannot be used. */
export function cleanName(name) {
  const text = String(name ?? '').normalize('NFC').trim()
  if (!text) return { error: 'name-empty' }
  if (text.length > LIMITS.name || BAD_NAME.test(text) || text === '.' || text === '..') return { error: 'name-invalid' }
  return { name: text }
}

const same = (a, b) => a.toLocaleLowerCase('en') === b.toLocaleLowerCase('en')

/** The starting state. Items get the ids n1, n2, ... in the order they are written. */
export function buildState(initial) {
  const state = { nodes: { root: { id: 'root', name: '', kind: 'folder', parent: null, children: [] } }, bin: [], deleted: [], restored: [], counter: 0, created: 0 }
  const add = (list, parent) => {
    for (const item of list) {
      const id = `n${++state.counter}`
      state.nodes[id] = { id, name: item.name, kind: item.type, parent, ...(item.type === 'folder' ? { children: [] } : {}) }
      state.nodes[parent].children.push(id)
      if (item.type === 'folder') add(item.children ?? [], id)
    }
  }
  add(initial, 'root')
  return state
}

export const depthOf = (state, id) => {
  let depth = 0
  for (let node = state.nodes[id]; node && node.parent; node = state.nodes[node.parent]) depth++
  return depth
}

/** Id of the item at a path like "Homework/Maths" (case does not matter), or null. '' is the top. */
export function resolvePath(state, path) {
  let node = state.nodes.root
  for (const part of String(path ?? '').split('/').filter((p) => p !== '')) {
    if (node.kind !== 'folder') return null
    const next = node.children.map((id) => state.nodes[id]).find((child) => same(child.name, part))
    if (!next) return null
    node = next
  }
  return node.id
}

/** The path of an item that is in the folder tree, or null (items in the recycle bin have no path). */
export function pathOf(state, id) {
  const parts = []
  for (let node = state.nodes[id]; node; node = state.nodes[node.parent]) {
    if (node.id === 'root') return parts.reverse().join('/')
    if (!node.parent) return null
    parts.push(node.name)
  }
  return null
}

const countNodes = (state) => Object.keys(state.nodes).length - 1
const nameTaken = (state, folderId, name, except) =>
  state.nodes[folderId].children.some((id) => id !== except && same(state.nodes[id].name, name))

function subtreeIds(state, id) {
  const out = [id]
  for (const child of state.nodes[id].children ?? []) out.push(...subtreeIds(state, child))
  return out
}

/** Applies one action. Returns { state } (a new object) or { state, error } with the state unchanged. */
export function applyAction(state, action) {
  const fail = (error) => ({ state, error })
  if (!isObject(action) || !OPS.includes(action.op)) return fail('bad-action')
  const next = structuredClone(state)
  const { nodes } = next

  if (action.op === 'create') {
    const parentId = resolvePath(next, action.in ?? '')
    if (!parentId || nodes[parentId].kind !== 'folder') return fail('not-found')
    const clean = cleanName(action.name)
    if (clean.error) return fail(clean.error)
    if (nameTaken(next, parentId, clean.name)) return fail('name-exists')
    if (countNodes(next) >= LIMITS.nodes) return fail('too-many')
    if (depthOf(next, parentId) + 1 >= LIMITS.depth) return fail('too-deep')
    const id = `c${++next.created}`
    nodes[id] = { id, name: clean.name, kind: 'folder', parent: parentId, children: [] }
    nodes[parentId].children.push(id)
    return { state: next }
  }

  if (action.op === 'restore') {
    const target = [...next.bin].reverse().find((id) => same(nodes[id].origPath ?? '', String(action.path ?? '')))
    if (!target) return fail('not-found')
    const node = nodes[target]
    const parentPath = (node.origPath ?? '').split('/').slice(0, -1).join('/')
    let parentId = resolvePath(next, parentPath)
    if (!parentId || nodes[parentId].kind !== 'folder') parentId = 'root' // the old folder is gone: it comes back at the top
    if (nameTaken(next, parentId, node.name)) return fail('name-exists')
    nodes[parentId].children.push(target)
    node.parent = parentId
    delete node.origPath
    next.bin = next.bin.filter((id) => id !== target)
    next.restored.push(target)
    return { state: next }
  }

  const id = resolvePath(next, action.path)
  if (!id || id === 'root') return fail('not-found')
  const node = nodes[id]

  if (action.op === 'rename') {
    const clean = cleanName(action.name)
    if (clean.error) return fail(clean.error)
    if (nameTaken(next, node.parent, clean.name, id)) return fail('name-exists')
    node.name = clean.name
    return { state: next }
  }

  if (action.op === 'move') {
    const toId = resolvePath(next, action.to ?? '')
    if (!toId || nodes[toId].kind !== 'folder') return fail('not-found')
    if (subtreeIds(next, id).includes(toId)) return fail('into-itself')
    if (node.parent === toId) return fail('same-place')
    if (nameTaken(next, toId, node.name, id)) return fail('name-exists')
    const height = Math.max(...subtreeIds(next, id).map((x) => depthOf(next, x) - depthOf(next, id)))
    if (depthOf(next, toId) + 1 + height >= LIMITS.depth) return fail('too-deep')
    nodes[node.parent].children = nodes[node.parent].children.filter((x) => x !== id)
    nodes[toId].children.push(id)
    node.parent = toId
    return { state: next }
  }

  // delete: to the recycle bin, remembering where it was
  node.origPath = pathOf(next, id)
  nodes[node.parent].children = nodes[node.parent].children.filter((x) => x !== id)
  node.parent = null
  next.bin.push(id)
  next.deleted.push(id)
  return { state: next }
}

/** Replays actions from the spec's starting tree. { state, failedAt } where failedAt is the index of the first action that was refused. */
export function replay(spec, actions) {
  let state = buildState(spec.initial)
  for (let i = 0; i < actions.length; i++) {
    const step = applyAction(state, actions[i])
    if (step.error) return { state, failedAt: i, error: step.error }
    state = step.state
  }
  return { state, failedAt: null }
}

// ---- goals ---------------------------------------------------------------------------------------------
function goalHolds(goal, initial, final) {
  const was = goal.type === 'exists' || goal.type === 'notExists' ? null : resolvePath(initial, goal.from ?? goal.path)
  switch (goal.type) {
    case 'exists': {
      const id = resolvePath(final, goal.path)
      return Boolean(id) && id !== 'root' && (!goal.kind || final.nodes[id].kind === goal.kind)
    }
    case 'notExists':
      return resolvePath(final, goal.path) === null
    case 'renamed':
      return Boolean(was) && final.nodes[was]?.name === goal.to && pathOf(final, was) !== null
    case 'moved': {
      const folder = resolvePath(final, goal.to)
      return Boolean(was) && Boolean(folder) && pathOf(final, was) !== null && final.nodes[was].parent === folder
    }
    case 'inBin':
      return Boolean(was) && final.bin.includes(was)
    case 'restored':
      return Boolean(was) && final.restored.includes(was) && same(pathOf(final, was) ?? '', goal.path)
    default:
      return false
  }
}

export function check(spec, answer) {
  const actions = Array.isArray(answer?.actions) ? answer.actions.slice(0, LIMITS.actions) : []
  const { state, failedAt } = replay(spec, actions)
  const initial = buildState(spec.initial)
  const goals = spec.goals.map((goal) => ({ label: goal.label, passed: failedAt === null && goalHolds(goal, initial, state) }))
  const right = goals.filter((g) => g.passed).length
  return result(right === goals.length && failedAt === null, right / goals.length, { goals, invalidAction: failedAt !== null })
}

export const publicSpec = (spec) => ({ prompt: spec.prompt ?? '', initial: structuredClone(spec.initial) })

// ---- checking the spec ---------------------------------------------------------------------------------
export function validateSpec(spec, solution) {
  const problems = []
  if (!isObject(spec)) return ['spec must be an object']
  onlyKeys(spec, FIELDS, 'spec', problems)
  const checkTree = (list, where, depth) => {
    if (!Array.isArray(list)) return problems.push(`${where} must be a list`)
    if (depth >= LIMITS.depth) return problems.push(`${where}: folders are nested too deeply`)
    const names = []
    for (const item of list) {
      if (!isObject(item)) { problems.push(`${where}: each item must be an object`); continue }
      onlyKeys(item, ['name', 'type', 'children'], `${where}/${item.name}`, problems)
      const clean = cleanName(item.name)
      if (clean.error || clean.name !== item.name) problems.push(`${where}: bad name ${JSON.stringify(item.name)}`)
      if (!['folder', 'file'].includes(item.type)) problems.push(`${where}/${item.name}: type must be "folder" or "file"`)
      if (item.type === 'file' && item.children !== undefined) problems.push(`${where}/${item.name}: a file cannot have children`)
      names.push(String(item.name).toLocaleLowerCase('en'))
      if (item.type === 'folder') checkTree(item.children ?? [], `${where}/${item.name}`, depth + 1)
    }
    if (!unique(names)) problems.push(`${where}: two items have the same name`)
  }
  checkTree(spec.initial, 'initial', 0)
  if (!Array.isArray(spec.goals) || spec.goals.length === 0) return [...problems, 'spec.goals needs at least one goal (missing correct answer)']
  if (problems.length) return problems
  const initial = buildState(spec.initial)
  if (countNodes(initial) > LIMITS.nodes) problems.push('too many items in the starting tree')
  spec.goals.forEach((g, i) => {
    const where = `goal ${i + 1}`
    if (!isObject(g) || !GOAL_TYPES.includes(g.type)) return problems.push(`${where}: type must be one of ${GOAL_TYPES.join(', ')}`)
    onlyKeys(g, ['label', 'type', 'path', 'kind', 'from', 'to'], where, problems)
    if (!isNonEmptyText(g.label)) problems.push(`${where}: label is required`)
    const needs = { exists: ['path'], notExists: ['path'], renamed: ['from', 'to'], moved: ['from', 'to'], inBin: ['path'], restored: ['path'] }[g.type]
    for (const key of needs) if (typeof g[key] !== 'string') problems.push(`${where}: ${key} is required`)
    if (['renamed', 'moved', 'inBin', 'restored'].includes(g.type)) {
      const from = g.from ?? g.path
      if (typeof from === 'string' && !resolvePath(initial, from)) problems.push(`${where}: "${from}" is not in the starting tree, so this goal can never be met`)
    }
    if (g.type === 'renamed' && typeof g.to === 'string' && cleanName(g.to).name !== g.to) problems.push(`${where}: "${g.to}" is not a usable name`)
  })
  void solution
  return problems
}
