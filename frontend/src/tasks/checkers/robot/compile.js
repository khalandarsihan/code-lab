// Blocks -> AST. Reads the JSON that Blockly saves (Blockly.serialization.workspaces.save) WITHOUT loading Blockly, so the
// browser, `npm run verify-lessons` and the marker all compile a student's blocks with this one file.
//
// Only the "when run" block starts the program; blocks that are not connected to it are ignored (and reported as a warning).
// Each "define" block makes a function. Returns { program, errors: [{id, code, message}], warnings: [...] }; a program with
// errors must not be run. Hostile input (huge nesting, wrong shapes, unknown blocks) gives errors, never an exception.
import { COMPARISONS, DIRECTIONS, MAX_INT, NAME, RESERVED, checkTypes, emptyProgram } from './ast.js'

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

const STATEMENTS = {
  robot_move_forward: (b, c) => ({ op: 'move_forward', n: { k: 'int', v: intField(b, 'N', 1, c) } }),
  robot_turn_left: () => ({ op: 'turn_left' }),
  robot_turn_right: () => ({ op: 'turn_right' }),
  robot_pick_up: () => ({ op: 'pick_up' }),
  robot_put_down: () => ({ op: 'put_down' }),
  robot_wait: () => ({ op: 'wait' }),
}

function intField(block, name, fallback, c) {
  const v = block.fields?.[name]
  if (!Number.isInteger(v) || v < 0 || v > MAX_INT) {
    c.error(block.id, 'bad_number', 'A number block holds a whole number from 0 to 1,000,000.')
    return fallback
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
const shortName = (b) => String(b.type ?? '').replace(/^robot_/, '').replaceAll('_', ' ')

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
    case 'robot_number': return { k: 'int', v: intField(block, 'NUM', 0, c) }
    case 'robot_bool': return { k: 'bool', v: block.fields?.VALUE === 'true' || block.fields?.VALUE === true }
    case 'robot_var': {
      const name = nameField(block, c, 'variable')
      return name ? { k: 'var', name } : null
    }
    case 'robot_front_is_clear': return { k: 'sense', name: 'front_is_clear' }
    case 'robot_wall_ahead': return { k: 'sense', name: 'wall_ahead' }
    case 'robot_on_goal': return { k: 'sense', name: 'on_goal' }
    case 'robot_on_item': return { k: 'sense', name: 'on_item' }
    case 'robot_has_item': return { k: 'sense', name: 'has_item' }
    case 'robot_facing': {
      const dir = block.fields?.DIR
      if (!DIRECTIONS.includes(dir)) {
        c.error(block.id, 'bad_direction', 'Pick a direction for the "facing" block.')
        return null
      }
      return { k: 'facing', dir }
    }
    case 'robot_not': {
      const a = value(block, 'A', c, depth, 'condition')
      return a ? { k: 'not', a } : null
    }
    case 'robot_compare': {
      const op = block.fields?.OP
      const a = value(block, 'A', c, depth, 'value')
      const b = value(block, 'B', c, depth, 'value')
      if (!COMPARISONS.includes(op)) {
        c.error(block.id, 'bad_operator', 'Pick a comparison for the compare block.')
        return null
      }
      return a && b ? { k: 'cmp', op, a, b } : null
    }
    case 'robot_add': {
      const op = block.fields?.OP === '-' ? '-' : '+'
      const a = value(block, 'A', c, depth, 'number')
      const b = value(block, 'B', c, depth, 'number')
      return a && b ? { k: 'add', op, a, b } : null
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
  const simple = STATEMENTS[block.type]
  if (simple) return simple(block, c)
  switch (block.type) {
    case 'robot_repeat': {
      const count = intField(block, 'TIMES', 1, c)
      return { op: 'repeat', count: { k: 'int', v: count }, body: body(block, 'DO', c, depth) }
    }
    case 'robot_repeat_until': {
      const cond = value(block, 'COND', c, depth, 'condition')
      return cond ? { op: 'repeat_until', cond, body: body(block, 'DO', c, depth) } : null
    }
    case 'robot_if':
    case 'robot_if_else': {
      const cond = value(block, 'COND', c, depth, 'condition')
      if (!cond) return null
      const branches = [{ cond, body: body(block, 'DO', c, depth) }]
      let orelse = null
      if (block.type === 'robot_if_else') {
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
    case 'robot_call': {
      const name = nameField(block, c, 'function')
      return name ? { op: 'call', name } : null
    }
    case 'robot_set': {
      const name = nameField(block, c, 'variable')
      const v = value(block, 'VALUE', c, depth, 'value')
      return name && v ? { op: 'set', name, value: v } : null
    }
    case 'robot_define':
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
      } else if (top.type === 'robot_define') {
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
    const calls = new Set()
    const collectCalls = (list) => {
      for (const s of list) {
        if (s.op === 'call') calls.add({ name: s.name, id: s.id })
        if (s.op === 'repeat' || s.op === 'repeat_until') collectCalls(s.body)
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
