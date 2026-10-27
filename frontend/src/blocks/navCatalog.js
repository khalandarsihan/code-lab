// The navigation robot's blocks as plain data (no Blockly import, so the task checkers, tests and the toolbox builder can use it).
// A task lists the blocks it allows in `spec.allowedBlocks`; `buildNavToolbox` turns that list into a Blockly toolbox. An entry is
// a short name ("drive") or an object that also sets fields ({ "block": "call", "name": "avoid" }).
import { BLOCK_NAMES } from '../tasks/checkers/nav/ast.js'

export { BLOCK_NAMES }

/** Which toolbox group each block is in (and the order of the groups). */
export const NAV_CATEGORIES = [
  { id: 'move', style: 'motion', blocks: ['set_speed', 'drive', 'move', 'turn', 'stop', 'wait', 'lamp'] },
  { id: 'sensing', style: 'sensing', blocks: ['distance', 'distance_left', 'distance_right', 'line_left', 'line_center', 'line_right', 'bumper', 'light', 'heading', 'time'] },
  { id: 'loops', style: 'loops', blocks: ['forever', 'repeat', 'repeat_until'] },
  { id: 'decisions', style: 'logic', blocks: ['if', 'if_else', 'not', 'and_or'] },
  { id: 'functions', style: 'functions', blocks: ['define', 'call'] },
  { id: 'variables', style: 'variables', blocks: ['set', 'var', 'number', 'bool', 'compare', 'arith', 'clamp', 'abs', 'min_max'] },
]
const categoryOf = (name) => NAV_CATEGORIES.find((c) => c.blocks.includes(name))

const number = (n) => ({ shadow: { type: 'nav_number', fields: { NUM: n } } })
const variable = (name = 'x') => ({ block: { type: 'nav_var', fields: { NAME: name } } })
const DEFAULT_INPUTS = {
  set_speed: { LEFT: number(50), RIGHT: number(50) },
  drive: { SPEED: number(50) },
  move: { CM: number(30) },
  turn: { DEG: number(90) },
  wait: { SECS: number(1) },
  lamp: { LEVEL: number(100) },
  repeat: { TIMES: number(4) },
  set: { VALUE: number(0) },
  compare: { A: variable(), B: number(0) },
  arith: { A: variable(), B: number(1) },
  clamp: { X: variable(), LO: number(0), HI: number(100) },
  abs: { X: variable() },
  min_max: { A: variable(), B: number(0) },
}

/** Normalises one `allowedBlocks` entry to { name, fields }, or null when it is not a known block. */
export function parseNavEntry(entry) {
  const raw = typeof entry === 'string' ? { block: entry } : entry
  if (!raw || typeof raw !== 'object' || !BLOCK_NAMES.includes(raw.block)) return null
  const fields = { ...(raw.fields ?? {}) }
  if (raw.name !== undefined) fields.NAME = raw.name
  return { name: raw.block, fields }
}

/**
 * The Blockly toolbox for a navigation task. Only the allowed blocks are in it. `labels` gives the group names
 * ({ move: 'Move', ... }). With 8 blocks or fewer the toolbox is one plain list; with more it has a group per kind of block.
 * A "number" block is always there (it is part of every value); "arith" gives both arithmetic and the minus sign.
 */
export function buildNavToolbox(allowedBlocks, labels = {}) {
  const entries = (allowedBlocks ?? []).map(parseNavEntry).filter(Boolean)
  const item = ({ name, fields }) => {
    const block = { kind: 'block', type: `nav_${name}` }
    if (Object.keys(fields).length) block.fields = fields
    if (DEFAULT_INPUTS[name]) block.inputs = DEFAULT_INPUTS[name]
    return block
  }
  const expand = (list) => (list.some((e) => e.name === 'arith') ? [...list, { name: 'neg', fields: {} }] : list)
  const typeOf = (e) => (e.name === 'neg' ? { kind: 'block', type: 'nav_neg', inputs: { A: number(1) } } : item(e))
  if (entries.length <= 8) return { kind: 'flyoutToolbox', contents: expand(entries).map(typeOf) }
  const contents = []
  for (const group of NAV_CATEGORIES) {
    const mine = expand(entries.filter((e) => categoryOf(e.name) === group))
    if (mine.length) contents.push({ kind: 'category', name: labels[group.id] ?? group.id, categorystyle: `${group.style}_category`, contents: mine.map(typeOf) })
  }
  return { kind: 'categoryToolbox', contents }
}
