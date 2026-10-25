// The navigation program model (the continuous robot). Blocks OR Python-like text both compile to this one plain-data AST, and
// only this AST is interpreted (engine.js). It follows the conventions of the grid robot's AST (../robot/ast.js): ids are block
// ids or "L<line>", and a program has `functions` and `main`. There is no eval and no Function constructor anywhere.
//
//   Program    { functions: { [name]: { id, body: Stmt[] } }, main: Stmt[] }
//   Stmt       { op, id, ... }
//     set_speed { left: Expr, right: Expr }     drive { speed: Expr }     stop     lamp { level: Expr }
//     move { cm: Expr }     turn { deg: Expr }     wait { secs: Expr }       (these three take time: the robot keeps going until they finish)
//     forever { body }      repeat { count: Expr, var?, body }      repeat_until { cond: Expr, body }
//     if { branches: [{ cond, body }], orelse: Stmt[] | null }      call { name }      set { name, value: Expr }
//   Expr       { k, ... }
//     num { v }   bool { v }   var { name }   sense { name }   neg { a }   bin { op: + - * /, a, b }
//     cmp { op, a, b }   not { a }   logic { op: "and" | "or", a, b }   fn { name: clamp|abs|min|max, args }
//
// Pure functions only: this folder is copied into the marker image as well.

export const COMMANDS = ['set_speed', 'drive', 'move', 'turn', 'stop', 'wait', 'lamp']
/** Sensor readings. The ones the robot does not carry are an error when the program runs. */
export const SENSES = ['distance', 'distance_left', 'distance_right', 'line_left', 'line_center', 'line_right', 'bumper', 'light', 'heading', 'time']
export const BOOL_SENSES = ['bumper']
export const FUNCTIONS = { clamp: 3, abs: 1, min: 2, max: 2 }
export const COMPARISONS = ['==', '!=', '<', '<=', '>', '>=']
export const MAX_NUMBER = 1_000_000
export const MAX_LITERAL = 100_000

/** Every block a task may allow (short names; the Blockly types are `nav_<name>`). */
export const BLOCK_NAMES = [
  'set_speed', 'drive', 'move', 'turn', 'stop', 'wait', 'lamp',
  'forever', 'repeat', 'repeat_until', 'if', 'if_else',
  'define', 'call',
  'distance', 'distance_left', 'distance_right', 'line_left', 'line_center', 'line_right', 'bumper', 'light', 'heading', 'time',
  'set', 'var', 'number', 'bool', 'compare', 'arith', 'not', 'and_or', 'clamp', 'abs', 'min_max',
]

export const NAME = /^[a-z_][a-z0-9_]{0,29}$/
export const RESERVED = new Set([
  ...COMMANDS, ...SENSES, ...Object.keys(FUNCTIONS), 'def', 'if', 'elif', 'else', 'for', 'while', 'in', 'not', 'and', 'or', 'True', 'False',
  'range', 'pass', 'return', 'None', 'import', 'from', 'class', 'lambda', 'print', 'input', 'eval', 'exec', 'break', 'continue', 'global', 'forever',
])

export const emptyProgram = () => ({ functions: {}, main: [] })

/** What a workspace holds before the student adds anything: the "when run" block, which cannot be deleted. */
export const emptyBlocks = () => ({ blocks: { languageVersion: 0, blocks: [{ type: 'robot_start', id: 'start', x: 24, y: 24, deletable: false }] } })

/** Every statement node, depth first (main first, then each function in name order). */
export function* statements(program) {
  function* walk(list) {
    for (const s of list) {
      yield s
      if (s.op === 'repeat' || s.op === 'repeat_until' || s.op === 'forever') yield* walk(s.body)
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
    case 'set_speed': return [s.left, s.right]
    case 'drive': return [s.speed]
    case 'move': return [s.cm]
    case 'turn': return [s.deg]
    case 'wait': return [s.secs]
    case 'lamp': return [s.level]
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

/** The short names of the blocks a program needs (a number block is always allowed, so it is not listed). */
export function blocksUsed(program) {
  const used = new Set()
  for (const s of statements(program)) {
    if (s.op === 'if') used.add(s.orelse !== null || s.branches.length > 1 ? 'if_else' : 'if')
    else used.add(s.op)
    for (const root of exprsOf(s)) {
      for (const e of subExprs(root)) {
        switch (e.k) {
          case 'var': used.add('var'); break
          case 'bool': used.add('bool'); break
          case 'sense': used.add(e.name); break
          case 'not': used.add('not'); break
          case 'cmp': used.add('compare'); break
          case 'bin': used.add('arith'); break
          case 'neg': used.add('arith'); break
          case 'logic': used.add('and_or'); break
          case 'fn': used.add(e.name === 'min' || e.name === 'max' ? 'min_max' : e.name); break
          default: break
        }
      }
    }
  }
  if (Object.keys(program.functions).length) used.add('define')
  return used
}

export const usesLoop = (program) => [...statements(program)].some((s) => s.op === 'repeat' || s.op === 'repeat_until' || s.op === 'forever')
export const usesConditional = (program) => [...statements(program)].some((s) => s.op === 'if')
export const usesFunction = (program) => Object.keys(program.functions).length > 0 && [...statements(program)].some((s) => s.op === 'call')
export const usesSense = (program, names) => [...statements(program)].some((s) => exprsOf(s).some((root) => [...subExprs(root)].some((e) => e.k === 'sense' && names.includes(e.name))))

/**
 * "A proportional term": a multiplication where one side comes from a sensor reading (directly, or through a variable that was
 * set from one). That is what `speed = base + gain * error` looks like.
 */
export function usesProportional(program) {
  const tainted = new Set()
  const hasSense = (root) => [...subExprs(root)].some((e) => e.k === 'sense' || (e.k === 'var' && tainted.has(e.name)))
  const sets = [...statements(program)].filter((s) => s.op === 'set')
  for (let pass = 0; pass < 8; pass++) {
    let grew = false
    for (const s of sets) if (!tainted.has(s.name) && hasSense(s.value)) { tainted.add(s.name); grew = true }
    if (!grew) break
  }
  return [...statements(program)].some((s) => exprsOf(s).some((root) => [...subExprs(root)].some((e) => e.k === 'bin' && e.op === '*' && (hasSense(e.a) || hasSense(e.b)))))
}

// ---- a light type check: numbers and yes/no values must not be mixed up (the engine checks again while running) ----------
const typeOfExpr = (e) => {
  switch (e.k) {
    case 'num': case 'neg': case 'bin': case 'fn': return 'num'
    case 'sense': return BOOL_SENSES.includes(e.name) ? 'bool' : 'num'
    case 'bool': case 'not': case 'cmp': case 'logic': return 'bool'
    default: return 'any'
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
      default: for (const e of exprsOf(s)) need(e, 'num', s.id, s.op)
    }
  }
  return errors
}
