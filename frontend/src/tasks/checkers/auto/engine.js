// The control program interpreter. It runs the AST (ast.js) on the simulation (sim.js) and returns the whole trace, so the page
// can replay it and the marker can judge it. The program is a generator: each time it has to let time pass it yields, and the
// driver then steps the world by one control tick. Nothing here evaluates text, reads a clock or uses randomness (the arrivals and
// the sensor noise come from the environment's seed). Termination is guaranteed by hard limits (LIMITS) and by the environment's
// fixed number of ticks.
//
// What takes time: wait(), and the end of every trip round a loop (one control tick), so `while True:` runs once per tick, like
// a real controller. A command (turn_on ...) takes effect at once, but the machine only reacts when the tick is over.
// When the program ends by itself the machines keep the last commands until the scenario is over.
import { MAX_NUMBER, countStatements, emptyProgram } from './ast.js'
import { hourOf } from './env.js'
import { createSim } from './sim.js'

export const LIMITS = Object.freeze({
  maxOpsPerTick: 4000, // statements and operators evaluated without time passing
  maxTotalOps: 3_000_000,
  maxRepeat: 1000, // the biggest "repeat" count
  maxCallDepth: 12, // functions calling functions
})

class Stop extends Error {
  constructor(code, message, stmt) {
    super(message)
    this.code = code
    this.stmt = stmt ?? null
  }
}
const TICK = 1
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)

const list = (names) => names.map((n) => `"${n}"`).join(', ')

/**
 * Checks the names a program uses against the machine, before it runs: friendly errors with the line (or block id).
 * @returns {{ id, code, message, line? }[]}
 */
export function checkNames(program, env, api = null) {
  const errors = []
  const sensors = env.sensors.map((x) => x.name)
  const actuators = env.actuators.map((x) => x.name)
  const allowedSensors = api?.sensors ?? sensors
  const allowedActuators = api?.actuators ?? actuators
  const lineOf = (id) => (/^L\d+$/.test(String(id)) ? Number(String(id).slice(1)) : null)
  const add = (id, code, message, extra = {}) => {
    const line = lineOf(id)
    if (errors.length < 10) errors.push({ id, code, line, message: line ? `line ${line}: ${message}` : message, ...extra })
  }
  const nearest = (word, names) => names.find((n) => n.startsWith(word.slice(0, 3))) ?? null
  const checkExpr = (e, id) => {
    if (e.k === 'sense' && !sensors.includes(e.name)) {
      const guess = nearest(e.name, sensors)
      add(id, 'unknown_sensor', `There is no sensor called "${e.name}". The sensors here are ${list(sensors)}.${guess ? ` Did you mean "${guess}"?` : ''}`, { word: e.name, list: list(sensors), guess })
    } else if (e.k === 'sense' && !allowedSensors.includes(e.name)) add(id, 'sensor_not_allowed', `The sensor "${e.name}" is not part of this task. You can use ${list(allowedSensors)}.`, { word: e.name, list: list(allowedSensors) })
    for (const sub of [e.a, e.b, ...(e.args ?? [])]) if (sub) checkExpr(sub, id)
  }
  const visit = (stmts) => {
    for (const st of stmts) {
      for (const e of [st.level, st.secs, st.count, st.cond, st.value].filter(Boolean)) checkExpr(e, st.id)
      if (st.op === 'if') for (const b of st.branches) checkExpr(b.cond, st.id)
      if (st.actuator !== undefined) {
        const a = env.actuators.find((x) => x.name === st.actuator)
        if (!a) {
          const guess = nearest(st.actuator, actuators)
          add(st.id, 'unknown_actuator', `There is no machine called "${st.actuator}". The machines here are ${list(actuators)}.${guess ? ` Did you mean "${guess}"?` : ''}`, { word: st.actuator, list: list(actuators), guess })
        } else if (!allowedActuators.includes(st.actuator)) add(st.id, 'actuator_not_allowed', `The machine "${st.actuator}" is not part of this task. You can use ${list(allowedActuators)}.`, { word: st.actuator, list: list(allowedActuators) })
        else if (st.op === 'set_state' && a.kind !== 'choice') add(st.id, 'wrong_kind', `"${a.name}" has no states. Use turn_on, turn_off${a.kind === 'level' ? ' or set_level' : ''}.`, { word: a.name, sub: 'no_states', level: a.kind === 'level' })
        else if (st.op === 'set_state' && !a.states.includes(st.state)) add(st.id, 'unknown_state', `"${a.name}" has no state "${st.state}". Its states are ${list(a.states)}.`, { word: st.state, machine: a.name, list: list(a.states) })
        else if (st.op === 'set_level' && a.kind !== 'level') add(st.id, 'wrong_kind', a.kind === 'onoff' ? `"${a.name}" is only on or off. Use turn_on or turn_off.` : `"${a.name}" has states. Use set_state("${a.name}", "${a.states[0]}").`, { word: a.name, sub: a.kind === 'onoff' ? 'only_onoff' : 'has_states', state: a.states?.[0] })
        else if ((st.op === 'turn_on' || st.op === 'turn_off') && a.kind === 'choice') add(st.id, 'wrong_kind', `"${a.name}" has states. Use set_state("${a.name}", "${a.states[0]}").`, { word: a.name, sub: 'has_states', state: a.states[0] })
      }
      if (st.body) visit(st.body)
      if (st.op === 'if') { for (const b of st.branches) visit(b.body); if (st.orelse) visit(st.orelse) }
    }
  }
  visit(program.main)
  for (const f of Object.values(program.functions)) visit(f.body)
  return errors
}

/**
 * @param {object} program the AST from compileBlocks / parseText (auto)
 * @param {object} envInput an environment (env.js), raw or already normalised
 * @param {{ record?: boolean, extraEvents?: object[] }} options record: false skips the frames (the marker only needs the numbers)
 */
export function runProgram(program, envInput, options = {}) {
  const sim = createSim(envInput, options.extraEvents ?? [])
  const { env, s } = sim
  const { dt, ticks } = env
  const record = options.record !== false
  const stats = { ops: 0, opsThisTick: 0, depth: 0, notes: new Set() }
  const vars = new Map()
  const timers = new Map()
  let current = null

  // The series every judge needs: the variables and the commands at the start of each tick.
  const series = { t: new Float64Array(ticks + 1), v: env.varNames.map(() => new Float64Array(ticks + 1)), a: env.actuators.map(() => new Float64Array(ticks + 1)), r: [] }
  const frames = []
  const pushSample = (k, event) => {
    series.t[k] = s.t
    for (let i = 0; i < env.varNames.length; i++) series.v[i][k] = s.v[i]
    for (let i = 0; i < env.actuators.length; i++) series.a[i][k] = s.a[i]
    if (record) {
      frames.push({
        t: s.t, v: Array.from(s.v), a: Array.from(s.a), stmt: current, ev: event,
        s: env.sensors.map((x) => { const r = sim.read(x.name); return typeof r === 'boolean' ? (r ? 1 : 0) : r }),
        r: env.resourceNames.map((n) => s.resources[n]),
      })
    }
  }

  // ---- expressions ----------------------------------------------------------
  const num = (v, stmt, what) => {
    if (typeof v !== 'number') throw new Stop('type', `${what} needs a number but got a yes/no value.`, stmt)
    return v
  }
  const bool = (v, stmt, what) => {
    if (typeof v !== 'boolean') throw new Stop('type', `${what} needs a yes/no question but got a number.`, stmt)
    return v
  }
  const spend = (stmt) => {
    if (++stats.ops > LIMITS.maxTotalOps) throw new Stop('too_long', 'The program does too much work. Make it shorter.', stmt)
    if (++stats.opsThisTick > LIMITS.maxOpsPerTick) throw new Stop('too_busy', 'The program does too much work without letting any time pass. Add a wait() or a loop.', stmt)
  }
  function evaluate(e, stmt) {
    spend(stmt)
    switch (e.k) {
      case 'num': return e.v
      case 'bool': return e.v
      case 'var':
        if (!vars.has(e.name)) throw new Stop('unknown_variable', `The variable "${e.name}" has no value yet. Set it first, like ${e.name} = 0.`, stmt)
        return vars.get(e.name)
      case 'sense': {
        const r = sim.read(e.name)
        if (r === undefined) throw new Stop('unknown_sensor', `There is no sensor called "${e.name}".`, stmt)
        return r
      }
      case 'clock': return e.name === 'hour' ? hourOf(env, s.t) : s.t
      case 'neg': return -num(evaluate(e.a, stmt), stmt, 'A minus sign')
      case 'not': return !bool(evaluate(e.a, stmt), stmt, '"not"')
      case 'logic': {
        const a = bool(evaluate(e.a, stmt), stmt, `"${e.op}"`)
        if (e.op === 'and' ? !a : a) return a
        return bool(evaluate(e.b, stmt), stmt, `"${e.op}"`)
      }
      case 'cmp': {
        const a = evaluate(e.a, stmt)
        const b = evaluate(e.b, stmt)
        // a yes/no sensor may be compared with == or != against True / False, numbers with anything
        if (typeof a === 'boolean' || typeof b === 'boolean') {
          if (typeof a !== typeof b || (e.op !== '==' && e.op !== '!=')) throw new Stop('type', 'A comparison needs two numbers (or two yes/no values with == or !=).', stmt)
          return e.op === '==' ? a === b : a !== b
        }
        return e.op === '==' ? a === b : e.op === '!=' ? a !== b : e.op === '<' ? a < b : e.op === '<=' ? a <= b : e.op === '>' ? a > b : a >= b
      }
      case 'bin': {
        const a = num(evaluate(e.a, stmt), stmt, 'Arithmetic')
        const b = num(evaluate(e.b, stmt), stmt, 'Arithmetic')
        let r
        if (e.op === '+') r = a + b
        else if (e.op === '-') r = a - b
        else if (e.op === '*') r = a * b
        else if (b === 0) { stats.notes.add('div_zero'); r = 0 } // dividing by zero gives 0 (and a note), it never stops the machine
        else r = e.op === '/' ? a / b : e.op === '//' ? Math.floor(a / b) : a - b * Math.floor(a / b) // // and % round down, like Python
        return clamp(r, -MAX_NUMBER * 1000, MAX_NUMBER * 1000)
      }
      case 'fn': {
        const args = e.args.map((a) => num(evaluate(a, stmt), stmt, `${e.name}()`))
        if (e.name === 'clamp') return clamp(args[0], Math.min(args[1], args[2]), Math.max(args[1], args[2]))
        if (e.name === 'abs') return Math.abs(args[0])
        return e.name === 'min' ? Math.min(args[0], args[1]) : Math.max(args[0], args[1])
      }
      default: throw new Stop('bad_program', 'This program cannot be run.', stmt)
    }
  }

  // ---- statements ---------------------------------------------------------------
  function* runList(body) {
    for (const st of body) yield* runStatement(st)
  }
  const countOf = (v, stmt, what) => {
    const n = Math.floor(num(v, stmt, what))
    if (n < 0 || n > LIMITS.maxRepeat) throw new Stop('bad_count', `A loop that repeats ${n} times is not allowed. The most is ${LIMITS.maxRepeat}.`, stmt)
    return n
  }
  const actuatorOf = (name, stmt) => {
    const i = env.actIndex[name]
    if (i === undefined) throw new Stop('unknown_actuator', `There is no machine called "${name}".`, stmt)
    return i
  }
  function* runStatement(st) {
    spend(st.id)
    current = st.id
    switch (st.op) {
      case 'turn_on': case 'turn_off': {
        const i = actuatorOf(st.actuator, st.id)
        const a = env.actuators[i]
        if (a.kind === 'choice') throw new Stop('wrong_kind', `"${a.name}" has states. Use set_state.`, st.id)
        sim.setActuator(a.name, st.op === 'turn_on' ? (a.kind === 'onoff' ? 1 : 100) : 0)
        return
      }
      case 'set_level': {
        const i = actuatorOf(st.actuator, st.id)
        const a = env.actuators[i]
        const level = num(evaluate(st.level, st.id), st.id, 'set_level')
        if (a.kind !== 'level') throw new Stop('wrong_kind', `"${a.name}" cannot be set to a level.`, st.id)
        sim.setActuator(a.name, clamp(Math.round(level * 100) / 100, 0, 100))
        return
      }
      case 'set_state': {
        const i = actuatorOf(st.actuator, st.id)
        const a = env.actuators[i]
        const index = a.kind === 'choice' ? a.states.indexOf(st.state) : -1
        if (index < 0) throw new Stop('unknown_state', `"${a.name}" has no state "${st.state}".`, st.id)
        sim.setActuator(a.name, index)
        return
      }
      case 'wait': {
        const secs = num(evaluate(st.secs, st.id), st.id, 'wait')
        const n = Math.ceil(clamp(secs, 0, env.duration) / dt - 1e-9)
        for (let i = 0; i < n; i++) { current = st.id; yield TICK }
        return
      }
      case 'every': {
        const secs = num(evaluate(st.secs, st.id), st.id, 'every')
        const last = timers.get(st.id)
        if (last === undefined || s.t - last >= secs - 1e-9) {
          timers.set(st.id, s.t)
          yield* runList(st.body)
        }
        return
      }
      case 'forever':
        for (;;) {
          yield* runList(st.body)
          current = st.id
          yield TICK
        }
      case 'repeat': {
        const n = countOf(evaluate(st.count, st.id), st.id, 'repeat')
        for (let i = 0; i < n; i++) {
          if (st.var) vars.set(st.var, i)
          yield* runList(st.body)
          current = st.id
          yield TICK
        }
        return
      }
      case 'repeat_until':
        for (;;) {
          if (bool(evaluate(st.cond, st.id), st.id, '"repeat until"')) return
          yield* runList(st.body)
          current = st.id
          yield TICK
        }
      case 'if': {
        for (const b of st.branches) {
          if (bool(evaluate(b.cond, st.id), st.id, '"if"')) { yield* runList(b.body); return }
        }
        if (st.orelse) yield* runList(st.orelse)
        return
      }
      case 'call': {
        const fn = program.functions[st.name]
        if (!fn) throw new Stop('unknown_function', `There is no function called "${st.name}".`, st.id)
        if (stats.depth >= LIMITS.maxCallDepth) throw new Stop('too_deep', `Functions are calling each other too many times (the limit is ${LIMITS.maxCallDepth}).`, st.id)
        stats.depth++
        try { yield* runList(fn.body) } finally { stats.depth-- }
        return
      }
      case 'set': vars.set(st.name, evaluate(st.value, st.id)); return
      default: throw new Stop('bad_program', 'This program cannot be run.', st.id)
    }
  }

  // ---- the driver ---------------------------------------------------------------
  const gen = runList(program.main)
  let programDone = false
  let stop = null
  let end = 'complete'
  let reached = 0
  try {
    for (let k = 0; k < ticks; k++) {
      reached = k
      const labels = sim.fireEvents()
      stats.opsThisTick = 0
      if (!programDone) {
        try {
          const r = gen.next()
          if (r.done) { programDone = true; current = null }
        } catch (e) {
          if (e instanceof Stop) { stop = e; end = 'error'; pushSample(k, labels.length ? labels : null); break }
          stop = new Stop('internal', 'This program could not be run.', current)
          end = 'error'
          pushSample(k, labels.length ? labels : null)
          break
        }
      }
      pushSample(k, labels.length ? labels : null)
      sim.step()
      reached = k + 1
    }
  } finally {
    gen.return?.()
  }
  if (end === 'complete') {
    // the last sample: the state when the scenario is over (the commands are the last ones given)
    pushSample(ticks, null)
  }
  const done = end === 'complete' ? ticks + 1 : reached + 1
  for (let i = 0; i < series.v.length; i++) series.v[i] = series.v[i].subarray(0, done)
  for (let i = 0; i < series.a.length; i++) series.a[i] = series.a[i].subarray(0, done)
  series.t = series.t.subarray(0, done)

  const outcome = {
    end, // "complete": the whole scenario ran; "error": the program stopped it
    code: stop?.code ?? null,
    message: stop?.message ?? '',
    stmt: stop?.stmt ?? null,
    programEnded: programDone,
    t: s.t,
    notes: [...stats.notes],
  }
  const metrics = {
    ticks: end === 'complete' ? ticks : reached,
    seconds: s.t,
    blocks: countStatements(program),
    ops: stats.ops,
    switches: Object.fromEntries(env.actuators.map((a, i) => [a.name, s.switches[i]])),
    starts: Object.fromEntries(env.actuators.map((a, i) => [a.name, s.starts[i]])),
    resources: { ...s.resources },
  }
  return { env, frames, series, outcome, metrics, events: s.fired }
}

/** A program that does nothing (the machines keep their first state). */
export const idleRun = (envInput, options) => runProgram(emptyProgram(), envInput, options)
