// The deterministic robot simulator. It runs the AST (ast.js) one step at a time and returns the whole trace, so the page can
// animate it and the marker can judge it. No randomness, no clock, no eval and no Function constructor: the only code that
// runs is this file, whatever the student wrote. Termination is guaranteed by five hard limits (see LIMITS).
import { MAX_INT, countStatements, loopCount } from './ast.js'
import { DELTA, LEFT_OF, RIGHT_OF, normalizeWorld } from './world.js'

export const LIMITS = Object.freeze({
  maxOps: 100_000, // statements and conditions evaluated, whatever they do
  maxLoopIterations: 1000, // times any one loop may go round (and the biggest "repeat" count)
  maxCallDepth: 12, // functions calling functions
})

class Stop extends Error {
  constructor(end, code, message, stmt) {
    super(message)
    this.end = end
    this.code = code
    this.stmt = stmt ?? null
  }
}

/**
 * @param {object} program the AST from compileBlocks / parseText
 * @param {object} worldInput a world (see world.js), canonical or shorthand
 * @returns {{ frames: object[], outcome: object, metrics: object, world: object }}
 */
export function runProgram(program, worldInput) {
  const world = normalizeWorld(worldInput)
  const stepLimit = world.stepLimit
  const wall = new Set(world.walls.map((p) => `${p.x},${p.y}`))
  const doorCells = new Set(world.doors.map((p) => `${p.x},${p.y}`))
  const dropCells = new Set(world.dropZones.map((p) => `${p.x},${p.y}`))
  const itemsTotal = world.items.filter((i) => i.kind === 'item').length

  const robot = { x: world.start.x, y: world.start.y, dir: world.start.dir }
  const things = world.items.map((i) => ({ ...i, held: false, picked: false })) // items and keys; position is where it lies when not held
  const held = [] // thing ids, in the order picked up
  const openDoors = new Set()
  const vars = new Map()
  const stats = { steps: 0, ops: 0, loopIterations: 0, calls: 0, deepestCall: 0 }
  const notes = []
  let crash = null
  let currentStmt = null

  const frames = []
  const pushFrame = (event, stmt, extra = {}) =>
    frames.push({
      step: stats.steps, event, stmt: stmt ?? null, x: robot.x, y: robot.y, dir: robot.dir,
      held: [...held], items: things.filter((t) => !t.held).map((t) => [t.id, t.x, t.y]), doors: [...openDoors], ...extra,
    })
  pushFrame('start', null)

  const hasKey = () => held.some((id) => things[id].kind === 'key')
  const front = () => {
    const [dx, dy] = DELTA[robot.dir]
    return { x: robot.x + dx, y: robot.y + dy }
  }
  const blockedReason = (p) => {
    if (p.x < 0 || p.y < 0 || p.x >= world.width || p.y >= world.height) return 'edge'
    if (wall.has(`${p.x},${p.y}`)) return 'wall'
    if (doorCells.has(`${p.x},${p.y}`) && !openDoors.has(`${p.x},${p.y}`) && !hasKey()) return 'door'
    return null
  }
  const atGoal = () => world.goal !== null && robot.x === world.goal.x && robot.y === world.goal.y
  const itemsHere = () => things.filter((t) => !t.held && t.x === robot.x && t.y === robot.y)

  const spend = (stmt) => {
    if (stats.steps >= stepLimit) throw new Stop('out_of_steps', 'out_of_steps', `The robot used all ${stepLimit} steps.`, stmt)
    stats.steps++
  }

  // ---- expressions ----------------------------------------------------------
  const asInt = (v, stmt, what) => {
    if (typeof v !== 'number') throw new Stop('error', 'type', `${what} needs a number but got a yes/no value.`, stmt)
    return v
  }
  const asBool = (v, stmt, what) => {
    if (typeof v !== 'boolean') throw new Stop('error', 'type', `${what} needs a yes/no question but got a number.`, stmt)
    return v
  }
  function evaluate(e, stmt) {
    if (++stats.ops > LIMITS.maxOps) throw new Stop('error', 'too_long', 'The program does too much work. Make it shorter.', stmt)
    switch (e.k) {
      case 'int': return e.v
      case 'bool': return e.v
      case 'var':
        if (!vars.has(e.name)) throw new Stop('error', 'unknown_variable', `The variable "${e.name}" has no value yet. Set it first, like ${e.name} = 0.`, stmt)
        return vars.get(e.name)
      case 'sense':
        if (e.name === 'front_is_clear') return blockedReason(front()) === null
        if (e.name === 'wall_ahead') return blockedReason(front()) !== null
        if (e.name === 'on_goal') return atGoal()
        if (e.name === 'on_item') return itemsHere().length > 0
        return held.length > 0
      case 'facing': return robot.dir === e.dir
      case 'not': return !asBool(evaluate(e.a, stmt), stmt, '"not"')
      case 'cmp': {
        const a = asInt(evaluate(e.a, stmt), stmt, 'A comparison')
        const b = asInt(evaluate(e.b, stmt), stmt, 'A comparison')
        return e.op === '==' ? a === b : e.op === '!=' ? a !== b : e.op === '<' ? a < b : e.op === '<=' ? a <= b : e.op === '>' ? a > b : a >= b
      }
      case 'add': {
        const a = asInt(evaluate(e.a, stmt), stmt, 'Adding')
        const b = asInt(evaluate(e.b, stmt), stmt, 'Adding')
        const r = e.op === '+' ? a + b : a - b
        if (Math.abs(r) > MAX_INT * 1000) throw new Stop('error', 'too_big', 'A number got too big.', stmt)
        return r
      }
      default: throw new Stop('error', 'bad_program', 'This program cannot be run.', stmt)
    }
  }

  // ---- actions --------------------------------------------------------------
  function moveOne(stmt) {
    spend(stmt)
    const target = front()
    const reason = blockedReason(target)
    if (reason) {
      crash = { step: stats.steps, x: target.x, y: target.y, from: { x: robot.x, y: robot.y }, reason }
      pushFrame('crash', stmt, { crash })
      throw new Stop('crashed', reason, '', stmt)
    }
    if (doorCells.has(`${target.x},${target.y}`)) openDoors.add(`${target.x},${target.y}`)
    robot.x = target.x
    robot.y = target.y
    pushFrame('move', stmt)
  }
  function pickUp(stmt) {
    spend(stmt)
    const here = itemsHere()
    if (here.length === 0) { notes.push({ step: stats.steps, code: 'pick_none', stmt }); pushFrame('pick_none', stmt); return }
    if (held.length >= world.capacity) { notes.push({ step: stats.steps, code: 'pick_full', stmt }); pushFrame('pick_full', stmt); return }
    const thing = here.sort((a, b) => a.id - b.id)[0]
    thing.held = true
    thing.picked = true
    held.push(thing.id)
    pushFrame('pick', stmt)
  }
  function putDown(stmt) {
    spend(stmt)
    if (held.length === 0) { notes.push({ step: stats.steps, code: 'drop_none', stmt }); pushFrame('drop_none', stmt); return }
    const thing = things[held.pop()]
    thing.held = false
    thing.x = robot.x
    thing.y = robot.y
    pushFrame('drop', stmt)
  }

  // ---- statements -----------------------------------------------------------
  let depth = 0
  function runList(list) {
    for (const s of list) runStatement(s)
  }
  function runStatement(s) {
    if (++stats.ops > LIMITS.maxOps) throw new Stop('error', 'too_long', 'The program does too much work. Make it shorter.', s.id)
    currentStmt = s.id
    switch (s.op) {
      case 'move_forward': {
        const n = asInt(evaluate(s.n, s.id), s.id, 'move_forward')
        if (n < 0 || n > LIMITS.maxLoopIterations) throw new Stop('error', 'bad_count', `move_forward(${n}) is not allowed here. Use a small whole number.`, s.id)
        for (let i = 0; i < n; i++) moveOne(s.id)
        return
      }
      case 'turn_left': spend(s.id); robot.dir = LEFT_OF[robot.dir]; pushFrame('turn', s.id); return
      case 'turn_right': spend(s.id); robot.dir = RIGHT_OF[robot.dir]; pushFrame('turn', s.id); return
      case 'pick_up': pickUp(s.id); return
      case 'put_down': putDown(s.id); return
      case 'wait': spend(s.id); pushFrame('wait', s.id); return
      case 'repeat': {
        const n = asInt(evaluate(s.count, s.id), s.id, 'repeat')
        if (n < 0 || n > LIMITS.maxLoopIterations) throw new Stop('error', 'bad_count', `A loop that repeats ${n} times is not allowed. The most is ${LIMITS.maxLoopIterations}.`, s.id)
        for (let i = 0; i < n; i++) {
          if (s.var) vars.set(s.var, i)
          stats.loopIterations++
          runList(s.body)
        }
        return
      }
      case 'repeat_until': {
        const seen = new Set()
        for (let i = 0; ; i++) {
          if (asBool(evaluate(s.cond, s.id), s.id, '"repeat until"')) return
          if (i >= LIMITS.maxLoopIterations) throw new Stop('infinite_loop', 'iterations', 'This loop went round too many times and never ended.', s.id)
          // The same robot, items and variables as at the start of an earlier turn round: it would repeat forever.
          const key = `${robot.x},${robot.y},${robot.dir}|${held.join()}|${things.map((t) => (t.held ? 'h' : `${t.x},${t.y}`)).join(';')}|${[...vars].map(([k, v]) => `${k}=${v}`).join(',')}`
          if (seen.has(key)) throw new Stop('infinite_loop', 'repeats', 'This loop does the same thing again and again, so it never ends.', s.id)
          seen.add(key)
          stats.loopIterations++
          runList(s.body)
        }
      }
      case 'if': {
        for (const b of s.branches) {
          if (asBool(evaluate(b.cond, s.id), s.id, '"if"')) return runList(b.body)
        }
        if (s.orelse) runList(s.orelse)
        return
      }
      case 'call': {
        const fn = program.functions[s.name]
        if (!fn) throw new Stop('error', 'unknown_function', `There is no function called "${s.name}".`, s.id)
        if (depth >= LIMITS.maxCallDepth) throw new Stop('error', 'too_deep', `Functions are calling each other too many times (the limit is ${LIMITS.maxCallDepth}).`, s.id)
        depth++
        stats.calls++
        stats.deepestCall = Math.max(stats.deepestCall, depth)
        try { runList(fn.body) } finally { depth-- }
        return
      }
      case 'set': {
        const v = evaluate(s.value, s.id)
        vars.set(s.name, v)
        return
      }
      default: throw new Stop('error', 'bad_program', 'This program cannot be run.', s.id)
    }
  }

  let end = 'finished'
  let stop = null
  try {
    runList(program.main)
  } catch (e) {
    if (!(e instanceof Stop)) {
      // A program that overflows the JS stack (nesting far beyond the limits) is also just an error.
      stop = new Stop('error', 'internal', 'This program could not be run.', currentStmt)
    } else stop = e
    end = stop.end
  }

  const pickedUp = things.filter((t) => t.kind === 'item' && t.picked).length
  const delivered = things.filter((t) => t.kind === 'item' && !t.held && dropCells.has(`${t.x},${t.y}`)).length
  const outcome = {
    end,
    code: stop?.code ?? null,
    message: stop?.message ?? '',
    stmt: stop?.stmt ?? null,
    atGoal: atGoal(),
    reachedGoal: atGoal(),
    itemsTotal,
    itemsPickedUp: pickedUp,
    collectedAll: itemsTotal > 0 && pickedUp === itemsTotal,
    itemsDelivered: delivered,
    deliveredAll: itemsTotal > 0 && delivered === itemsTotal,
    crash,
    notes,
    position: { x: robot.x, y: robot.y, dir: robot.dir },
  }
  const metrics = {
    steps: stats.steps,
    blocks: countStatements(program),
    loops: loopCount(program),
    loopIterations: stats.loopIterations,
    calls: stats.calls,
    ops: stats.ops,
  }
  return { frames, outcome, metrics, world }
}
