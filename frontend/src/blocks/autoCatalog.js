// The automation blocks as plain data (no Blockly import): which toolbox group each block is in, and the toolbox a task builds from
// its `allowedBlocks`. An entry is a short name ("turn_on") or an object that also sets fields ({ "block": "turn_on", "actuator": "pump" }).
import { BLOCK_NAMES } from '../tasks/checkers/auto/ast.js'

export { BLOCK_NAMES }

export const AUTO_CATEGORIES = [
  { id: 'machines', style: 'motion', blocks: ['turn_on', 'turn_off', 'set_level', 'set_state', 'wait'] },
  { id: 'sensing', style: 'sensing', blocks: ['sense', 'hour', 'elapsed'] },
  { id: 'loops', style: 'loops', blocks: ['forever', 'every', 'repeat', 'repeat_until'] },
  { id: 'decisions', style: 'logic', blocks: ['if', 'if_else', 'not', 'and_or'] },
  { id: 'functions', style: 'functions', blocks: ['define', 'call'] },
  { id: 'variables', style: 'variables', blocks: ['set', 'var', 'number', 'bool', 'compare', 'arith', 'clamp', 'abs', 'min_max'] },
]
const categoryOf = (name) => AUTO_CATEGORIES.find((c) => c.blocks.includes(name))

const number = (n) => ({ shadow: { type: 'auto_number', fields: { NUM: n } } })
const variable = (name = 'x') => ({ block: { type: 'auto_var', fields: { NAME: name } } })
const DEFAULT_INPUTS = {
  set_level: { LEVEL: number(50) },
  wait: { SECS: number(10) },
  every: { SECS: number(60) },
  repeat: { TIMES: number(4) },
  set: { VALUE: number(0) },
  compare: { A: variable(), B: number(0) },
  arith: { A: variable(), B: number(1) },
  clamp: { X: variable(), LO: number(0), HI: number(100) },
  abs: { X: variable() },
  min_max: { A: variable(), B: number(0) },
}

/** Normalises one `allowedBlocks` entry to { name, fields }, or null when it is not a known block. */
export function parseAutoEntry(entry) {
  const raw = typeof entry === 'string' ? { block: entry } : entry
  if (!raw || typeof raw !== 'object' || !BLOCK_NAMES.includes(raw.block)) return null
  const fields = { ...(raw.fields ?? {}) }
  if (raw.name !== undefined) fields.NAME = raw.name
  if (raw.actuator !== undefined) fields.ACT = raw.actuator
  if (raw.sensor !== undefined) fields.SENSOR = raw.sensor
  if (raw.state !== undefined) fields.STATE = raw.state
  return { name: raw.block, fields }
}

/**
 * The Blockly toolbox for an automation task. Only the allowed blocks are in it (none listed = all). `labels` gives the group names.
 * With 8 blocks or fewer the toolbox is one plain list; with more it has a group per kind of block. A "number" block is always there;
 * "arith" gives both arithmetic and the minus sign.
 */
export function buildAutoToolbox(allowedBlocks, labels = {}) {
  const source = allowedBlocks?.length ? allowedBlocks : BLOCK_NAMES
  const entries = source.map(parseAutoEntry).filter(Boolean)
  if (!entries.some((e) => e.name === 'number')) entries.push({ name: 'number', fields: {} })
  const item = ({ name, fields }) => {
    const block = { kind: 'block', type: `auto_${name}` }
    if (Object.keys(fields).length) block.fields = fields
    if (DEFAULT_INPUTS[name]) block.inputs = DEFAULT_INPUTS[name]
    return block
  }
  const expand = (list) => (list.some((e) => e.name === 'arith') ? [...list, { name: 'neg', fields: {} }] : list)
  const typeOf = (e) => (e.name === 'neg' ? { kind: 'block', type: 'auto_neg', inputs: { A: number(1) } } : item(e))
  if (entries.length <= 8) return { kind: 'flyoutToolbox', contents: expand(entries).map(typeOf) }
  const contents = []
  for (const group of AUTO_CATEGORIES) {
    const mine = expand(entries.filter((e) => categoryOf(e.name) === group))
    if (mine.length) contents.push({ kind: 'category', name: labels[group.id] ?? group.id, categorystyle: `${group.style}_category`, contents: mine.map(typeOf) })
  }
  return { kind: 'categoryToolbox', contents }
}
