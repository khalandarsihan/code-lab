// Blocks -> automation AST. Reads the JSON that Blockly saves (Blockly.serialization.workspaces.save) WITHOUT loading Blockly,
// so the browser, `npm run verify-lessons` and the marker all compile a student's blocks with this one file. Same conventions as
// ../robot/compile.js: only the "when run" block (`robot_start`) starts the program; loose blocks are ignored with a warning;
// each "define" block makes a function. Hostile input gives errors, never an exception.
import { COMPARISONS, MAX_LITERAL, NAME, RESERVED, THING, checkTypes, emptyProgram } from './ast.js'

const MAX_DEPTH = 40
const MAX_BLOCKS = 600
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

class Collector {
  constructor() {
    this.errors = []
    this.warnings = []
    this.seen = 0
  }
  error(id, code, message) {
    if (this.errors.length < 20) this.errors.push({ id: id ?? null, code, message })
  }
}

const shortName = (b) => String(b.type ?? '').replace(/^(auto|robot)_/, '').replaceAll('_', ' ')

function numberField(block, name, c) {
  const v = block.fields?.[name]
  if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > MAX_LITERAL) {
    c.error(block.id, 'bad_number', `A number block holds a number from -${MAX_LITERAL.toLocaleString('en')} to ${MAX_LITERAL.toLocaleString('en')}.`)
    return 0
  }
  return v
}
function nameField(block, c, what) {
  const name = block.fields?.NAME
  if (typeof name !== 'string' || !NAME.test(name) || RESERVED.has(name)) {
    c.error(block.id, 'bad_name', `"${String(name).slice(0, 30)}" cannot be the name of a ${what}: use small letters, digits and _, starting with a letter, and not a command word.`)
    return null
  }
  return name
}
function value(block, input, c, depth, wanted) {
  const child = block.inputs?.[input]?.block ?? block.inputs?.[input]?.shadow
  if (!child) {
    c.error(block.id, 'missing_value', `A "${wanted}" is missing in the ${shortName(block)} block.`)
    return null
  }
  return expr(child, c, depth + 1)
}

function thingField(block, field, c, what) {
  const name = block.fields?.[field]
  if (typeof name !== 'string' || !THING.test(name)) {
    c.error(block.id, 'bad_name', `Pick a ${what} in the ${shortName(block)} block.`)
    return null
  }
  return name
}
const ARITH = ['+', '-', '*', '/', '%', '//']

function expr(block, c, depth) {
  if (!isObj(block) || typeof block.type !== 'string') {
    c.error(null, 'bad_block', 'This block is not one I know.')
    return null
  }
  if (depth > MAX_DEPTH) {
    c.error(block.id, 'too_deep', 'The blocks are nested too deeply.')
    return null
  }
  if (++c.seen > MAX_BLOCKS) {
    c.error(block.id, 'too_many', 'There are too many blocks.')
    return null
  }
  switch (block.type) {
    case 'auto_sense': {
      const name = thingField(block, 'SENSOR', c, 'sensor')
      return name ? { k: 'sense', name } : null
    }
    case 'auto_hour': return { k: 'clock', name: 'hour' }
    case 'auto_elapsed': return { k: 'clock', name: 'elapsed' }
    case 'auto_number': return { k: 'num', v: numberField(block, 'NUM', c) }
    case 'auto_bool': return { k: 'bool', v: block.fields?.VALUE === 'true' || block.fields?.VALUE === true }
    case 'auto_var': {
      const name = nameField(block, c, 'variable')
      return name ? { k: 'var', name } : null
    }
    case 'auto_not': {
      const a = value(block, 'A', c, depth, 'condition')
      return a ? { k: 'not', a } : null
    }
    case 'auto_neg': {
      const a = value(block, 'A', c, depth, 'number')
      return a ? { k: 'neg', a } : null
    }
    case 'auto_and_or': {
      const op = block.fields?.OP === 'or' ? 'or' : 'and'
      const a = value(block, 'A', c, depth, 'condition')
      const b = value(block, 'B', c, depth, 'condition')
      return a && b ? { k: 'logic', op, a, b } : null
    }
    case 'auto_compare': {
      const op = block.fields?.OP
      const a = value(block, 'A', c, depth, 'value')
      const b = value(block, 'B', c, depth, 'value')
      if (!COMPARISONS.includes(op)) {
        c.error(block.id, 'bad_operator', 'Pick a comparison for the compare block.')
        return null
      }
      return a && b ? { k: 'cmp', op, a, b } : null
    }
    case 'auto_arith': {
      const op = ARITH.includes(block.fields?.OP) ? block.fields.OP : '+'
      const a = value(block, 'A', c, depth, 'number')
      const b = value(block, 'B', c, depth, 'number')
      return a && b ? { k: 'bin', op, a, b } : null
    }
    case 'auto_clamp': {
      const x = value(block, 'X', c, depth, 'number')
      const lo = value(block, 'LO', c, depth, 'smallest')
      const hi = value(block, 'HI', c, depth, 'biggest')
      return x && lo && hi ? { k: 'fn', name: 'clamp', args: [x, lo, hi] } : null
    }
    case 'auto_abs': {
      const x = value(block, 'X', c, depth, 'number')
      return x ? { k: 'fn', name: 'abs', args: [x] } : null
    }
    case 'auto_min_max': {
      const name = block.fields?.OP === 'max' ? 'max' : 'min'
      const a = value(block, 'A', c, depth, 'number')
      const b = value(block, 'B', c, depth, 'number')
      return a && b ? { k: 'fn', name, args: [a, b] } : null
    }
    default:
      c.error(block.id, 'not_a_value', `The ${shortName(block)} block cannot be used as a value here.`)
      return null
  }
}

/** The blocks of one stack (`block`, then its `next` chain) as statements. */
function stack(first, c, depth) {
  const out = []
  let block = first
  while (block) {
    if (!isObj(block) || typeof block.type !== 'string') {
      c.error(null, 'bad_block', 'This block is not one I know.')
      break
    }
    if (depth > MAX_DEPTH) {
      c.error(block.id, 'too_deep', 'The blocks are nested too deeply.')
      break
    }
    if (++c.seen > MAX_BLOCKS) {
      c.error(block.id, 'too_many', 'There are too many blocks.')
      break
    }
    const s = statement(block, c, depth)
    if (s) out.push({ ...s, id: String(block.id ?? `b${c.seen}`) })
    block = block.next?.block ?? block.next?.shadow ?? null
  }
  return out
}
function body(block, input, c, depth) {
  const first = block.inputs?.[input]?.block
  return first ? stack(first, c, depth + 1) : []
}

function statement(block, c, depth) {
  const one = (op, key, input, wanted) => {
    const v = value(block, input, c, depth, wanted)
    return v ? { op, [key]: v } : null
  }
  switch (block.type) {
    case 'auto_turn_on':
    case 'auto_turn_off': {
      const actuator = thingField(block, 'ACT', c, 'machine')
      return actuator ? { op: block.type === 'auto_turn_on' ? 'turn_on' : 'turn_off', actuator } : null
    }
    case 'auto_set_level': {
      const actuator = thingField(block, 'ACT', c, 'machine')
      const level = value(block, 'LEVEL', c, depth, 'level')
      return actuator && level ? { op: 'set_level', actuator, level } : null
    }
    case 'auto_set_state': {
      const actuator = thingField(block, 'ACT', c, 'machine')
      const state = thingField(block, 'STATE', c, 'state')
      return actuator && state ? { op: 'set_state', actuator, state } : null
    }
    case 'auto_wait': return one('wait', 'secs', 'SECS', 'time')
    case 'auto_every': {
      const secs = value(block, 'SECS', c, depth, 'time')
      return secs ? { op: 'every', secs, body: body(block, 'DO', c, depth) } : null
    }
    case 'auto_forever': return { op: 'forever', body: body(block, 'DO', c, depth) }
    case 'auto_repeat': {
      const count = value(block, 'TIMES', c, depth, 'count')
      return count ? { op: 'repeat', count, body: body(block, 'DO', c, depth) } : null
    }
    case 'auto_repeat_until': {
      const cond = value(block, 'COND', c, depth, 'condition')
      return cond ? { op: 'repeat_until', cond, body: body(block, 'DO', c, depth) } : null
    }
    case 'auto_if':
    case 'auto_if_else': {
      const cond = value(block, 'COND', c, depth, 'condition')
      if (!cond) return null
      const branches = [{ cond, body: body(block, 'DO', c, depth) }]
      let orelse = null
      if (block.type === 'auto_if_else') {
        orelse = body(block, 'ELSE', c, depth)
        // "else" holding just one if/else-if block is an "else if" (the same program, and what the Python text shows).
        while (orelse && orelse.length === 1 && orelse[0].op === 'if') {
          const inner = orelse[0]
          branches.push(...inner.branches)
          orelse = inner.orelse
        }
      }
      return { op: 'if', branches, orelse }
    }
    case 'auto_call': {
      const name = nameField(block, c, 'function')
      return name ? { op: 'call', name } : null
    }
    case 'auto_set': {
      const name = nameField(block, c, 'variable')
      const v = value(block, 'VALUE', c, depth, 'value')
      return name && v ? { op: 'set', name, value: v } : null
    }
    case 'auto_define':
    case 'robot_start':
      c.error(block.id, 'misplaced', `The "${shortName(block)}" block cannot go inside other blocks.`)
      return null
    default:
      c.error(block.id, 'unknown_block', `I don't know the block "${String(block.type).slice(0, 40)}".`)
      return null
  }
}

/** @param {object} state what Blockly.serialization.workspaces.save() returned */
export function compileBlocks(state) {
  const c = new Collector()
  const program = emptyProgram()
  try {
    const tops = isObj(state) && Array.isArray(state.blocks?.blocks) ? state.blocks.blocks : []
    let started = false
    let loose = 0
    for (const top of tops) {
      if (!isObj(top)) continue
      if (top.type === 'robot_start') {
        if (started) {
          c.error(top.id, 'two_starts', 'There are two "when run" blocks. Keep one.')
          continue
        }
        started = true
        program.main = stack(top.next?.block ?? null, c, 0)
      } else if (top.type === 'auto_define') {
        const name = nameField(top, c, 'function')
        if (!name) continue
        if (program.functions[name]) {
          c.error(top.id, 'duplicate_function', `The function "${name}" is defined twice.`)
          continue
        }
        program.functions[name] = { id: String(top.id ?? name), body: body(top, 'BODY', c, 0) }
      } else {
        loose++
      }
    }
    if (!started) c.error(null, 'no_start', 'The program needs the "when run" block.')
    if (loose > 0) c.warnings.push({ code: 'loose_blocks', count: loose, message: `${loose} block${loose === 1 ? ' is' : 's are'} not connected to "when run" and will not run.` })
    const calls = []
    const collectCalls = (list) => {
      for (const s of list) {
        if (s.op === 'call') calls.push({ name: s.name, id: s.id })
        if (s.op === 'repeat' || s.op === 'repeat_until' || s.op === 'forever' || s.op === 'every') collectCalls(s.body)
        if (s.op === 'if') { for (const b of s.branches) collectCalls(b.body); if (s.orelse) collectCalls(s.orelse) }
      }
    }
    collectCalls(program.main)
    for (const f of Object.values(program.functions)) collectCalls(f.body)
    for (const call of calls) if (!program.functions[call.name]) c.error(call.id, 'unknown_function', `There is no function called "${call.name}". Define it first.`)
    if (c.errors.length === 0) for (const e of checkTypes(program)) c.error(e.id, e.code, e.message)
  } catch {
    c.error(null, 'bad_program', 'These blocks could not be read.')
  }
  return { program, errors: c.errors, warnings: c.warnings }
}
