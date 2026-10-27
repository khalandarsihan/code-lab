// The automation engine (checkers/auto): hand-calculated state updates, determinism, termination against hostile programs,
// sensors and actuators, program equivalence between text and blocks, and the metrics behind the goal rules.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  EnvError, LIMITS, checkNames, compileAnswer, compileBlocks, judgeGoal, mulberry32, normalizeEnv, parseText, printProgram, programToBlocks, runAnswer, runProgram, unit, validateEnv, validateGoal,
} from '../../src/tasks/checkers/auto/index.js'

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} is not ${b}`)
const text = (src) => {
  const out = parseText(src)
  assert.deepEqual(out.errors, [], src)
  return out.program
}
const base = (patch = {}) => ({
  dt: 30, duration: 300, start: 0,
  vars: { temperature: { unit: '°C', min: 0, max: 50, init: 20 }, outside: { min: -20, max: 50, init: 10 } },
  sensors: [{ name: 'temperature', var: 'temperature' }],
  actuators: [{ name: 'heater', kind: 'onoff', effects: [{ var: 'temperature', perSecond: 0.02 }], cost: { energy: 2 } }],
  ...patch,
})
const idle = { functions: {}, main: [] }
const series = (run, name) => Array.from(run.series.v[run.env.varIndex[name]])

// ---- hand-calculated state updates ---------------------------------------------------------------------------
test('a heater adds perSecond x dt per tick: 0.02 x 30 = 0.6 degrees', () => {
  const run = runProgram(text('turn_on("heater")\nwhile True:\n    pass\n'), base())
  const t = series(run, 'temperature')
  near(t[0], 20); near(t[1], 20.6); near(t[2], 21.2); near(t[3], 21.8)
  assert.equal(t.length, 11) // 10 ticks and the final state
})

test('with no program nothing is switched on and the temperature stays put', () => {
  const run = runProgram(idle, base())
  assert.ok(series(run, 'temperature').every((x) => x === 20))
  assert.equal(run.outcome.programEnded, true)
})

test('drift: cooling towards the outside value by rate x dt of the gap (30 -> 28 -> 26.2)', () => {
  const env = base({ dt: 10, duration: 30, vars: { temperature: { min: 0, max: 50, init: 30 }, outside: { min: -20, max: 50, init: 10 } }, dynamics: [{ kind: 'drift', var: 'temperature', toward: { var: 'outside' }, rate: 0.01 }] })
  const t = series(runProgram(idle, env), 'temperature')
  near(t[1], 28); near(t[2], 26.2); near(t[3], 26.2 + (10 - 26.2) * 0.1)
})

test('rate with scaleBy: evaporation 0.01/s x (light / 100) x 60 s', () => {
  const env = base({ dt: 60, duration: 180, vars: { moisture: { min: 0, max: 100, init: 50 }, light: { min: 0, max: 100, init: 50 } }, sensors: [], actuators: [], dynamics: [{ kind: 'rate', var: 'moisture', perSecond: -0.01, scaleBy: 'light', scaleRef: 100 }] })
  const m = series(runProgram(idle, env), 'moisture')
  near(m[1], 50 - 0.01 * 0.5 * 60) // 49.7
  near(m[2], 49.4)
})

test('values stay inside their range (clamped)', () => {
  const env = base({ vars: { temperature: { min: 0, max: 21, init: 20 }, outside: { min: -20, max: 50, init: 10 } } })
  const t = series(runProgram(text('turn_on("heater")'), env), 'temperature')
  assert.ok(t.every((x) => x <= 21))
  near(t[t.length - 1], 21)
})

test('day/night cycle: mean + amplitude x cos(2 pi (hour - peak) / 24)', () => {
  const env = base({ dt: 3600, duration: 86400, vars: { temperature: { min: 0, max: 50, init: 20 }, outside: { min: -20, max: 50, init: 20 } }, dynamics: [{ kind: 'cycle', var: 'outside', mean: 20, amplitude: 10, peakHour: 15 }] })
  const o = series(runProgram(idle, env), 'outside')
  near(o[15], 30); near(o[3], 10); near(o[9], 20, 1e-9); near(o[21], 20, 1e-9)
})

test('daylight: half a sine between sunrise and sunset, zero at night, dimmed by clouds', () => {
  const vars = { sun: { min: 0, max: 100, init: 0 }, cloud: { min: 0, max: 100, init: 0 } }
  const dyn = { kind: 'daylight', var: 'sun', sunrise: 6, sunset: 18, peak: 100, dimBy: 'cloud' }
  const env = (cloud) => ({ dt: 3600, duration: 86400, vars: { ...vars, cloud: { ...vars.cloud, init: cloud } }, dynamics: [dyn] })
  const clear = series(runProgram(idle, env(0)), 'sun')
  near(clear[12], 100); near(clear[9], 100 * Math.sin(Math.PI / 4)); near(clear[3], 0); near(clear[20], 0)
  near(series(runProgram(idle, env(50)), 'sun')[12], 50)
})

test('sum: light = sun + 40 x lamp (an actuator counts 0 or 1)', () => {
  const env = {
    dt: 60, duration: 180, start: 12 * 3600,
    vars: { sun: { min: 0, max: 100, init: 10 }, light: { min: 0, max: 200, init: 10 } },
    sensors: [{ name: 'light', var: 'light' }],
    actuators: [{ name: 'lamp', kind: 'onoff' }],
    dynamics: [{ kind: 'sum', var: 'light', parts: [{ var: 'sun' }, { actuator: 'lamp', gain: 40 }] }],
  }
  const l = series(runProgram(text('turn_on("lamp")\nwhile True:\n    pass\n'), env), 'light')
  near(l[0], 10); near(l[1], 50)
  near(series(runProgram(idle, env), 'light')[1], 10)
})

test('a level actuator scales its effect: set_level 50 gives half', () => {
  const env = base({ actuators: [{ name: 'heater', kind: 'level', effects: [{ var: 'temperature', perSecond: 0.02 }], cost: { energy: 2 } }] })
  const half = runProgram(text('set_level("heater", 50)\nwhile True:\n    pass\n'), env)
  near(series(half, 'temperature')[1], 20.3)
  near(half.metrics.resources.energy, 2 * 0.5 * 30 * 10) // 300 energy units over 10 ticks
})

test('a choice actuator: the effect only applies in its state; the pump needs water', () => {
  const env = {
    dt: 10, duration: 50,
    vars: { moisture: { min: 0, max: 100, init: 10 }, tank: { min: 0, max: 10, init: 1 }, pos: { min: 0, max: 100, init: 0 } },
    sensors: [], actuators: [
      { name: 'pump', kind: 'onoff', effects: [{ var: 'tank', perSecond: -0.06 }, { var: 'moisture', perSecond: 1, needs: 'tank' }] },
      { name: 'motor', kind: 'choice', states: ['stop', 'open', 'close'], effects: [{ var: 'pos', perSecond: 4, when: 'open' }, { var: 'pos', perSecond: -4, when: 'close' }] },
    ],
  }
  const run = runProgram(text('turn_on("pump")\nset_state("motor", "open")\nwhile True:\n    pass\n'), env)
  const tank = series(run, 'tank'); const moist = series(run, 'moisture'); const pos = series(run, 'pos')
  near(tank[1], 0.4); near(tank[2], 0)
  near(moist[1], 20); near(moist[2], 30); near(moist[3], 30) // tank empty after two ticks: no more water for the plants
  near(pos[1], 40); near(pos[2], 80); near(pos[3], 100)
})

test('events: add, set with a duration (restored), and a rate that lasts a while', () => {
  const env = {
    dt: 10, duration: 100,
    vars: { moisture: { min: 0, max: 100, init: 20 }, door: { min: 0, max: 1, init: 0 } },
    sensors: [{ name: 'door', var: 'door', bool: true }], actuators: [],
    events: [{ id: 'rain', at: 20, duration: 30, rate: { moisture: 0.5 } }, { id: 'splash', at: 60, add: { moisture: 5 } }, { id: 'open', at: 70, set: { door: 1 }, duration: 20 }],
  }
  const run = runProgram(idle, env)
  const m = series(run, 'moisture'); const d = series(run, 'door')
  near(m[2], 20); near(m[3], 25); near(m[4], 30); near(m[5], 35) // 0.5 x 10 per tick while it rains (ticks 2 to 4)
  near(m[5], 35); near(m[6], 40) // the splash at t = 60 (tick 6) adds 5
  assert.deepEqual([d[6], d[7], d[8], d[9]], [0, 1, 1, 0]) // open from t = 70 to t = 90, then it goes back
  assert.deepEqual(run.events.map((e) => [e.id, e.t]), [['rain', 20], ['splash', 60], ['open', 70]])
})

test('repeating events become several occurrences', () => {
  const env = normalizeEnv({ ...base(), duration: 300, events: [{ id: 'knock', at: 30, repeatEvery: 90, add: { temperature: 1 } }] })
  assert.deepEqual(env.occurrences.map((e) => e.at), [30, 120, 210]) // 300 is the end of the run: nothing can happen after it
})

// ---- randomness: seeded and in-house --------------------------------------------------------------------------
test('the generators are deterministic and spread out', () => {
  const a = mulberry32(5); const b = mulberry32(5)
  assert.deepEqual([a(), a(), a()], [b(), b(), b()])
  assert.equal(unit(3, 1, 7), unit(3, 1, 7))
  assert.notEqual(unit(3, 1, 7), unit(4, 1, 7))
  let sum = 0
  for (let i = 0; i < 2000; i++) { const u = unit(9, 2, i); assert.ok(u >= 0 && u < 1); sum += u }
  assert.ok(Math.abs(sum / 2000 - 0.5) < 0.03)
})

const traffic = (seed) => ({
  dt: 1, duration: 200, seed,
  vars: { cars: { min: 0, max: 100, init: 0, int: true } },
  sensors: [{ name: 'cars', var: 'cars' }],
  actuators: [{ name: 'light', kind: 'choice', states: ['red', 'green'] }],
  dynamics: [{ kind: 'arrivals', var: 'cars', perSecond: 0.3 }, { kind: 'drain', var: 'cars', perSecond: 0.5, whenActuator: { name: 'light', state: 'green' } }],
})
test('cars arrive from the seed: same seed, same cars; another seed, different cars; about perSecond x time in all', () => {
  const a = series(runProgram(idle, traffic(7)), 'cars'); const b = series(runProgram(idle, traffic(7)), 'cars'); const c = series(runProgram(idle, traffic(8)), 'cars')
  assert.deepEqual(a, b)
  assert.notDeepEqual(a, c)
  assert.ok(a.every(Number.isInteger))
  assert.ok(Math.abs(a[200] - 60) < 20, `arrived ${a[200]}`)
})
test('cars leave only on green, 0.5 a second', () => {
  const green = text('set_state("light", "green")\nwhile True:\n    pass\n')
  const env = { ...traffic(1), dynamics: [{ kind: 'drain', var: 'cars', perSecond: 0.5, whenActuator: { name: 'light', state: 'green' } }], vars: { cars: { min: 0, max: 100, init: 10, int: true } } }
  const c = series(runProgram(green, env), 'cars')
  assert.deepEqual(c.slice(0, 7), [10, 10, 9, 9, 8, 8, 7]) // 0.5 a tick: a car leaves every second tick (the first tick's green only counts after the step)
  assert.ok(series(runProgram(idle, env), 'cars').every((x) => x === 10))
})

test('the whole run is deterministic: the same program, environment and seed give identical frames', () => {
  const p = text('while True:\n    if read_sensor("cars") > 3:\n        set_state("light", "green")\n    else:\n        set_state("light", "red")\n')
  const a = runProgram(p, traffic(3)); const b = runProgram(p, traffic(3))
  assert.deepEqual(a.frames, b.frames)
  assert.deepEqual(a.metrics, b.metrics)
})

// ---- sensors -------------------------------------------------------------------------------------------------
test('sensors: rounding, bounded seeded noise (the same inside one tick), and yes/no sensors', () => {
  const env = {
    dt: 10, duration: 100, seed: 4,
    vars: { t: { min: 0, max: 50, init: 21.37 }, door: { min: 0, max: 1, init: 1 } },
    sensors: [{ name: 'rounded', var: 't', round: 0.5 }, { name: 'noisy', var: 't', noise: 0.4 }, { name: 'open', var: 'door', bool: true }],
    actuators: [],
  }
  const run = runProgram(idle, env)
  assert.equal(run.frames[0].s[0], 21.5)
  const noisy = run.frames.map((f) => f.s[1])
  assert.ok(noisy.every((x) => Math.abs(x - 21.37) <= 0.4 + 1e-9))
  assert.ok(new Set(noisy).size > 3)
  assert.equal(run.frames[0].s[2], 1)
  const twice = runProgram(text('a = read_sensor("noisy")\nb = read_sensor("noisy")\nif a == b:\n    pass\nelse:\n    x = 1 / 0\n'), env)
  assert.equal(twice.outcome.end, 'complete')
})

test('unknown sensors and machines are explained before the program runs, with a suggestion', () => {
  const env = normalizeEnv(base())
  const bad = checkNames(text('turn_on("heeter")\nx = read_sensor("temp")\nset_level("heater", 5)'), env)
  assert.deepEqual(bad.map((e) => e.code), ['unknown_actuator', 'unknown_sensor', 'wrong_kind'])
  assert.match(bad[0].message, /^line 1: There is no machine called "heeter"/)
  assert.match(bad[1].message, /Did you mean "temperature"\?/)
  assert.equal(runAnswer({ mode: 'text', text: 'turn_on("heeter")' }, base()).run, null)
  assert.deepEqual(checkNames(text('turn_on("heater")'), env, { actuators: [] }).map((e) => e.code), ['actuator_not_allowed'])
})

// ---- the language: text and blocks are the same program -------------------------------------------------------------
const PROGRAM = `heating = False
def warm():
    turn_on("heater")
while True:
    t = read_sensor("temperature")
    if t < 22:
        heating = True
    elif t > 26 and hour() < 20:
        heating = False
    if heating:
        warm()
    else:
        turn_off("heater")
    every(60):
        set_level("fan", clamp(t - 20, 0, 100))
    wait(1)
`
test('text -> AST -> text -> AST is stable, and blocks give the same AST as the text', () => {
  const a = text(PROGRAM)
  const printed = printProgram(a)
  const strip = (p) => JSON.parse(JSON.stringify(p, (k, v) => (k === 'id' ? undefined : v)))
  assert.deepEqual(strip(text(printed)), strip(a))
  const blocks = programToBlocks(a)
  assert.ok(blocks)
  const back = compileBlocks(blocks)
  assert.deepEqual(back.errors, [])
  assert.deepEqual(strip(back.program), strip(a))
  assert.equal(printProgram(back.program), printed)
})

test('friendly, line-numbered errors', () => {
  const msg = (src) => parseText(src).errors[0]?.message
  assert.equal(msg('turn_onn("heater")'), "line 1: I don't know the word 'turn_onn'. Did you mean turn_on?")
  assert.match(msg('turn_on(heater)'), /^line 1: turn_on needs the name of a machine in quotes/)
  assert.match(msg('x = read_sensor(5)'), /^line 1: I expected the name of a sensor in quotes/)
  assert.match(msg('while True:\nturn_on("a")'), /^line 1: After a line that ends with ":"/)
  assert.match(msg('set_level("fan")'), /^line 1: set_level needs a machine name in quotes and a level/)
  assert.match(msg('if 1 = 2:\n    pass'), /^line 1: To compare two things use ==/)
  assert.match(msg('import os'), /^line 1: "import" is not part of this control language/)
  assert.match(msg('x = "hello"'), /Text in quotes is only used for names/)
  assert.equal(parseText('every(5):\n    turn_on("a")').errors.length, 0)
})

// ---- timers, variables, hysteresis ----------------------------------------------------------------------------
test('every(60) with a 30 second tick runs on ticks 0, 2, 4 ...; wait(60) takes two ticks', () => {
  const count = runProgram(text('n = 0\nwhile True:\n    every(60):\n        n = n + 1\n        set_level("fan", n)\n'), base({ actuators: [{ name: 'fan', kind: 'level' }] }))
  const fan = Array.from(count.series.a[0])
  assert.deepEqual(fan.slice(0, 7), [1, 1, 2, 2, 3, 3, 4])
  const w = runProgram(text('turn_on("heater")\nwait(60)\nturn_off("heater")\n'), base())
  assert.deepEqual(Array.from(w.series.a[0]).slice(0, 5), [1, 1, 0, 0, 0])
})

test('hysteresis with a variable stops the flicker of a plain on/off threshold', () => {
  const env = base({ dt: 10, duration: 3000, vars: { temperature: { min: 0, max: 50, init: 24 }, outside: { min: -20, max: 50, init: 10 } }, dynamics: [{ kind: 'drift', var: 'temperature', toward: { var: 'outside' }, rate: 0.002 }] })
  const env2 = { ...env, actuators: [{ name: 'heater', kind: 'onoff', effects: [{ var: 'temperature', perSecond: 0.05 }] }] }
  const plain = runProgram(text('while True:\n    if read_sensor("temperature") < 22:\n        turn_on("heater")\n    else:\n        turn_off("heater")\n'), env2)
  const hyst = runProgram(text('on = False\nwhile True:\n    t = read_sensor("temperature")\n    if t < 21:\n        on = True\n    elif t > 25:\n        on = False\n    if on:\n        turn_on("heater")\n    else:\n        turn_off("heater")\n'), env2)
  assert.ok(plain.metrics.switches.heater > 2 * hyst.metrics.switches.heater, `${plain.metrics.switches.heater} vs ${hyst.metrics.switches.heater}`)
  assert.ok(judgeGoal({ rule: 'inRange', var: 'temperature', min: 20, max: 26, atLeast: 80 }, hyst).ok)
})

// ---- termination ----------------------------------------------------------------------------------------------
const ends = (src, env = base()) => {
  const t0 = Date.now()
  const out = runAnswer({ mode: 'text', text: src }, env)
  assert.ok(Date.now() - t0 < 4000, `${src.slice(0, 30)} took too long`)
  return out.run ?? out
}
test('adversarial programs always stop, with a clear outcome', () => {
  assert.equal(ends('while True:\n    pass\n').outcome.end, 'complete')
  assert.equal(ends('while True:\n    while True:\n        pass\n').outcome.end, 'complete') // each trip is a tick, so time runs out
  assert.equal(ends('def f():\n    f()\nf()\n').outcome.code, 'too_deep')
  assert.equal(ends('for _ in range(100000):\n    pass\n').outcome.code, 'bad_count')
  assert.equal(ends('for _ in range(1000):\n    for _ in range(1000):\n        for _ in range(1000):\n            pass\n').outcome.end, 'complete') // 20 ticks run out
  assert.equal(ends('wait(100000)\nturn_on("heater")\n').outcome.end, 'complete')
  assert.equal(ends('x = 1 / 0\nturn_on("heater")\n').outcome.notes[0], 'div_zero')
  assert.equal(ends('x = y\n').outcome.code, 'unknown_variable')
  assert.equal(ends('if 3:\n    pass\n').errors?.[0]?.code ?? ends('if 3:\n    pass\n').outcome.code, 'type_mismatch')
  // lots of work in one tick
  const busy = ends(`def a():\n    ${'b()\n    '.repeat(4)}\ndef b():\n    c()\n    c()\n    c()\n    c()\ndef c():\n    d()\n    d()\n    d()\n    d()\ndef d():\n    e()\n    e()\n    e()\n    e()\ndef e():\n    f()\n    f()\n    f()\n    f()\ndef f():\n    x = 1 + 2 + 3 + 4\na()\n`)
  assert.equal(busy.outcome.code, 'too_busy')
  assert.ok(LIMITS.maxOpsPerTick <= 4000)
})
test('random token soup never throws', () => {
  const rnd = mulberry32(11)
  const bits = ['while True:', '    ', 'turn_on("heater")', 'wait(', ')', '(', 'x = ', '1', '"a"', 'every(3):', 'if ', 'else:', 'hour()', 'read_sensor("temperature")', 'and', '\n', '\t', '99999999999', 'def f():', 'f()', '+', '#', '=']
  for (let i = 0; i < 300; i++) {
    let src = ''
    for (let j = 0; j < 12; j++) src += bits[Math.floor(rnd() * bits.length)] + (rnd() < 0.5 ? '\n' : ' ')
    assert.doesNotThrow(() => runAnswer({ mode: 'text', text: src }, base()))
  }
  assert.doesNotThrow(() => compileAnswer({ mode: 'blocks', blocks: { blocks: { blocks: [{ type: 'robot_start', next: { block: { type: 'auto_turn_on', fields: { ACT: 5 } } } }, 7, null] } } }))
})
test('an environment that could run for too long is refused', () => {
  assert.throws(() => normalizeEnv(base({ dt: 0.1, duration: 86400 })), EnvError)
  assert.ok(validateEnv(base({ duration: 301 })).some((p) => /whole number of ticks/.test(p)))
  assert.ok(validateEnv(base({ events: [{ at: 15, add: { temperature: 1 } }] })).some((p) => /multiple of dt/.test(p)))
  assert.ok(validateEnv(base({ vars: { x: { min: 5, max: 1, init: 3 } } })).length)
})

// ---- metrics behind the goal rules -----------------------------------------------------------------------------
test('goal rules: time in range, overshoot, ends in range, switches, starts, resources', () => {
  // 20 -> +0.6 a tick for 10 ticks with the heater on all the time: 20, 20.6 ... 26 (the last, 11th, sample)
  const run = runProgram(text('turn_on("heater")\nwhile True:\n    pass\n'), base())
  const g = (goal) => judgeGoal(goal, run)
  // the 10 ticks start at 20, 20.6, ..., 25.4 -> those >= 22 are 21.2 is not, 21.8 is not; 22.4 .. 25.4 are (6 of 10)
  near(g({ rule: 'inRange', var: 'temperature', min: 22, max: 28, atLeast: 60 }).actual, 60)
  assert.equal(g({ rule: 'inRange', var: 'temperature', min: 22, max: 28, atLeast: 60 }).ok, true)
  assert.equal(g({ rule: 'inRange', var: 'temperature', min: 22, max: 28, atLeast: 61 }).ok, false)
  near(g({ rule: 'maxValue', var: 'temperature', atMost: 26 }).actual, 25.4)
  near(g({ rule: 'maxOvershoot', var: 'temperature', above: 24, atMost: 2 }).actual, 1.4, 1e-9)
  assert.equal(g({ rule: 'maxOvershoot', var: 'temperature', above: 24, atMost: 1 }).ok, false)
  assert.equal(g({ rule: 'minValue', var: 'temperature', atLeast: 20 }).ok, true)
  near(g({ rule: 'endsInRange', var: 'temperature', min: 25, max: 27 }).actual, 26)
  assert.equal(g({ rule: 'maxStarts', actuator: 'heater', atMost: 1 }).actual, 1)
  assert.equal(g({ rule: 'maxSwitches', actuator: '*', atMost: 0 }).ok, false)
  near(g({ rule: 'maxResource', resource: 'energy', atMost: 700 }).actual, 600) // 2 per second x 300 s
  assert.equal(g({ rule: 'maxResource', resource: 'energy', atMost: 500 }).ok, false)
})
test('goal rule: never (a safety condition), counted in seconds, and respondsWithin for a scheduled event', () => {
  const env = {
    dt: 0.5, duration: 20,
    vars: { door: { min: 0, max: 1, init: 0 } },
    sensors: [{ name: 'door', var: 'door', bool: true }],
    actuators: [{ name: 'heater', kind: 'onoff' }, { name: 'alarm', kind: 'onoff' }],
    events: [{ id: 'open', at: 5, set: { door: 1 }, duration: 5 }],
  }
  const both = judgeGoal({ rule: 'never', when: [{ var: 'door', op: '>', value: 0.5 }, { actuator: 'heater', is: 'on' }] }, runProgram(text('turn_on("heater")'), env))
  near(both.actual, 5); assert.equal(both.ok, false)
  const fine = runProgram(text('while True:\n    if read_sensor("door"):\n        turn_off("heater")\n        turn_on("alarm")\n    else:\n        turn_on("heater")\n'), env)
  assert.equal(judgeGoal({ rule: 'never', when: [{ var: 'door', op: '>', value: 0.5 }, { actuator: 'heater', is: 'on' }], maxSeconds: 0 }, fine).ok, true)
  const fast = judgeGoal({ rule: 'respondsWithin', event: 'open', actuator: 'alarm', is: 'on', seconds: 1 }, fine)
  assert.equal(fast.ok, true); near(fast.actual, 0)
  const slow = runProgram(text('while True:\n    if read_sensor("door"):\n        wait(3)\n        turn_on("alarm")\n'), env)
  const late = judgeGoal({ rule: 'respondsWithin', event: 'open', actuator: 'alarm', is: 'on', seconds: 2 }, slow)
  assert.equal(late.ok, false); near(late.actual, 3)
  assert.equal(judgeGoal({ rule: 'respondsWithin', event: 'open', actuator: 'alarm', is: 'on', seconds: 2 }, runProgram(idle, env)).ok, false)
})
test('a run that stops with an error fails every goal; goal shapes are validated against the environment', () => {
  const run = runProgram(text('x = y'), base())
  assert.equal(run.outcome.end, 'error')
  assert.equal(judgeGoal({ rule: 'maxValue', var: 'temperature', atMost: 100 }, run).ok, false)
  const env = normalizeEnv(base())
  assert.deepEqual(validateGoal({ rule: 'inRange', var: 'temperature', min: 22, max: 28, atLeast: 90 }, env, 'g'), [])
  assert.ok(validateGoal({ rule: 'inRange', var: 'nope', min: 22, max: 28, atLeast: 90 }, env, 'g').length)
  assert.ok(validateGoal({ rule: 'maxStarts', actuator: 'pump', atMost: 1 }, env, 'g').length)
  assert.ok(validateGoal({ rule: 'bogus' }, env, 'g').length)
})

test('the engine folder contains no eval, no Function constructor and no Math.random', async () => {
  const { readdirSync, readFileSync } = await import('node:fs')
  const dir = new URL('../../src/tasks/checkers/auto/', import.meta.url)
  for (const f of readdirSync(dir)) {
    const src = readFileSync(new URL(f, dir), 'utf8').replace(/\/\/.*$/gm, '')
    assert.doesNotMatch(src, /\beval\s*\(|new\s+Function\b|\bFunction\s*\(|Math\.random|Date\.now|dangerouslySetInnerHTML/, f)
  }
})

test('the clock: a short run is a stopwatch (mm:ss), a long run shows the time of day', async () => {
  const { clockText, isShortRun } = await import('../../src/tasks/checkers/auto/index.js')
  const short = normalizeEnv(base({ dt: 1, duration: 120 }))
  assert.equal(isShortRun(short), true)
  assert.equal(clockText(short, 75), '01:15')
  const day = normalizeEnv(base({ dt: 60, duration: 86400, start: 6 * 3600 }))
  assert.equal(isShortRun(day), false)
  assert.equal(clockText(day, 8 * 3600 + 10 * 60), '14:10')
})
