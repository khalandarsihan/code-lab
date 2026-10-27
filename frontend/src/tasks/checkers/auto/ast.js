// The automation program model (a control program for a simulated machine: a thermostat, a pump, a traffic light, an alarm).
// Blocks OR Python-like text both compile to this one plain-data AST, and only this AST is interpreted (engine.js). It follows
// the conventions of the robot ASTs (../nav/ast.js, ../robot/ast.js): ids are block ids or "L<line>", and a program has
// `functions` and `main`. There is no eval and no Function constructor anywhere.
//
//   Program    { functions: { [name]: { id, body: Stmt[] } }, main: Stmt[] }
//   Stmt       { op, id, ... }
//     turn_on { actuator }   turn_off { actuator }   set_level { actuator, level: Expr }   set_state { actuator, state: string }
//     wait { secs: Expr }                         (lets simulated time pass)
//     every { secs: Expr, body }                  (a timer: runs the body when `secs` seconds have passed since it last ran)
//     forever { body }      repeat { count: Expr, var?, body }      repeat_until { cond: Expr, body }     (a trip round a loop = one control tick)
//     if { branches: [{ cond, body }], orelse: Stmt[] | null }      call { name }      set { name, value: Expr }
//   Expr       { k, ... }
//     num { v }   bool { v }   var { name }   sense { name }   clock { name: "hour" | "elapsed" }   neg { a }
//     bin { op: + - * /, a, b }   cmp { op, a, b }   not { a }   logic { op: "and" | "or", a, b }   fn { name: clamp|abs|min|max, args }
//
// Names of sensors and actuators are plain text inside the program. They are checked against the machine (the environment)
// before the program runs (see `checkNames` in engine.js).
// Pure functions only: this folder is copied into the marker image as well.

export const COMMANDS = ['turn_on', 'turn_off', 'set_level', 'set_state', 'wait']
export const CLOCKS = ['hour', 'elapsed']
export const FUNCTIONS = { clamp: 3, abs: 1, min: 2, max: 2 }
export const COMPARISONS = ['==', '!=', '<', '<=', '>', '>=']
export const MAX_NUMBER = 1_000_000
export const MAX_LITERAL = 100_000
export const MAX_STRING = 30

/** Every block a task may allow (short names; the Blockly types are `auto_<name>`). */
export const BLOCK_NAMES = [
  'turn_on', 'turn_off', 'set_level', 'set_state', 'wait', 'every',
  'forever', 'repeat', 'repeat_until', 'if', 'if_else',
  'define', 'call',
  'sense', 'hour', 'elapsed',
  'set', 'var', 'number', 'bool', 'compare', 'arith', 'not', 'and_or', 'clamp', 'abs', 'min_max',
]

export const NAME = /^[a-z_][a-z0-9_]{0,29}$/
export const THING = /^[a-z][a-z0-9_]{0,29}$/ // the name of a sensor, an actuator, a state or a variable of the machine
export const RESERVED = new Set([
  ...COMMANDS, ...CLOCKS, ...Object.keys(FUNCTIONS), 'read_sensor', 'every', 'def', 'if', 'elif', 'else', 'for', 'while', 'in', 'not', 'and', 'or', 'True', 'False',
  'range', 'pass', 'return', 'None', 'import', 'from', 'class', 'lambda', 'print', 'input', 'eval', 'exec', 'break', 'continue', 'global', 'forever',
])

export const emptyProgram = () => ({ functions: {}, main: [] })

/** What a workspace holds before the student adds anything: the "when run" block, which cannot be deleted. */
export const emptyBlocks = () => ({ blocks: { languageVersion: 0, blocks: [{ type: 'robot_start', id: 'start', x: 24, y: 24, deletable: false }] } })

const isLoop = (s) => s.op === 'repeat' || s.op === 'repeat_until' || s.op === 'forever'
export const hasBody = (s) => isLoop(s) || s.op === 'every'

/** Every statement node, depth first (main first, then each function in name order). */
export function* statements(program) {
  function* walk(list) {
    for (const s of list) {
      yield s
      if (hasBody(s)) yield* walk(s.body)
      else if (s.op === 'if') {
        for (const b of s.branches) yield* walk(b.body)
        if (s.orelse) yield* walk(s.orelse)
      }
    }
  }
  yield* walk(program.main)
  for (const name of Object.keys(program.functions).sort()) yield* walk(program.functions[name].body)
}

/** Number of statements (the "blocks used" metric), counting each function definition as one. */
export const countStatements = (program) => [...statements(program)].length + Object.keys(program.functions).length

/** The expressions a statement holds directly. */
export function exprsOf(s) {
  switch (s.op) {
    case 'set_level': return [s.level]
    case 'wait': case 'every': return [s.secs]
    case 'repeat': return [s.count]
    case 'repeat_until': return [s.cond]
    case 'if': return s.branches.map((b) => b.cond)
    case 'set': return [s.value]
    default: return []
  }
}

/** Every expression node inside an expression (itself included). */
export function* subExprs(e) {
  yield e
  if (e.a) yield* subExprs(e.a)
  if (e.b) yield* subExprs(e.b)
  if (e.args) for (const a of e.args) yield* subExprs(a)
}

const allExprs = (program) => [...statements(program)].flatMap((s) => exprsOf(s).flatMap((root) => [...subExprs(root)]))

/** The short names of the blocks a program needs (a number block is always allowed, so it is not listed). */
export function blocksUsed(program) {
  const used = new Set()
  for (const s of statements(program)) {
    if (s.op === 'if') used.add(s.orelse !== null || s.branches.length > 1 ? 'if_else' : 'if')
    else used.add(s.op)
  }
  for (const e of allExprs(program)) {
    switch (e.k) {
      case 'var': used.add('var'); break
      case 'bool': used.add('bool'); break
      case 'sense': used.add('sense'); break
      case 'clock': used.add(e.name); break
      case 'not': used.add('not'); break
      case 'cmp': used.add('compare'); break
      case 'bin': case 'neg': used.add('arith'); break
      case 'logic': used.add('and_or'); break
      case 'fn': used.add(e.name === 'min' || e.name === 'max' ? 'min_max' : e.name); break
      default: break
    }
  }
  if (Object.keys(program.functions).length) used.add('define')
  return used
}

export const usesLoop = (program) => [...statements(program)].some(isLoop)
export const usesConditional = (program) => [...statements(program)].some((s) => s.op === 'if')
export const usesFunction = (program) => Object.keys(program.functions).length > 0 && [...statements(program)].some((s) => s.op === 'call')
export const usesTimer = (program) => [...statements(program)].some((s) => s.op === 'every' || s.op === 'wait')
export const usesVariable = (program) => [...statements(program)].some((s) => s.op === 'set')
/** The names of the sensors the program reads. */
export const sensorsUsed = (program) => [...new Set(allExprs(program).filter((e) => e.k === 'sense').map((e) => e.name))]
/** The names of the actuators the program commands. */
export const actuatorsUsed = (program) => [...new Set([...statements(program)].filter((s) => s.actuator).map((s) => s.actuator))]

// ---- a light type check: numbers and yes/no values must not be mixed up (the engine checks again while running) ----------
const typeOfExpr = (e) => {
  switch (e.k) {
    case 'num': case 'neg': case 'bin': case 'fn': case 'clock': return 'num'
    case 'bool': case 'not': case 'cmp': case 'logic': return 'bool'
    default: return 'any' // a variable, or a sensor (a sensor reading may be a number or a yes/no value)
  }
}
const kindWord = (t) => (t === 'num' ? 'a number' : 'a yes/no question')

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
    else if (e.k === 'logic') { need(e.a, 'bool', id, `"${e.op}"`); need(e.b, 'bool', id, `"${e.op}"`) }
    else if (e.k === 'cmp') { need(e.a, 'num', id, 'A comparison'); need(e.b, 'num', id, 'A comparison') }
    else if (e.k === 'bin') { need(e.a, 'num', id, 'Arithmetic'); need(e.b, 'num', id, 'Arithmetic') }
    else if (e.k === 'neg') need(e.a, 'num', id, 'A minus sign')
    else if (e.k === 'fn') for (const a of e.args) need(a, 'num', id, `${e.name}()`)
  }
  for (const s of statements(program)) {
    switch (s.op) {
      case 'repeat_until': need(s.cond, 'bool', s.id, 'The condition'); break
      case 'if': for (const b of s.branches) need(b.cond, 'bool', s.id, 'The condition'); break
      case 'set': inside(s.value, s.id); break
      case 'repeat': need(s.count, 'num', s.id, 'repeat'); break
      case 'wait': case 'every': need(s.secs, 'num', s.id, s.op); break
      case 'set_level': need(s.level, 'num', s.id, 'set_level'); break
      default: break
    }
  }
  return errors
}
