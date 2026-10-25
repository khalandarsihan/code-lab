// AST -> Blockly workspace JSON: the opposite of compile.js. It lets a lesson author write a starter or a solution as text
// and still show it as blocks (and lets a mixed "blocks or text" task move a student's program from one to the other).
// Returns null when the program uses something blocks cannot show (for example move_forward(n) with a variable).
import { emptyBlocks } from './ast.js'

class Unrepresentable extends Error {}

export function programToBlocks(program) {
  let counter = 0
  const id = () => `b${++counter}`
  const lit = (e, what) => {
    if (e.k !== 'int') throw new Unrepresentable(what)
    return e.v
  }
  const value = (e) => {
    const base = { id: id() }
    switch (e.k) {
      case 'int': return { ...base, type: 'robot_number', fields: { NUM: e.v } }
      case 'bool': return { ...base, type: 'robot_bool', fields: { VALUE: e.v ? 'true' : 'false' } }
      case 'var': return { ...base, type: 'robot_var', fields: { NAME: e.name } }
      case 'sense': return { ...base, type: `robot_${e.name}` }
      case 'facing': return { ...base, type: 'robot_facing', fields: { DIR: e.dir } }
      case 'not': return { ...base, type: 'robot_not', inputs: { A: { block: value(e.a) } } }
      case 'cmp': return { ...base, type: 'robot_compare', fields: { OP: e.op }, inputs: { A: { block: value(e.a) }, B: { block: value(e.b) } } }
      case 'add': return { ...base, type: 'robot_add', fields: { OP: e.op }, inputs: { A: { block: value(e.a) }, B: { block: value(e.b) } } }
      default: throw new Unrepresentable('expression')
    }
  }
  const chain = (list) => {
    let first = null
    let last = null
    for (const s of list) {
      const block = statement(s)
      if (!block) continue
      if (!first) first = block
      else last.next = { block }
      last = block
    }
    return first
  }
  const body = (list) => {
    const first = chain(list)
    return first ? { block: first } : undefined
  }
  const inputs = (obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined))
  function ifBlock(branches, orelse) {
    const [head, ...rest] = branches
    const needsElse = rest.length > 0 || orelse !== null
    const block = { id: id(), type: needsElse ? 'robot_if_else' : 'robot_if', inputs: inputs({ COND: { block: value(head.cond) }, DO: body(head.body) }) }
    if (needsElse) {
      const inner = rest.length > 0 ? { block: ifBlock(rest, orelse) } : body(orelse)
      if (inner) block.inputs.ELSE = inner
    }
    return block
  }
  function statement(s) {
    const base = { id: id() }
    switch (s.op) {
      case 'move_forward': return { ...base, type: 'robot_move_forward', fields: { N: lit(s.n, 'move_forward') } }
      case 'turn_left': case 'turn_right': case 'pick_up': case 'put_down': case 'wait': return { ...base, type: `robot_${s.op}` }
      case 'repeat':
        if (s.var) throw new Unrepresentable('loop counter')
        return { ...base, type: 'robot_repeat', fields: { TIMES: lit(s.count, 'repeat') }, inputs: inputs({ DO: body(s.body) }) }
      case 'repeat_until': return { ...base, type: 'robot_repeat_until', inputs: inputs({ COND: { block: value(s.cond) }, DO: body(s.body) }) }
      case 'if': return ifBlock(s.branches, s.orelse)
      case 'call': return { ...base, type: 'robot_call', fields: { NAME: s.name } }
      case 'set': return { ...base, type: 'robot_set', fields: { NAME: s.name }, inputs: { VALUE: { block: value(s.value) } } }
      default: throw new Unrepresentable('statement')
    }
  }
  try {
    const state = emptyBlocks()
    const start = state.blocks.blocks[0]
    const main = chain(program.main)
    if (main) start.next = { block: main }
    let y = 160
    for (const [name, fn] of Object.entries(program.functions).sort(([a], [b]) => a.localeCompare(b))) {
      const top = { id: id(), type: 'robot_define', x: 24, y, fields: { NAME: name }, inputs: inputs({ BODY: body(fn.body) }) }
      state.blocks.blocks.push(top)
      y += 40 + 52 * (1 + fn.body.length)
    }
    return state
  } catch (e) {
    if (e instanceof Unrepresentable) return null
    throw e
  }
}
