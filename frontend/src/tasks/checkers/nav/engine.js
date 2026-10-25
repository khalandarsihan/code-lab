// The navigation program interpreter. It runs the AST (ast.js) on the continuous simulator (sim.js) and returns the whole trace,
// so the page can replay it and the marker can judge it. The program is a generator: each time the robot has to let time pass
// it yields, and the driver then steps the world by one 20 ms tick. Nothing here evaluates text, reads a clock or uses
// randomness (a world's sensor noise comes from a seeded generator). Termination is guaranteed by hard limits (LIMITS) and by
// the world's maximum simulated time.
//
// What takes time: move(), turn() and wait(), and the end of every trip round a loop (one control tick, 20 ms), so a loop
// that only reads sensors and sets speeds runs at 50 times a second, like a real control loop.
import { DEG, clamp } from './geometry.js'
import { MAX_NUMBER, countStatements } from './ast.js'
import { NoSensor, createSim } from './sim.js'
import { DT } from './world.js'

export const LIMITS = Object.freeze({
  maxOpsPerTick: 4000, // statements and operators evaluated without time passing
  maxTotalOps: 2_000_000,
  maxRepeat: 1000, // the biggest "repeat" count
  maxCallDepth: 12, // functions calling functions
  maxWait: 60, // seconds in one wait()
  idleSeconds: 8, // the same state for this long, with nothing in the world changing: an endless loop
  recordEvery: 2, // a frame every 2 ticks (40 ms)
})
const MOVE_FRACTION = 0.75 // move() travels at this fraction of the top speed

class Stop extends Error {
  constructor(end, code, message, stmt) {
    super(message)
    this.end = end
    this.code = code
    this.stmt = stmt ?? null
  }
}
const TICK = 1

const SENSOR_WORDS = { distance: 'distance sensor', distance_left: 'left distance sensor', distance_right: 'right distance sensor', line_left: 'left line sensor', line_center: 'middle line sensor', line_right: 'right line sensor', bumper: 'bumper', light: 'light sensor' }

/**
 * @param {object} program the AST from compileBlocks / parseText (nav)
 * @param {object} worldInput a world (see world.js)
 * @param {{ record?: boolean }} options record: false skips the frames (the marker only needs the numbers)
 * @returns {{ frames: object[], outcome: object, metrics: object, world: object, lamp: object[] }}
 */
export function runProgram(program, worldInput, options = {}) {
  const sim = createSim(worldInput)
  const world = sim.world
  const s = sim.s
  const R = world.robot
  const record = options.record !== false
  const stats = { ops: 0, opsThisTick: 0, depth: 0, notes: new Set() }
  const vars = new Map()
  const lampLog = []
  let current = null
  let waiting = false
  const pct = (v) => Math.round((v / R.maxSpeed) * 1000) / 10
  const turnRate = R.maxSpeed / R.wheelBase / DEG // degrees per second for turn(): each wheel at half speed, in opposite directions

  const frames = []
  const sensorNames = [
    ...R.sensors.distance.map((m) => (m === 'front' ? 'distance' : `distance_${m}`)),
    ...R.sensors.line.map((m) => `line_${m}`),
    ...(R.sensors.light ? ['light'] : []),
    ...(R.sensors.bumper ? ['bumper'] : []),
  ]
  const pushFrame = (event = null) => {
    const sensors = {}
    for (const n of sensorNames) {
      const v = sim.peek(n)
      sensors[n] = typeof v === 'boolean' ? (v ? 1 : 0) : v
    }
    frames.push({
      t: s.t, x: s.x, y: s.y, h: s.heading, vl: pct(s.vl), vr: pct(s.vr), cl: pct(s.cmdL), cr: pct(s.cmdR), lamp: s.lamp, stmt: current,
      s: sensors, b: s.bodies.map((b) => [b.x, b.y]), o: s.opp ? [s.opp.x, s.opp.y, s.opp.heading] : null, ev: event,
    })
  }

  // ---- expressions ----------------------------------------------------------
  const num = (v, stmt, what) => {
    if (typeof v !== 'number') throw new Stop('error', 'type', `${what} needs a number but got a yes/no value.`, stmt)
    return v
  }
  const bool = (v, stmt, what) => {
    if (typeof v !== 'boolean') throw new Stop('error', 'type', `${what} needs a yes/no question but got a number.`, stmt)
    return v
  }
  const spend = (stmt) => {
    if (++stats.ops > LIMITS.maxTotalOps) throw new Stop('error', 'too_long', 'The program does too much work. Make it shorter.', stmt)
    if (++stats.opsThisTick > LIMITS.maxOpsPerTick) throw new Stop('error', 'too_busy', 'The program does too much work without letting any time pass. Add a wait() or a loop.', stmt)
  }
  function evaluate(e, stmt) {
    spend(stmt)
    switch (e.k) {
      case 'num': return e.v
      case 'bool': return e.v
      case 'var':
        if (!vars.has(e.name)) throw new Stop('error', 'unknown_variable', `The variable "${e.name}" has no value yet. Set it first, like ${e.name} = 0.`, stmt)
        return vars.get(e.name)
      case 'sense':
        try {
          return sim.read(e.name)
        } catch (err) {
          if (err instanceof NoSensor) throw new Stop('error', 'no_sensor', `This robot does not have a ${SENSOR_WORDS[e.name] ?? e.name}, so ${e.name}() cannot be used here.`, stmt)
          throw err
        }
      case 'neg': return -num(evaluate(e.a, stmt), stmt, 'A minus sign')
      case 'not': return !bool(evaluate(e.a, stmt), stmt, '"not"')
      case 'logic': {
        const a = bool(evaluate(e.a, stmt), stmt, `"${e.op}"`)
        if (e.op === 'and' ? !a : a) return a
        return bool(evaluate(e.b, stmt), stmt, `"${e.op}"`)
      }
      case 'cmp': {
        const a = num(evaluate(e.a, stmt), stmt, 'A comparison')
        const b = num(evaluate(e.b, stmt), stmt, 'A comparison')
        return e.op === '==' ? a === b : e.op === '!=' ? a !== b : e.op === '<' ? a < b : e.op === '<=' ? a <= b : e.op === '>' ? a > b : a >= b
      }
      case 'bin': {
        const a = num(evaluate(e.a, stmt), stmt, 'Arithmetic')
        const b = num(evaluate(e.b, stmt), stmt, 'Arithmetic')
        let r
        if (e.op === '+') r = a + b
        else if (e.op === '-') r = a - b
        else if (e.op === '*') r = a * b
        else if (b === 0) { stats.notes.add('div_zero'); r = 0 } // dividing by zero gives 0 (and a note), it never stops the robot
        else r = a / b
        return clamp(r, -MAX_NUMBER * 1000, MAX_NUMBER * 1000)
      }
      case 'fn': {
        const args = e.args.map((a) => num(evaluate(a, stmt), stmt, `${e.name}()`))
        if (e.name === 'clamp') return clamp(args[0], Math.min(args[1], args[2]), Math.max(args[1], args[2]))
        if (e.name === 'abs') return Math.abs(args[0])
        return e.name === 'min' ? Math.min(args[0], args[1]) : Math.max(args[0], args[1])
      }
      default: throw new Stop('error', 'bad_program', 'This program cannot be run.', stmt)
    }
  }

  // ---- actions (generators: each yield lets one tick of simulated time pass) ----------------------------------
  const speedCm = (p) => (clamp(p, -100, 100) / 100) * R.maxSpeed
  function* doMove(cm, id) {
    const sign = cm < 0 ? -1 : 1
    const total = Math.abs(cm)
    const vmax = R.maxSpeed * MOVE_FRACTION
    const dirHeading = s.heading
    const x0 = s.x
    const y0 = s.y
    const ux = Math.sin(dirHeading * DEG) * sign
    const uy = -Math.cos(dirHeading * DEG) * sign
    for (;;) {
      const done = (s.x - x0) * ux + (s.y - y0) * uy
      const remaining = total - done
      if (remaining <= 1e-9) break
      const v = Math.min(vmax, remaining / DT)
      sim.setCommand(sign * v, sign * v, true)
      current = id
      yield TICK
    }
    halt()
  }
  function* doTurn(deg, id) {
    const target = s.heading + deg
    const b = R.wheelBase
    for (;;) {
      const remaining = target - s.heading
      if (Math.abs(remaining) <= 1e-9) break
      const step = clamp(remaining, -turnRate * DT, turnRate * DT) // degrees to turn in this tick
      const w = (step / DT) * DEG // rad/s
      sim.setCommand((w * b) / 2, (-w * b) / 2, true)
      current = id
      yield TICK
    }
    halt()
  }
  function* doWait(secs, id) {
    const ticks = Math.round(clamp(secs, 0, LIMITS.maxWait) / DT)
    waiting = true
    try {
      for (let i = 0; i < ticks; i++) {
        current = id
        yield TICK
      }
    } finally {
      waiting = false
    }
  }
  function halt() {
    s.vl = 0
    s.vr = 0
    sim.setCommand(0, 0, false)
  }

  // ---- statements -----------------------------------------------------------
  function* runList(list) {
    for (const st of list) yield* runStatement(st)
  }
  const countOf = (v, stmt, what) => {
    const n = Math.floor(num(v, stmt, what))
    if (n < 0 || n > LIMITS.maxRepeat) throw new Stop('error', 'bad_count', `A loop that repeats ${n} times is not allowed. The most is ${LIMITS.maxRepeat}.`, stmt)
    return n
  }
  function* runStatement(st) {
    spend(st.id)
    current = st.id
    switch (st.op) {
      case 'set_speed': {
        const l = num(evaluate(st.left, st.id), st.id, 'set_speed')
        const r = num(evaluate(st.right, st.id), st.id, 'set_speed')
        sim.setCommand(speedCm(l), speedCm(r), false)
        return
      }
      case 'drive': {
        const v = speedCm(num(evaluate(st.speed, st.id), st.id, 'drive'))
        sim.setCommand(v, v, false)
        return
      }
      case 'stop': sim.setCommand(0, 0, false); return
      case 'lamp': {
        const level = clamp(num(evaluate(st.level, st.id), st.id, 'lamp'), 0, 100)
        if (level !== s.lamp) lampLog.push({ t: s.t, level })
        sim.setLamp(level)
        return
      }
      case 'move': yield* doMove(num(evaluate(st.cm, st.id), st.id, 'move'), st.id); return
      case 'turn': yield* doTurn(num(evaluate(st.deg, st.id), st.id, 'turn'), st.id); return
      case 'wait': yield* doWait(num(evaluate(st.secs, st.id), st.id, 'wait'), st.id); return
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
        if (!fn) throw new Stop('error', 'unknown_function', `There is no function called "${st.name}".`, st.id)
        if (stats.depth >= LIMITS.maxCallDepth) throw new Stop('error', 'too_deep', `Functions are calling each other too many times (the limit is ${LIMITS.maxCallDepth}).`, st.id)
        stats.depth++
        try { yield* runList(fn.body) } finally { stats.depth-- }
        return
      }
      case 'set': vars.set(st.name, evaluate(st.value, st.id)); return
      default: throw new Stop('error', 'bad_program', 'This program cannot be run.', st.id)
    }
  }

  // ---- the driver -------------------------------------------------------------
  const gen = runList(program.main)
  const maxTicks = Math.round(world.maxTime / DT)
  const stopOnGoal = world.zones.some((z) => z.kind === 'goal')
  let end = null
  let stop = null
  // A ring ends the run when a robot leaves it. With an opponent that is a win, a loss or a draw; alone it is just "out of the ring".
  const ringEnd = () => (!sim.hasOpponent ? 'out_of_ring' : s.oppOut && !s.outOfRing ? 'won' : s.outOfRing && !s.oppOut ? 'lost' : 'draw')
  let idleSig = ''
  let idleCount = 0
  // (A loop that keeps READING sensors is not idle: it may be waiting for the world to change, and ends at the time limit.)
  const signature = () => `${s.sensorReads},${s.x.toFixed(2)},${s.y.toFixed(2)},${s.heading.toFixed(1)},${s.cmdL.toFixed(2)},${s.cmdR.toFixed(2)},${s.lamp},${current},${[...vars].map(([k, v]) => `${k}=${typeof v === 'number' ? v.toFixed(3) : v}`).join(',')},${s.bodies.map((b) => `${b.x.toFixed(1)},${b.y.toFixed(1)}`).join(';')}`

  if (record) pushFrame('start')
  let programDone = false
  try {
    while (end === null) {
      stats.opsThisTick = 0
      let r
      try {
        r = gen.next()
      } catch (e) {
        if (e instanceof Stop) { stop = e; end = e.end; break }
        stop = new Stop('error', 'internal', 'This program could not be run.', current)
        end = 'error'
        break
      }
      if (r.done) { programDone = true; break }
      sim.step()
      if (record && s.tick % LIMITS.recordEvery === 0) pushFrame(null)
      if (s.ended === 'crashed') end = 'crashed'
      else if (s.outOfRing || s.oppOut) end = ringEnd()
      else if (stopOnGoal && s.goalAt !== null) end = 'reached_goal'
      else if (s.stuck) end = 'stuck'
      else if (s.tick >= maxTicks) end = 'timeout'
      else if (s.t > sim.lastLightChange && !waiting) {
        const sig = signature()
        idleCount = sig === idleSig ? idleCount + 1 : 0
        idleSig = sig
        if (idleCount * DT >= LIMITS.idleSeconds) {
          end = 'infinite_loop'
          stop = new Stop('infinite_loop', 'repeats', 'The program keeps doing the same thing and nothing changes.', current)
        }
      } else idleCount = 0
    }
  } finally {
    gen.return?.()
  }

  // The program ran out of things to do: the motors go off and the robot coasts to a halt (it may still bump or reach the goal).
  if (programDone) {
    end = 'finished'
    sim.setCommand(0, 0, false)
    for (let i = 0; i < 200 && (Math.abs(s.vl) > 1e-6 || Math.abs(s.vr) > 1e-6); i++) {
      sim.step()
      if (record && s.tick % LIMITS.recordEvery === 0) pushFrame(null)
      if (s.ended === 'crashed') { end = 'crashed'; break }
      if (s.outOfRing || s.oppOut) { end = ringEnd(); break }
    }
    if (end === 'finished' && stopOnGoal && s.goalAt !== null) end = 'reached_goal'
  }
  if (record) pushFrame('end')

  const crash = s.bumps[0] ?? null
  const cause = {
    crashed: crash ? { kind: 'crash', t: crash.t, x: crash.x, y: crash.y } : null,
    stuck: { kind: 'stuck', t: s.t, x: s.x, y: s.y },
    timeout: { kind: 'timeout', t: s.t, x: s.x, y: s.y },
    infinite_loop: { kind: 'loop', t: s.t, x: s.x, y: s.y },
    out_of_ring: { kind: 'out_of_ring', t: s.t, x: s.x, y: s.y },
    lost: { kind: 'out_of_ring', t: s.t, x: s.x, y: s.y },
    draw: { kind: 'out_of_ring', t: s.t, x: s.x, y: s.y },
    error: { kind: 'error', t: s.t, x: s.x, y: s.y },
  }[end] ?? null
  const failure = s.offLineAt !== null && end !== 'reached_goal' ? { kind: 'off_line', t: s.offLineAt, x: s.offLinePose.x, y: s.offLinePose.y } : cause

  const outcome = {
    end,
    code: stop?.code ?? null,
    message: stop?.message ?? '',
    stmt: stop?.stmt ?? null,
    reachedGoal: s.goalAt !== null,
    goalAt: s.goalAt,
    goalId: s.goalId,
    outOfRing: s.outOfRing,
    opponentOut: s.oppOut,
    opponent: s.opp ? { x: s.opp.x, y: s.opp.y } : null,
    failure,
    finalPose: { x: s.x, y: s.y, heading: ((s.heading % 360) + 360) % 360 },
    frontGap: sim.frontGap(),
    zones: sim.zoneIds(),
    notes: [...stats.notes],
  }
  const metrics = {
    time: s.t,
    distance: s.distance,
    lineErrorMean: s.lineErrN ? s.lineErrSum / s.lineErrN : 0,
    lineErrorMax: s.lineErrMax,
    offLineAt: s.offLineAt,
    collisions: s.bumps.length,
    sensorReads: s.sensorReads,
    blocks: countStatements(program),
    ops: stats.ops,
    ticks: s.tick,
    lampChanges: lampLog.length,
    commandChanges: s.cmdChanges,
  }
  return { frames, outcome, metrics, world, lamp: lampLog, bumps: s.bumps }
}
