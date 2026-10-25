// The robot blocks as plain data (no Blockly import, so the task checkers, tests and the toolbox builder can use it).
// A task lists the blocks it allows in `spec.allowedBlocks`; `buildToolbox` turns that list into a Blockly toolbox.
//
// An entry is a short name ("move_forward") or an object that also sets fields:
//   { "block": "call", "name": "turn_around" }          -> a "run turn_around" block
//   { "block": "move_forward", "fields": { "N": 3 } }
// The "when run" block is always in the workspace; it is not in the toolbox.

export const BLOCK_NAMES = [
  'move_forward', 'turn_left', 'turn_right', 'pick_up', 'put_down', 'wait',
  'repeat', 'repeat_until', 'if', 'if_else',
  'define', 'call',
  'front_is_clear', 'wall_ahead', 'on_goal', 'on_item', 'has_item', 'facing',
  'set', 'var', 'number', 'bool', 'compare', 'not', 'add',
]

/** Which toolbox group each block is in (and the order of the groups). */
export const CATEGORIES = [
  { id: 'move', style: 'motion', blocks: ['move_forward', 'turn_left', 'turn_right', 'pick_up', 'put_down', 'wait'] },
  { id: 'sensing', style: 'sensing', blocks: ['front_is_clear', 'wall_ahead', 'on_goal', 'on_item', 'has_item', 'facing'] },
  { id: 'loops', style: 'loops', blocks: ['repeat', 'repeat_until'] },
  { id: 'decisions', style: 'logic', blocks: ['if', 'if_else', 'not'] },
  { id: 'functions', style: 'functions', blocks: ['define', 'call'] },
  { id: 'variables', style: 'variables', blocks: ['set', 'var', 'number', 'bool', 'compare', 'add'] },
]

const categoryOf = (name) => CATEGORIES.find((c) => c.blocks.includes(name))

/** Input blocks that come ready-made inside a block when it is dragged out of the toolbox. */
const number = (n) => ({ shadow: { type: 'robot_number', fields: { NUM: n } } })
const DEFAULT_INPUTS = {
  set: { VALUE: number(0) },
  compare: { A: { block: { type: 'robot_var', fields: { NAME: 'x' } } }, B: number(0) },
  add: { A: { block: { type: 'robot_var', fields: { NAME: 'x' } } }, B: number(1) },
}

/** Normalises one `allowedBlocks` entry to { name, fields }, or null when it is not a known block. */
export function parseEntry(entry) {
  const raw = typeof entry === 'string' ? { block: entry } : entry
  if (!raw || typeof raw !== 'object' || !BLOCK_NAMES.includes(raw.block)) return null
  const fields = { ...(raw.fields ?? {}) }
  if (raw.name !== undefined) fields.NAME = raw.name
  return { name: raw.block, fields }
}

/**
 * The Blockly toolbox for a task. Only the allowed blocks are in it. `labels` gives the group names
 * ({ move: 'Move', ... }). With 8 blocks or fewer the toolbox is one plain list; with more it has a group per kind of block.
 */
export function buildToolbox(allowedBlocks, labels = {}) {
  const entries = (allowedBlocks ?? []).map(parseEntry).filter(Boolean)
  const item = ({ name, fields }) => {
    const block = { kind: 'block', type: `robot_${name}` }
    if (Object.keys(fields).length) block.fields = fields
    if (DEFAULT_INPUTS[name]) block.inputs = DEFAULT_INPUTS[name]
    return block
  }
  if (entries.length <= 8) return { kind: 'flyoutToolbox', contents: entries.map(item) }
  const contents = []
  for (const group of CATEGORIES) {
    const mine = entries.filter((e) => categoryOf(e.name) === group)
    if (mine.length) contents.push({ kind: 'category', name: labels[group.id] ?? group.id, categorystyle: `${group.style}_category`, contents: mine.map(item) })
  }
  return { kind: 'categoryToolbox', contents }
}

/** The names of the blocks a toolbox offers (used by tests and by the checker for "allowed blocks"). */
export function toolboxBlockTypes(toolbox) {
  const out = []
  const walk = (list) => {
    for (const c of list ?? []) {
      if (c.kind === 'block') out.push(c.type)
      else if (c.contents) walk(c.contents)
    }
  }
  walk(toolbox?.contents)
  return out
}

/** The workspace a student starts from: just the "when run" block, which cannot be deleted. */
export const emptyWorkspace = () => ({
  blocks: { languageVersion: 0, blocks: [{ type: 'robot_start', id: 'start', x: 24, y: 24, deletable: false }] },
})

/** The set of block types a saved workspace uses (for "allowed blocks" checks). */
export function usedBlockTypes(state) {
  const used = new Set()
  const walk = (block, depth = 0) => {
    if (!block || typeof block !== 'object' || depth > 60) return
    if (typeof block.type === 'string') used.add(block.type)
    for (const input of Object.values(block.inputs ?? {})) {
      walk(input?.block, depth + 1)
      walk(input?.shadow, depth + 1)
    }
    walk(block.next?.block, depth + 1)
  }
  for (const top of state?.blocks?.blocks ?? []) walk(top)
  return used
}

/** A saved workspace that always has the "when run" block (a missing one is added at the top left). */
export function withStart(state) {
  const tops = state?.blocks?.blocks
  if (Array.isArray(tops) && tops.some((b) => b?.type === 'robot_start')) return state
  const base = state && typeof state === 'object' ? state : {}
  return { ...base, blocks: { languageVersion: 0, ...(base.blocks ?? {}), blocks: [{ type: 'robot_start', id: 'start', x: 24, y: 24, deletable: false }, ...(Array.isArray(tops) ? tops : [])] } }
}
