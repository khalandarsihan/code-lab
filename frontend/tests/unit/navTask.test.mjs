// The robot_nav task type: every goal rule, hidden worlds, the margin checks, and what a student's page may be given.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkTask, emptyAnswer, publicSpec, secretTexts, validateTask } from '../../src/tasks/checkers/index.js'
import { convertAnswer } from '../../src/tasks/checkers/robot_nav.js'
import { FIXTURES } from './taskFixtures.mjs'

const text = (t) => ({ mode: 'text', text: t })
const ROBOT = { sensors: { distance: ['front', 'left', 'right'], line: ['left', 'center', 'right'], bumper: true, light: true }, maxAccel: 600 }
const room = (extra = {}) => ({ width: 300, height: 200, start: { x: 30, y: 100, heading: 90 }, robot: ROBOT, maxTime: 30, ...extra })
const task = (world, rules, extra = {}) => ({ world, rules, mode: 'text', starter: { text: 'stop()\n' }, ...extra })
const passes = (spec, answer) => checkTask('robot_nav', spec, text(answer))

test('reachGoal and finishWithin: the goal is reached, in time', () => {
  const world = room({ zones: [{ id: 'goal', kind: 'goal', shape: 'rect', x: 230, y: 70, w: 50, h: 60 }] })
  const fast = 'drive(100)\nwait(20)\n'
  const slow = 'drive(30)\nwait(60)\n'
  const spec = task(world, { reachGoal: true, finishWithin: 12 })
  assert.equal(passes(spec, fast).passed, true) // 200 cm at 30 cm/s = 7 s
  const late = passes(spec, slow)
  assert.equal(late.passed, false)
  assert.equal(late.details.rules.find((r) => r.rule === 'reachGoal').ok, true)
  assert.equal(late.details.rules.find((r) => r.rule === 'finishWithin').ok, false)
  assert.equal(passes(spec, 'stop()\n').passed, false)
})

test('maxLineError and maxLineErrorPeak: a robot that only sits still does not pass by having zero error', () => {
  const world = room({ lines: [{ points: [[20, 100], [280, 100]], width: 4, track: true }], zones: [{ id: 'goal', kind: 'goal', shape: 'rect', x: 250, y: 80, w: 40, h: 40 }] })
  const spec = task(world, { reachGoal: true, maxLineError: 1.5, maxLineErrorPeak: 3 })
  const follower = 'while True:\n    error = line_left() - line_right()\n    set_speed(70 + 0.5 * error, 70 - 0.5 * error)\n'
  assert.equal(passes(spec, follower).passed, true)
  const idle = task(world, { maxLineError: 1.5 })
  assert.equal(passes(idle, 'wait(1)\n').passed, false)
  assert.equal(passes(task(world, { maxLineError: 1.5 }), 'turn(20)\nmove(100)\n').passed, false)
})

test('noCollisions and maxCollisions count bumps', () => {
  const world = room({ obstacles: [{ shape: 'circle', x: 150, y: 100, r: 15 }] })
  const bump = 'drive(100)\nwait(5)\nstop()\n'
  assert.equal(passes(task(world, { noCollisions: true }), bump).passed, false)
  assert.equal(passes(task(world, { maxCollisions: 1 }), bump).passed, true)
  assert.equal(passes(task(world, { noCollisions: true }), 'turn(-30)\nmove(80)\nturn(30)\nmove(60)\n').passed, true)
})

test('stopGap, programEnds, endInZone, finalHeading, minDistance and maxDistance', () => {
  const world = room({ zones: [{ id: 'home', kind: 'zone', shape: 'circle', x: 100, y: 100, r: 15 }] })
  assert.equal(passes(task(world, { stopGap: { min: 10, max: 30 } }), 'while distance() > 20:\n    drive(60)\nstop()\n').passed, true)
  assert.equal(passes(task(world, { stopGap: { min: 10, max: 30 } }), 'move(10)\n').passed, false)
  assert.equal(passes(task(world, { programEnds: true }), 'while True:\n    drive(10)\n').passed, false)
  assert.equal(passes(task(world, { endInZone: 'home' }), 'move(70)\n').passed, true)
  assert.equal(passes(task(world, { endInZone: 'home' }), 'move(20)\n').passed, false)
  assert.equal(passes(task(world, { finalHeading: { deg: 180, tol: 3 } }), 'turn(90)\n').passed, true)
  assert.equal(passes(task(world, { finalHeading: { deg: 180, tol: 3 } }), 'turn(60)\n').passed, false)
  assert.equal(passes(task(world, { minDistance: 90, maxDistance: 110 }), 'move(100)\n').passed, true)
  assert.equal(passes(task(world, { minDistance: 90, maxDistance: 110 }), 'move(50)\n').passed, false)
  assert.equal(passes(task(world, { minDistance: 90, maxDistance: 110 }), 'move(150)\n').passed, false)
})

test('lampRule: the lamp follows the light, with a short delay allowed', () => {
  const world = room({ light: { ambient: 80, schedule: [{ t: 4, ambient: 5 }, { t: 12, ambient: 5 }, { t: 14, ambient: 80 }] }, maxTime: 20 })
  const spec = task(world, { lampRule: { dark: 30, bright: 60, delay: 0.5 } })
  const good = 'while True:\n    if light() < 40:\n        lamp(100)\n    else:\n        lamp(0)\n'
  assert.equal(passes(spec, good).passed, true)
  assert.equal(passes(spec, 'lamp(100)\nwait(20)\n').passed, false) // always on
  assert.equal(passes(spec, 'wait(20)\n').passed, false) // never on
  assert.equal(passes(spec, 'while True:\n    if light() < 40:\n        lamp(100)\n').passed, false) // never switches off again
})

test('program rules: maxBlocks, loops, conditionals, functions, proportional terms, sensors used', () => {
  const world = room({ lines: [{ points: [[20, 100], [280, 100]], width: 4, track: true }] })
  const prop = 'while True:\n    error = line_left() - line_right()\n    set_speed(60 + 0.5 * error, 60 - 0.5 * error)\n'
  const bang = 'while True:\n    if line_left() < 50:\n        set_speed(30, 70)\n    elif line_right() < 50:\n        set_speed(70, 30)\n    else:\n        set_speed(70, 70)\n'
  const base = { maxLineError: 3 }
  assert.equal(passes(task(world, { ...base, mustUseProportional: true }), prop).passed, true)
  assert.equal(passes(task(world, { ...base, mustUseProportional: true }), bang).passed, false)
  assert.equal(passes(task(world, { ...base, mustUseConditional: true }), bang).passed, true)
  assert.equal(passes(task(world, { ...base, mustUseConditional: true }), prop).passed, false)
  assert.equal(passes(task(world, { ...base, mustUseLoop: true, maxBlocks: 3 }), prop).passed, true)
  assert.equal(passes(task(world, { ...base, maxBlocks: 2 }), prop).passed, false)
  assert.equal(passes(task(world, { ...base, mustUseFunction: true }), 'def go():\n    move(100)\ngo()\n').passed, true)
  assert.equal(passes(task(world, { ...base, mustUseSensors: ['line_left', 'line_right'] }), prop).passed, true)
  assert.equal(passes(task(world, { ...base, mustUseSensors: ['light'] }), prop).passed, false)
})

test('blocks outside the allowed list fail the task (text is held to the same list)', () => {
  const world = room()
  const spec = task(world, { minDistance: 40 }, { allowedBlocks: ['move'] })
  assert.equal(passes(spec, 'move(50)\n').passed, true)
  const out = passes(spec, 'move(25)\nturn(0)\nmove(25)\n')
  assert.equal(out.passed, false)
  assert.deepEqual(out.details.notAllowed, ['turn'])
})

test('hidden worlds count, and only say HOW they failed', () => {
  const f = FIXTURES.robot_nav
  const lucky = checkTask('robot_nav', f.spec, f.wrong[0])
  assert.equal(lucky.passed, false)
  const worlds = lucky.details.worlds
  assert.equal(worlds.length, 3)
  assert.equal(worlds[0].passed, true)
  assert.equal(worlds[1].hidden, true)
  assert.equal(worlds[1].passed, false)
  // a hidden world gets no pose, no failure place, no numbers
  assert.deepEqual(Object.keys(worlds[1]).sort(), ['code', 'end', 'hidden', 'passed', 'reachedGoal'])
  assert.ok(lucky.details.rules.find((r) => r.rule === 'stopGap').hiddenFailed >= 1)
})

test('a student page is never given hidden worlds, the solution or anything a rule did not say', () => {
  const f = FIXTURES.robot_nav
  const pub = publicSpec('robot_nav', f.spec)
  assert.equal(pub.hiddenCount, 2)
  assert.deepEqual(Object.keys(pub).sort(), ['allowedBlocks', 'graph', 'hiddenCount', 'mode', 'prompt', 'rules', 'starter', 'world'])
  assert.equal(JSON.stringify(pub).includes('Short room'), false)
  assert.equal(secretTexts('robot_nav', f.spec).length, 2)
  // even when an author puts tiers on the task, they do not reach the page
  const withTiers = { ...f.spec, challenge: { tiers: { bronze: { metric: 'time', max: 30 } } } }
  assert.equal(JSON.stringify(publicSpec('robot_nav', withTiers)).includes('bronze'), false)
})

test('authoring checks: bad worlds, rules that need things the world lacks, fragile thresholds, unsolvable hidden worlds', () => {
  const f = FIXTURES.robot_nav
  const sol = f.solution
  const with_ = (patch) => ({ ...f.spec, ...patch })
  assert.deepEqual(validateTask('robot_nav', f.spec, sol), [])
  assert.ok(validateTask('robot_nav', with_({ rules: { reachGoal: true } }), sol).some((p) => /reachGoal needs a zone of kind "goal"/.test(p)))
  assert.ok(validateTask('robot_nav', with_({ rules: { maxLineError: 2 } }), sol).some((p) => /painted line/.test(p)))
  assert.ok(validateTask('robot_nav', with_({ rules: { mustUseLoop: true } }), sol).some((p) => /at least one goal rule/.test(p)))
  assert.ok(validateTask('robot_nav', with_({ rules: { stopGap: { max: 25 }, bogus: 1 } }), sol).some((p) => /unknown field "bogus"/.test(p)))
  assert.ok(validateTask('robot_nav', with_({ world: { ...f.spec.world, width: 5 } }), sol).length > 0)
  // a hidden world the canonical solution cannot solve (the wall is out of its reach: too short a time)
  const unsolvable = with_({ hiddenWorlds: [{ ...f.spec.hiddenWorlds[0], robot: { sensors: { distance: ['front'] }, maxRange: 10 } }] })
  assert.ok(validateTask('robot_nav', unsolvable, sol).some((p) => /hidden world 1/.test(p)))
  // a threshold the solution only just meets is reported as borderline
  const tight = with_({ rules: { ...f.spec.rules, stopGap: { min: 15, max: 23 } } })
  assert.ok(validateTask('robot_nav', tight, sol).some((p) => /only just meets|stops passing/.test(p)))
  // a starter that already solves the task is reported
  assert.ok(validateTask('robot_nav', with_({ starter: { text: sol.text } }), sol).some((p) => /empty answer passes/.test(p)))
})

test('the same answer is judged the same way every time, in blocks or in text', () => {
  const f = FIXTURES.robot_nav
  const a = checkTask('robot_nav', f.spec, f.solution)
  const b = checkTask('robot_nav', f.spec, f.solution)
  assert.deepEqual(a, b)
  const blocks = convertAnswer(f.solution, 'blocks')
  assert.ok(blocks)
  assert.equal(checkTask('robot_nav', f.spec, blocks).passed, true)
  assert.equal(convertAnswer(blocks, 'text').text, f.solution.text)
  assert.equal(emptyAnswer('robot_nav', f.spec).mode, 'blocks')
})
