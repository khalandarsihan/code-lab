// Automation AST -> Blockly workspace JSON: the opposite of compile.js. It lets a lesson author write a starter or a solution as
// text and still show it as blocks (and lets a mixed "blocks or text" task move a student's program from one to the other).
// Returns null when the program uses something blocks cannot show (for example a loop counter variable).
import { emptyBlocks } from './ast.js'

class Unrepresentable extends Error {}

export function programToBlocks(program) {
  let counter = 0
  const id = () => `b${++counter}`
  const value = (e) => {
    const base = { id: id() }
    const two = (type, fields, a, b) => ({ ...base, type, fields, inputs: { A: { block: value(a) }, B: { block: value(b) } } })
    switch (e.k) {
      case 'num': return { ...base, type: 'auto_number', fields: { NUM: e.v } }
      case 'bool': return { ...base, type: 'auto_bool', fields: { VALUE: e.v ? 'true' : 'false' } }
      case 'var': return { ...base, type: 'auto_var', fields: { NAME: e.name } }
      case 'sense': return { ...base, type: 'auto_sense', fields: { SENSOR: e.name } }
      case 'clock': return { ...base, type: `auto_${e.name}` }
      case 'not': return { ...base, type: 'auto_not', inputs: { A: { block: value(e.a) } } }
      case 'neg': return { ...base, type: 'auto_neg', inputs: { A: { block: value(e.a) } } }
      case 'logic': return two('auto_and_or', { OP: e.op }, e.a, e.b)
      case 'cmp': return two('auto_compare', { OP: e.op }, e.a, e.b)
      case 'bin': return two('auto_arith', { OP: e.op }, e.a, e.b)
      case 'fn':
        if (e.name === 'clamp') return { ...base, type: 'auto_clamp', inputs: { X: { block: value(e.args[0]) }, LO: { block: value(e.args[1]) }, HI: { block: value(e.args[2]) } } }
        if (e.name === 'abs') return { ...base, type: 'auto_abs', inputs: { X: { block: value(e.args[0]) } } }
        return two('auto_min_max', { OP: e.name }, e.args[0], e.args[1])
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
    const block = { id: id(), type: needsElse ? 'auto_if_else' : 'auto_if', inputs: inputs({ COND: { block: value(head.cond) }, DO: body(head.body) }) }
    if (needsElse) {
      const inner = rest.length > 0 ? { block: ifBlock(rest, orelse) } : body(orelse)
      if (inner) block.inputs.ELSE = inner
    }
    return block
  }
  function statement(s) {
    const base = { id: id() }
    const one = (type, input, e) => ({ ...base, type, inputs: { [input]: { block: value(e) } } })
    switch (s.op) {
      case 'turn_on': return { ...base, type: 'auto_turn_on', fields: { ACT: s.actuator } }
      case 'turn_off': return { ...base, type: 'auto_turn_off', fields: { ACT: s.actuator } }
      case 'set_level': return { ...base, type: 'auto_set_level', fields: { ACT: s.actuator }, inputs: { LEVEL: { block: value(s.level) } } }
      case 'set_state': return { ...base, type: 'auto_set_state', fields: { ACT: s.actuator, STATE: s.state } }
      case 'wait': return one('auto_wait', 'SECS', s.secs)
      case 'every': return { ...base, type: 'auto_every', inputs: inputs({ SECS: { block: value(s.secs) }, DO: body(s.body) }) }
      case 'forever': return { ...base, type: 'auto_forever', inputs: inputs({ DO: body(s.body) }) }
      case 'repeat':
        if (s.var) throw new Unrepresentable('loop counter')
        return { ...base, type: 'auto_repeat', inputs: inputs({ TIMES: { block: value(s.count) }, DO: body(s.body) }) }
      case 'repeat_until': return { ...base, type: 'auto_repeat_until', inputs: inputs({ COND: { block: value(s.cond) }, DO: body(s.body) }) }
      case 'if': return ifBlock(s.branches, s.orelse)
      case 'call': return { ...base, type: 'auto_call', fields: { NAME: s.name } }
      case 'set': return { ...base, type: 'auto_set', fields: { NAME: s.name }, inputs: { VALUE: { block: value(s.value) } } }
      default: throw new Unrepresentable('statement')
    }
  }
  try {
    const state = emptyBlocks()
    const start = state.blocks.blocks[0]
    const main = chain(program.main)
    if (main) start.next = { block: main }
    let y = 260
    for (const [name, fn] of Object.entries(program.functions).sort(([a], [b]) => a.localeCompare(b))) {
      const top = { id: id(), type: 'auto_define', x: 24, y, fields: { NAME: name }, inputs: inputs({ BODY: body(fn.body) }) }
      state.blocks.blocks.push(top)
      y += 60 + 60 * (1 + fn.body.length)
    }
    return state
  } catch (e) {
    if (e instanceof Unrepresentable) return null
    throw e
  }
}
