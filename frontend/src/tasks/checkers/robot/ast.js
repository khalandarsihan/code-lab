// The robot program model. A student program is blocks OR Python-like text; BOTH compile to this one plain-data AST,
// and only this AST is ever interpreted (engine.js). There is no eval, no Function constructor and no way for a student
// to put anything into the AST that is not one of the node kinds below.
//
//   Program    { functions: { [name]: { id, body: Stmt[] } }, main: Stmt[] }
//   Stmt       { op, id, ... }   id = the block id (blocks) or "L<line>" (text), used to highlight what is running
//     move_forward { n: Expr }            turn_left   turn_right   pick_up   put_down   wait
//     repeat       { count: Expr, var?: string, body: Stmt[] }
//     repeat_until { cond: Expr, body: Stmt[] }
//     if           { branches: [{ cond: Expr, body: Stmt[] }], orelse: Stmt[] | null }     (if / else if / else)
//     call         { name }       set { name, value: Expr }
//   Expr       { k, ... }
//     int { v }   bool { v }   var { name }   sense { name }   facing { dir }   not { a }
//     cmp { op, a, b }  (== != < <= > >=)   add { op: "+" | "-", a, b }
//
// Pure functions only: this folder is copied into the marker image as well.

export const COMMANDS = ['move_forward', 'turn_left', 'turn_right', 'pick_up', 'put_down', 'wait']
export const SENSES = ['front_is_clear', 'wall_ahead', 'on_goal', 'on_item', 'has_item']
export const DIRECTIONS = ['north', 'east', 'south', 'west']
export const COMPARISONS = ['==', '!=', '<', '<=', '>', '>=']
export const MAX_INT = 1_000_000

/** Every block a task may allow (short names; the Blockly types are `robot_<name>`). */
export const BLOCK_NAMES = [
  'move_forward', 'turn_left', 'turn_right', 'pick_up', 'put_down', 'wait',
  'repeat', 'repeat_until', 'if', 'if_else',
  'define', 'call',
  'front_is_clear', 'wall_ahead', 'on_goal', 'on_item', 'has_item', 'facing',
  'set', 'var', 'number', 'bool', 'compare', 'not', 'add',
]

/** The short names of the blocks a program needs (a number block is always allowed, so it is not listed). */
export function blocksUsed(program) {
  const used = new Set()
  const expr = (e) => {
    switch (e.k) {
      case 'var': used.add('var'); break
      case 'bool': used.add('bool'); break
      case 'sense': used.add(e.name); break
      case 'facing': used.add('facing'); break
      case 'not': used.add('not'); expr(e.a); break
      case 'cmp': used.add('compare'); expr(e.a); expr(e.b); break
      case 'add': used.add('add'); expr(e.a); expr(e.b); break
      default: break
    }
  }
  for (const s of statements(program)) {
    if (s.op === 'repeat') { used.add('repeat'); expr(s.count) }
    else if (s.op === 'repeat_until') { used.add('repeat_until'); expr(s.cond) }
    else if (s.op === 'if') { used.add(s.orelse !== null || s.branches.length > 1 ? 'if_else' : 'if'); for (const b of s.branches) expr(b.cond) }
    else if (s.op === 'set') { used.add('set'); expr(s.value) }
    else if (s.op === 'move_forward') { used.add('move_forward'); expr(s.n) }
    else used.add(s.op)
  }
  if (Object.keys(program.functions).length) used.add('define')
  return used
}

/** What a workspace holds before the student adds anything: the "when run" block, which cannot be deleted. */
export const emptyBlocks = () => ({ blocks: { languageVersion: 0, blocks: [{ type: 'robot_start', id: 'start', x: 24, y: 24, deletable: false }] } })

/** Python words and our own words that a function or variable may not be called. */
export const RESERVED = new Set([
  ...COMMANDS, ...SENSES, 'facing', 'range', 'def', 'if', 'elif', 'else', 'for', 'while', 'in', 'not', 'and', 'or', 'True', 'False',
  'pass', 'return', 'None', 'import', 'from', 'class', 'lambda', 'print', 'input', 'eval', 'exec', 'break', 'continue', 'global',
])
export const NAME = /^[a-z_][a-z0-9_]{0,29}$/

/** Number of statements (the "blocks used" metric): every statement node, including those inside loops, ifs and functions. */
export function countStatements(program) {
  let n = 0
  const walk = (list) => {
    for (const s of list) {
      n++
      if (s.op === 'repeat' || s.op === 'repeat_until') walk(s.body)
      else if (s.op === 'if') {
        for (const b of s.branches) walk(b.body)
        if (s.orelse) walk(s.orelse)
      }
    }
  }
  walk(program.main)
  for (const f of Object.values(program.functions)) {
    n++ // the "define" block itself
    walk(f.body)
  }
  return n
}

/** Every statement node, depth first (main first, then each function in name order). */
export function* statements(program) {
  function* walk(list) {
    for (const s of list) {
      yield s
      if (s.op === 'repeat' || s.op === 'repeat_until') yield* walk(s.body)
      else if (s.op === 'if') {
        for (const b of s.branches) yield* walk(b.body)
        if (s.orelse) yield* walk(s.orelse)
      }
    }
  }
  yield* walk(program.main)
  for (const name of Object.keys(program.functions).sort()) yield* walk(program.functions[name].body)
}

export const usesLoop = (program) => [...statements(program)].some((s) => s.op === 'repeat' || s.op === 'repeat_until')
export const usesConditional = (program) => [...statements(program)].some((s) => s.op === 'if')
export const usesFunction = (program) => Object.keys(program.functions).length > 0 && [...statements(program)].some((s) => s.op === 'call')
export const loopCount = (program) => [...statements(program)].filter((s) => s.op === 'repeat' || s.op === 'repeat_until').length

export const emptyProgram = () => ({ functions: {}, main: [] })

// ---- a light type check: numbers and yes/no values must not be mixed up (the engine checks again while running) ----------
const typeOfExpr = (e) => {
  switch (e.k) {
    case 'int': case 'add': return 'int'
    case 'bool': case 'sense': case 'facing': case 'not': case 'cmp': return 'bool'
    default: return 'any' // a variable could hold either
  }
}
const kindWord = (t) => (t === 'int' ? 'a number' : 'a yes/no question')

/** Returns [{ id, code, message }] for expressions used where the other kind of value is needed. */
export function checkTypes(program) {
  const errors = []
  const need = (e, wanted, id, where) => {
    const got = typeOfExpr(e)
    if (got !== 'any' && got !== wanted) errors.push({ id, code: 'type_mismatch', message: `${where} needs ${kindWord(wanted)} but this is ${kindWord(got)}.` })
    inside(e, id)
  }
  const inside = (e, id) => {
    if (e.k === 'not') need(e.a, 'bool', id, '"not"')
    else if (e.k === 'cmp') { need(e.a, 'int', id, 'A comparison'); need(e.b, 'int', id, 'A comparison') }
    else if (e.k === 'add') { need(e.a, 'int', id, 'Adding'); need(e.b, 'int', id, 'Adding') }
  }
  const walk = (list) => {
    for (const s of list) {
      if (s.op === 'move_forward') need(s.n, 'int', s.id, 'move_forward')
      else if (s.op === 'repeat') { need(s.count, 'int', s.id, 'repeat'); walk(s.body) }
      else if (s.op === 'repeat_until') { need(s.cond, 'bool', s.id, 'The condition'); walk(s.body) }
      else if (s.op === 'if') { for (const b of s.branches) { need(b.cond, 'bool', s.id, 'The condition'); walk(b.body) } if (s.orelse) walk(s.orelse) }
      else if (s.op === 'set') inside(s.value, s.id)
    }
  }
  walk(program.main)
  for (const f of Object.values(program.functions)) walk(f.body)
  return errors
}
