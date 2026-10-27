// The continuous (navigation) robot engine: hand-calculated kinematics, sensors, collisions, determinism, termination against
// hostile programs, and the text <-> blocks round trip.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  LIMITS, compileBlocks, compileAnswer, createSim, normalizeNavWorld, parseText, printProgram, programToBlocks, runProgram, usesProportional, validateNavWorld,
} from '../../src/tasks/checkers/nav/index.js'

// A big empty arena, a robot that reaches its speed at once (so the hand sums are exact), start in the middle facing east.
const arena = (extra = {}) => ({
  width: 400, height: 300, start: { x: 50, y: 150, heading: 90 }, maxTime: 30,
  robot: { maxAccel: 100000, sensors: { distance: ['front', 'left', 'right'], line: ['left', 'center', 'right'], bumper: true, light: true } },
  ...extra,
})
const run = (text, world = arena(), options) => {
  const { program, errors } = parseText(text)
  assert.deepEqual(errors, [], text)
  return runProgram(program, world, options)
}
const near = (a, b, tol, label) => assert.ok(Math.abs(a - b) <= tol, `${label ?? ''} expected ${b} +- ${tol}, got ${a}`)

// ---- kinematics -----------------------------------------------------------------------------------------------------
test('straight line: 50 % speed (15 cm/s) for 2 s is exactly 30 cm', () => {
  const r = run('set_speed(50, 50)\nwait(2)\nstop()\n')
  near(r.outcome.finalPose.x, 80, 1e-6, 'x')
  near(r.outcome.finalPose.y, 150, 1e-6, 'y')
  near(r.metrics.distance, 30, 1e-6, 'distance')
})

test('move(60) travels 60 cm and stops, exactly', () => {
  const r = run('move(60)\n')
  near(r.outcome.finalPose.x, 110, 1e-6)
  assert.equal(r.outcome.end, 'finished')
  // 60 cm at 75 % of 30 cm/s = 22.5 cm/s -> 2.667 s
  near(r.metrics.time, 2.68, 0.05, 'time')
})

test('in-place turn: 90 degrees right turns to heading 180 (south) without moving', () => {
  const r = run('turn(90)\n')
  near(r.outcome.finalPose.heading, 180, 1e-6)
  near(r.outcome.finalPose.x, 50, 1e-9)
  near(r.outcome.finalPose.y, 150, 1e-9)
  // robot turn rate: maxSpeed / wheelBase = 3 rad/s = 171.9 deg/s -> 90 degrees in 0.5236 s (27 ticks of 20 ms)
  near(r.metrics.time, 0.54, 0.021, 'turn time')
})

test('turn(-90) turns left and a square returns to the start', () => {
  const left = run('turn(-90)\n')
  near(left.outcome.finalPose.heading, 0, 1e-6)
  const sq = run('for _ in range(4):\n    move(50)\n    turn(90)\n')
  near(sq.outcome.finalPose.x, 50, 1e-6)
  near(sq.outcome.finalPose.y, 150, 1e-6)
  near(sq.outcome.finalPose.heading, 90, 1e-6)
})

test('an arc: wheels at 60 % and 40 % of 30 cm/s make a circle of radius (b/2)(vl+vr)/(vl-vr)', () => {
  // vl = 18, vr = 12 cm/s, wheel base 10: v = 15 cm/s, omega = 6/10 = 0.6 rad/s, radius = v/omega = 25 cm.
  // After 2*pi/0.6 = 10.472 s the robot is back near the start; after a quarter (2.618 s) it has turned 90 degrees.
  const r = run('set_speed(60, 40)\nwait(2.62)\nstop()\n')
  near(r.outcome.finalPose.heading, 90 + 90.07, 0.2, 'heading')
  // centre of the circle is 25 cm to the right of the start (south), so a quarter turn ends at (50+25, 150+25)
  near(r.outcome.finalPose.x, 75, 0.7, 'x')
  near(r.outcome.finalPose.y, 175, 0.7, 'y')
})

test('acceleration limit: with the default 150 cm/s^2 a wheel needs 0.2 s to reach 30 cm/s', () => {
  const world = arena({ robot: { sensors: { distance: ['front'] } } })
  const r = run('set_speed(100, 100)\nwait(1)\nstop()\n', world)
  // 0.2 s ramp covers 3 cm, then 0.8 s at 30 cm/s = 24 cm: 27 cm, plus the 0.2 s coast to a stop (3 cm) after stop()
  near(r.outcome.finalPose.x - 50, 30, 0.7)
})

test('wheel speed limit: speeds above 100 % are clamped', () => {
  const r = run('set_speed(500, 500)\nwait(1)\nstop()\n')
  near(r.outcome.finalPose.x, 80, 1e-6)
})

// ---- sensors --------------------------------------------------------------------------------------------------------
test('distance sensor: rays hit the wall, an obstacle, and report the max range when nothing is there', () => {
  const world = arena({ start: { x: 100, y: 150, heading: 90 }, obstacles: [{ shape: 'circle', x: 200, y: 150, r: 10 }] })
  const sim = createSim(world)
  // sensor ray starts at the robot's edge (6 cm ahead): the circle's near face is at x = 190
  near(sim.peek('distance'), 190 - 106, 1e-6, 'obstacle')
  const sim2 = createSim(arena({ start: { x: 100, y: 150, heading: 90 } }))
  near(sim2.peek('distance'), 100, 1e-6, 'max range') // the wall is 294 cm away, farther than the 100 cm range
  const sim3 = createSim(arena({ start: { x: 350, y: 150, heading: 90 } }))
  near(sim3.peek('distance'), 400 - 356, 1e-6, 'wall')
  const sim4 = createSim(arena({ start: { x: 100, y: 150, heading: 90 }, obstacles: [{ shape: 'rect', x: 150, y: 140, w: 20, h: 20 }] }))
  near(sim4.peek('distance'), 150 - 106, 1e-6, 'rect')
})

test('left and right distance sensors point 30 degrees off the front', () => {
  const sim = createSim(arena({ start: { x: 100, y: 20, heading: 90 } })) // 20 cm below the top wall, facing east
  const left = sim.peek('distance_left') // 30 degrees to the left of east = towards the top wall (north-east)
  // ray from (100 + 6 sin 60, 20 - 6 cos 60) = (105.196, 17); direction (cos 30, -sin 30)... hits y=0 after 17/sin30 = 34 cm
  near(left, 34, 1e-6)
  const right = sim.peek('distance_right') // towards the bottom wall (south-east), 280 cm away: beyond the range
  near(right, 100, 1e-6)
})

test('line sensors: dark on the line, bright off it, and a smooth edge in between', () => {
  const world = arena({ lines: [{ points: [[0, 150], [400, 150]], width: 4 }], start: { x: 100, y: 150, heading: 90 } })
  const sim = createSim(world)
  near(sim.peek('line_center'), 0, 1e-6)
  // moving the robot 10 cm sideways puts every sensor on white floor
  const off = createSim(arena({ lines: [{ points: [[0, 150], [400, 150]], width: 4 }], start: { x: 100, y: 160, heading: 90 } }))
  near(off.peek('line_center'), 100, 1e-6)
  // exactly on the edge (2 cm from the centre of a 4 cm line) the reading is halfway
  const edge = createSim(arena({ lines: [{ points: [[0, 150], [400, 150]], width: 4 }], start: { x: 100, y: 152, heading: 90 } }))
  near(edge.peek('line_center'), 50, 1e-6)
})

test('light sensor: the ambient level follows the schedule and sources add light near them', () => {
  const world = arena({ light: { ambient: 80, schedule: [{ t: 10, ambient: 20 }], sources: [] } })
  const sim = createSim(world)
  near(sim.peek('light'), 80, 1e-9)
  for (let i = 0; i < 250; i++) sim.step() // 5 s: halfway down the ramp from 80 to 20
  near(sim.peek('light'), 50, 1e-6)
  const lamp = createSim(arena({ light: { ambient: 0, sources: [{ x: 50, y: 150, intensity: 60, radius: 30 }] } }))
  near(lamp.peek('light'), 60, 1e-9)
})

test('bumper, compass and clock', () => {
  const r = run('while not bumper():\n    drive(100)\nstop()\n', arena({ start: { x: 350, y: 150, heading: 90 } }))
  assert.equal(r.metrics.collisions, 1)
  const h = run('turn(45)\nx = heading()\nmove(x)\n') // heading is 135 after the turn
  near(h.outcome.finalPose.heading, 135, 1e-6)
  const t = run('wait(1.5)\nmove(time())\n')
  assert.ok(t.metrics.time > 1.5)
})

test('a sensor the robot does not carry is a friendly error, not a number', () => {
  const world = arena({ robot: { sensors: { distance: ['front'] } } })
  const r = run('x = light()\n', world)
  assert.equal(r.outcome.end, 'error')
  assert.equal(r.outcome.code, 'no_sensor')
  assert.match(r.outcome.message, /light sensor/)
})

test('sensor noise is off unless the world asks for it, and then it is seeded and repeatable', () => {
  const prog = 'x = distance()\nmove(x / 10)\n'
  const start = { start: { x: 330, y: 150, heading: 90 } } // the wall is 64 cm ahead: inside the sensor's range
  const quiet = run(prog, arena(start))
  assert.deepEqual(quiet.outcome.finalPose, run(prog, arena(start)).outcome.finalPose)
  near(quiet.outcome.finalPose.x, 336.4, 1e-6)
  const noisy = arena({ ...start, noise: { seed: 5, distance: 3 } })
  const a = run(prog, noisy)
  assert.deepEqual(a.outcome.finalPose, run(prog, noisy).outcome.finalPose)
  assert.notEqual(a.outcome.finalPose.x, quiet.outcome.finalPose.x)
  const c = run(prog, arena({ ...start, noise: { seed: 6, distance: 3 } }))
  assert.notEqual(c.outcome.finalPose.x, a.outcome.finalPose.x)
})

// ---- collisions -----------------------------------------------------------------------------------------------------
test('a wall stops the robot: it ends up one radius from the wall and the bump is recorded once', () => {
  const r = run('drive(100)\nwait(20)\n', arena({ start: { x: 300, y: 150, heading: 90 }, maxTime: 10 }))
  near(r.outcome.finalPose.x, 394, 1e-6) // wall at 400, radius 6
  assert.equal(r.metrics.collisions, 1)
  assert.equal(r.outcome.end, 'stuck') // pushing against a wall for 3 s with nowhere to go
  assert.equal(r.outcome.failure.kind, 'stuck')
})

test('onCollision "end" ends the run as crashed, with the place of the crash', () => {
  const r = run('drive(100)\nwait(20)\n', arena({ start: { x: 300, y: 150, heading: 90 }, onCollision: 'end' }))
  assert.equal(r.outcome.end, 'crashed')
  assert.equal(r.outcome.failure.kind, 'crash')
  near(r.outcome.failure.x, 394, 1e-6)
})

test('obstacles are solid (circle and rectangle) and walls are line segments', () => {
  const circle = run('drive(100)\nwait(5)\n', arena({ start: { x: 100, y: 150, heading: 90 }, obstacles: [{ shape: 'circle', x: 200, y: 150, r: 10 }], maxTime: 8 }))
  near(circle.outcome.finalPose.x, 200 - 10 - 6, 1e-6)
  const rect = run('drive(100)\nwait(5)\n', arena({ start: { x: 100, y: 150, heading: 90 }, obstacles: [{ shape: 'rect', x: 200, y: 100, w: 30, h: 100 }], maxTime: 8 }))
  near(rect.outcome.finalPose.x, 200 - 6, 1e-6)
  const wall = run('drive(100)\nwait(5)\n', arena({ start: { x: 100, y: 150, heading: 90 }, walls: [{ x1: 220, y1: 0, x2: 220, y2: 300 }], maxTime: 8 }))
  near(wall.outcome.finalPose.x, 214, 1e-6)
})

test('a robot can push a target disc, which is not a collision', () => {
  const r = run('move(80)\n', arena({ start: { x: 100, y: 150, heading: 90 }, targets: [{ x: 130, y: 150, r: 5 }] }))
  assert.equal(r.metrics.collisions, 0)
  const last = r.frames.at(-1)
  assert.ok(last.b[0][0] > 175, 'the target was pushed along')
})

test('a robot that leaves a round ring has fallen out', () => {
  const ring = { arena: { shape: 'ring', r: 50 }, start: { x: 50, y: 50, heading: 90 }, robot: { maxAccel: 100000 }, maxTime: 20 }
  const r = run('drive(100)\nwait(10)\n', ring)
  assert.equal(r.outcome.end, 'out_of_ring')
})

// ---- goals ----------------------------------------------------------------------------------------------------------
test('reaching a goal zone ends the run at once with the time', () => {
  const world = arena({ zones: [{ id: 'goal', kind: 'goal', shape: 'rect', x: 150, y: 120, w: 40, h: 60 }] })
  const r = run('drive(100)\nwait(20)\n', world)
  assert.equal(r.outcome.end, 'reached_goal')
  assert.equal(r.outcome.goalId, 'goal')
  assert.ok(r.outcome.goalAt > 3 && r.outcome.goalAt < 4.5)
})

// ---- line following metrics -----------------------------------------------------------------------------------------
test('line error is measured while the robot moves, and a robot on the line scores 0', () => {
  const world = arena({ lines: [{ points: [[0, 150], [400, 150]], width: 4, track: true }] })
  const r = run('move(100)\n', world)
  near(r.metrics.lineErrorMean, 0, 1e-9)
  near(r.metrics.lineErrorMax, 0, 1e-9)
  const off = run('turn(10)\nmove(100)\n', world)
  assert.ok(off.metrics.lineErrorMax > 5)
  assert.ok(off.metrics.offLineAt > 0)
  assert.equal(off.outcome.failure.kind, 'off_line')
})

test('proportional line following beats on/off on a curve (the graph lesson), and both stay on a gentle line', () => {
  const points = Array.from({ length: 41 }, (_, i) => [20 + i * 8, 150 + 40 * Math.sin(i / 6)])
  const w2 = arena({ start: { x: 20, y: 150, heading: 90 }, lines: [{ points, width: 4, track: true }], robot: { maxAccel: 600, sensors: { line: ['left', 'right'] } }, maxTime: 14 })
  const onoff = run('while True:\n    if line_left() < 50:\n        set_speed(10, 40)\n    elif line_right() < 50:\n        set_speed(40, 10)\n    else:\n        set_speed(40, 40)\n', w2)
  const prop = run('while True:\n    error = line_left() - line_right()\n    set_speed(40 + 0.5 * error, 40 - 0.5 * error)\n', w2)
  assert.ok(onoff.metrics.lineErrorMean < 6, `on/off mean ${onoff.metrics.lineErrorMean}`)
  assert.ok(prop.metrics.lineErrorMean < onoff.metrics.lineErrorMean * 0.6, `prop ${prop.metrics.lineErrorMean} vs on/off ${onoff.metrics.lineErrorMean}`)
  assert.ok(usesProportional(parseText('error = line_left() - line_right()\nset_speed(40 + 0.5 * error, 40)\n').program))
  assert.ok(!usesProportional(parseText('set_speed(40, 40)\n').program))
})

// ---- determinism and termination ------------------------------------------------------------------------------------
test('the same program in the same world gives identical traces', () => {
  const world = arena({ obstacles: [{ shape: 'circle', x: 200, y: 150, r: 20 }], lines: [{ points: [[0, 100], [400, 120]], width: 3 }] })
  const text = 'while True:\n    if distance() < 30:\n        turn(45)\n    else:\n        set_speed(50 + line_left() / 10, 50)\n'
  const a = run(text, world)
  const b = run(text, world)
  assert.deepEqual(a.frames, b.frames)
  assert.deepEqual(a.outcome, b.outcome)
  assert.deepEqual(a.metrics, b.metrics)
})

test('adversarial programs always end: empty loops, tight loops, recursion, huge repeats, endless waiting', () => {
  const cases = {
    'while True:\n    pass\n': ['infinite_loop'],
    'while True:\n    x = 1\n': ['infinite_loop'],
    'def f():\n    f()\nf()\n': ['error'], // too deep
    'for i in range(1000):\n    for j in range(1000):\n        for k in range(1000):\n            x = 1\n': ['timeout'],
    'for _ in range(100000):\n    x = 1\n': ['error'],
    'while True:\n    wait(60)\n': ['timeout'],
    'wait(60)\nwait(60)\nwait(60)\nwait(60)\nwait(60)\nwait(60)\n': ['timeout'],
    'x = 1\nwhile x > 0:\n    x = x + 1\n': ['timeout', 'infinite_loop'],
    'def a():\n    b()\n    b()\ndef b():\n    c()\n    c()\ndef c():\n    d()\n    d()\ndef d():\n    a()\n    a()\na()\n': ['error'],
  }
  for (const [text, ends] of Object.entries(cases)) {
    const t0 = Date.now()
    const r = run(text, arena({ maxTime: 20 }), { record: false })
    assert.ok(ends.includes(r.outcome.end), `${JSON.stringify(text)} ended with ${r.outcome.end}, wanted one of ${ends}`)
    assert.ok(Date.now() - t0 < 5000, 'finishes quickly')
  }
})

test('division by zero gives 0 and a note, it never crashes the run', () => {
  const r = run('x = 5 / 0\nmove(x + 10)\n')
  assert.equal(r.outcome.end, 'finished')
  near(r.outcome.finalPose.x, 60, 1e-6)
  assert.deepEqual(r.outcome.notes, ['div_zero'])
})

test('clamp, abs, min and max', () => {
  const r = run('a = clamp(250, 0, 100)\nb = abs(-30)\nc = min(a, b)\nd = max(a, b)\nmove(c + d)\n')
  near(r.outcome.finalPose.x, 50 + 130, 1e-6)
})

test('type mix-ups are friendly errors with line numbers', () => {
  for (const [text, re] of [
    ['if distance():\n    stop()\n', /line 1: The condition needs a yes\/no question but this is a number/],
    ['set_speed(bumper(), 10)\n', /line 1: set_speed needs a number/],
    ['move(10\n', /line 1: I expected a closing bracket/],
    ['set_spede(1, 2)\n', /line 1: I don't know the word 'set_spede'. Did you mean set_speed\?/],
    ['set_speed(1)\n', /set_speed needs two values/],
    ['turn()\n', /turn needs the degrees/],
    ['x = 1 +\n', /line 1: I expected a value/],
    ['import os\n', /not part of this robot language/],
    ['print(1)\n', /not part of this robot language/],
    ['x = eval(1)\n', /not part of this robot language/],
    ['x = "hi"\n', /I don't understand the character/],
    ['if True:\nstop()\n', /line 1: After a line that ends with ":"/],
  ]) {
    const { errors } = parseText(text)
    assert.ok(errors.length > 0 && re.test(errors[0].message), `${JSON.stringify(text)} -> ${errors[0]?.message}`)
  }
})

// ---- text <-> AST <-> blocks round trip -----------------------------------------------------------------------------
const SAMPLES = [
  'set_speed(30, 30)\nwait(0.5)\nstop()\n',
  'for _ in range(4):\n    move(50)\n    turn(90)\n',
  'while True:\n    error = line_left() - line_right()\n    set_speed(40 + 0.5 * error, 40 - 0.5 * error)\n',
  'while not bumper():\n    drive(20)\nstop()\n',
  'def avoid():\n    stop()\n    turn(-90)\n\nwhile True:\n    if distance() < 20 and not bumper():\n        avoid()\n    elif distance_left() > distance_right():\n        turn(-5)\n    else:\n        drive(25)\n',
  'x = clamp(abs(heading() - 90) * -1, -50, min(10, 20))\nlamp(100 - light())\n',
  'x = (1 + 2) * 3 - (4 - 5) / -2\nif x >= 1 or x < -1:\n    move(x)\n',
]
test('text -> AST -> text is stable and text -> blocks -> AST gives the same program', () => {
  for (const text of SAMPLES) {
    const parsed = parseText(text)
    assert.deepEqual(parsed.errors, [], text)
    const printed = printProgram(parsed.program)
    const again = parseText(printed)
    assert.deepEqual(again.errors, [], printed)
    assert.equal(printProgram(again.program), printed, 'printing is stable')
    const strip = (p) => JSON.parse(JSON.stringify(p, (k, v) => (k === 'id' ? undefined : v)))
    assert.deepEqual(strip(again.program), strip(parsed.program), 'same AST after a text round trip')
    const blocks = programToBlocks(parsed.program)
    assert.ok(blocks, `blocks can show: ${text}`)
    const compiled = compileBlocks(blocks)
    assert.deepEqual(compiled.errors, [], JSON.stringify(compiled.errors))
    assert.equal(printProgram(compiled.program), printed, 'blocks give the same program')
  }
})

test('blocks and text give identical simulations', () => {
  const text = 'for _ in range(3):\n    move(40)\n    turn(120)\n'
  const parsed = parseText(text)
  const viaBlocks = compileAnswer({ mode: 'blocks', blocks: programToBlocks(parsed.program) })
  const a = runProgram(parsed.program, arena())
  const b = runProgram(viaBlocks.program, arena())
  assert.deepEqual(a.outcome.finalPose, b.outcome.finalPose)
  assert.equal(a.metrics.time, b.metrics.time)
})

test('hostile blocks give errors, never exceptions', () => {
  for (const state of [null, 7, {}, { blocks: { blocks: [{ type: 'robot_start', next: { block: { type: 'nav_move' } } }] } },
    { blocks: { blocks: [{ type: 'robot_start', next: { block: { type: 'eval', fields: {} } } }] } },
    { blocks: { blocks: [{ type: 'robot_start', next: { block: { type: 'nav_set', fields: { NAME: 'constructor' }, inputs: { VALUE: { block: { type: 'nav_number', fields: { NUM: 'x' } } } } } } }] } }]) {
    const out = compileBlocks(state)
    assert.ok(out.errors.length > 0)
  }
  let deep = { type: 'nav_number', fields: { NUM: 1 } }
  for (let i = 0; i < 300; i++) deep = { type: 'nav_arith', fields: { OP: '+' }, inputs: { A: { block: deep }, B: { block: { type: 'nav_number', fields: { NUM: 1 } } } } }
  const out = compileBlocks({ blocks: { blocks: [{ type: 'robot_start', next: { block: { type: 'nav_move', inputs: { CM: { block: deep } } } } }] } })
  assert.ok(out.errors.length > 0)
})

test('world validation names the problem', () => {
  assert.ok(validateNavWorld({ width: 10, height: 100, start: { x: 1, y: 1, heading: 0 } }).length)
  assert.ok(validateNavWorld(arena({ obstacles: [{ shape: 'blob' }] })).length)
  assert.ok(validateNavWorld(arena({ robot: { sensors: { teleport: true } } })).length)
  assert.deepEqual(validateNavWorld(arena()), [])
  assert.equal(normalizeNavWorld(arena()).onCollision, 'stop')
  assert.ok(LIMITS.maxCallDepth > 0)
})
