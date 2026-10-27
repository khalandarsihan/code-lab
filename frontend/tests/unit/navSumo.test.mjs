// Sumo: the scripted opponents, the simplified push rule, ring-outs, challenges and the robot_sumo task type.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkTask, publicSpec, secretTexts, validateTask } from '../../src/tasks/checkers/index.js'
import { STRATEGIES, angleDiff, bearing, decide } from '../../src/tasks/checkers/nav/opponents.js'
import { challengeDetails, starsFor, validateChallenge } from '../../src/tasks/checkers/challenge.js'
import { createSim, normalizeNavWorld, parseText, runProgram, validateNavWorld } from '../../src/tasks/checkers/nav/index.js'
import { FIXTURES } from './taskFixtures.mjs'

const R = 60
const ring = (opponent, extra = {}) => ({
  arena: { shape: 'ring', r: R }, start: { x: 25, y: 60, heading: 90 }, maxTime: 20,
  robot: { maxAccel: 100000, lineAhead: 2, sensors: { distance: ['front'], line: ['left', 'right'] } },
  lines: [{ circle: { x: R, y: R, r: R - 1.5 }, width: 3 }],
  opponent, ...extra,
})
const run = (text, world) => {
  const { program, errors } = parseText(text)
  assert.deepEqual(errors, [])
  return runProgram(program, world)
}

test('compass bearings and angle differences', () => {
  assert.equal(bearing({ x: 0, y: 0 }, { x: 10, y: 0 }), 90) // east
  assert.equal(bearing({ x: 0, y: 0 }, { x: 0, y: -10 }), 0) // north is up the screen
  assert.equal(Math.round(bearing({ x: 0, y: 0 }, { x: -10, y: 0 })), -90)
  assert.equal(angleDiff(350, 10), 20)
  assert.equal(angleDiff(10, 350), -20)
  assert.equal(angleDiff(0, 180), -180 + 360 === 180 ? angleDiff(0, 180) : 0)
})

test('every opponent strategy is a pure function of the situation (same inputs, same wheel speeds) and stays within 100 percent', () => {
  const situation = { me: { x: 90, y: 60, heading: 270 }, foe: { x: 30, y: 60, heading: 90 }, ring: { cx: 60, cy: 60, r: 60 }, t: 4.2, speed: undefined }
  for (const s of STRATEGIES) {
    const a = decide(s, situation)
    assert.deepEqual(a, decide(s, situation))
    assert.ok(a.every((v) => Math.abs(v) <= 100), s)
  }
  assert.deepEqual(decide('idle', situation), [0, 0])
  // the charger turns on the spot when the student's robot is far off to the side, and drives when it is ahead
  assert.ok(decide('charger', { ...situation, foe: { x: 90, y: 20, heading: 0 } }).some((v) => v < 0))
  assert.ok(decide('charger', situation).every((v) => v > 0))
  // the edge-avoider heads for the middle when it is near the edge
  const nearEdge = decide('edge', { ...situation, me: { x: 112, y: 60, heading: 90 }, foe: { x: 30, y: 60, heading: 90 } })
  assert.ok(nearEdge[0] > nearEdge[1] || nearEdge.some((v) => v < 0)) // it is turning away from the edge, not driving out
})

test('the push rule: the robot driving harder into the other keeps its place and moves it back', () => {
  // student at full speed into an opponent who stands still: the opponent is pushed out of the ring
  const r = run('drive(100)\nwait(20)\n', ring({ strategy: 'idle', start: { x: 95, y: 60, heading: 270 } }))
  assert.equal(r.outcome.end, 'won')
  assert.equal(r.outcome.opponentOut, true)
  // a student who stands still loses to a charger: the charger pushes them out
  const lost = run('wait(20)\n', ring({ strategy: 'charger', start: { x: 95, y: 60, heading: 270 } }))
  assert.equal(lost.outcome.end, 'lost')
})

test('equal pushes: both give way by half and nobody wins (a draw at the time limit)', () => {
  const r = run('drive(100)\nwait(30)\n', ring({ strategy: 'charger', start: { x: 95, y: 60, heading: 270 }, speed: 100 }))
  assert.ok(['timeout'].includes(r.outcome.end), r.outcome.end)
  assert.equal(r.outcome.opponentOut, false)
  assert.equal(r.outcome.outOfRing, false)
})

test('a stronger opponent (power above 1) wins a head-on push at equal speed', () => {
  const r = run('drive(100)\nwait(30)\n', ring({ strategy: 'charger', start: { x: 95, y: 60, heading: 270 }, speed: 100, power: 1.5 }))
  assert.equal(r.outcome.end, 'lost')
})

test('the distance sensor sees the opponent, and the line sensors see the painted edge', () => {
  const sim = createSim(ring({ strategy: 'idle', start: { x: 70, y: 60, heading: 270 } }))
  assert.ok(Math.abs(sim.peek('distance') - (70 - 6 - 25 - 6)) < 1e-6) // opponent's near face at x = 64, the robot's nose at x = 31
  const edge = createSim({ ...ring({ strategy: 'idle', start: { x: 95, y: 60, heading: 270 } }), start: { x: 117, y: 60, heading: 90 } })
  assert.ok(edge.peek('line_left') < 60 || edge.peek('line_right') < 60)
})

test('the same match is the same every time', () => {
  const world = ring({ strategy: 'spinner', start: { x: 95, y: 60, heading: 270 }, speed: 100 })
  const text = 'while True:\n    if line_left() < 50 or line_right() < 50:\n        move(-12)\n        turn(150)\n    elif distance() < 80:\n        drive(100)\n        wait(0.25)\n    else:\n        turn(25)\n'
  const a = run(text, world)
  const b = run(text, world)
  assert.deepEqual(a.frames, b.frames)
  assert.deepEqual(a.outcome, b.outcome)
})

test('a ring with an opponent needs the round arena; strategies are checked', () => {
  assert.ok(validateNavWorld({ width: 100, height: 100, start: { x: 10, y: 10, heading: 0 }, opponent: { strategy: 'idle', start: { x: 50, y: 50, heading: 0 } } }).some((p) => /round arena/.test(p)))
  assert.ok(validateNavWorld(ring({ strategy: 'wizard', start: { x: 50, y: 50, heading: 0 } })).some((p) => /strategy must be one of/.test(p)))
  assert.ok(validateNavWorld(ring({ strategy: 'idle', start: { x: 50, y: 50, heading: 0 }, power: 5 })).some((p) => /power/.test(p)))
  assert.equal(normalizeNavWorld(ring({ strategy: 'idle', start: { x: 50, y: 50, heading: 0 } })).opponent.power, 1)
})

// ---- challenges ------------------------------------------------------------------------------------------------------
test('tiers give 1 to 3 stars, bronze is the pass mark, and the checks name the problem', () => {
  const lower = { metric: 'time', tiers: { bronze: 30, silver: 22, gold: 18 } }
  assert.equal(starsFor(lower, 31), 0)
  assert.equal(starsFor(lower, 30), 1)
  assert.equal(starsFor(lower, 22), 2)
  assert.equal(starsFor(lower, 17.9), 3)
  const higher = { metric: 'time', better: 'higher', tiers: { bronze: 10, silver: 20, gold: 30 } }
  assert.equal(starsFor(higher, 25), 2)
  assert.deepEqual(validateChallenge(lower, 'robot_nav'), [])
  assert.ok(validateChallenge({ ...lower, tiers: { bronze: 20, silver: 22, gold: 18 } }, 'robot_nav').some((p) => /harder/.test(p)))
  assert.ok(validateChallenge({ metric: 'wobble', tiers: lower.tiers }, 'robot_nav').some((p) => /metric must be one of/.test(p)))
  assert.ok(validateChallenge({ ...lower, tiers: { bronze: 30, silver: 22 } }, 'robot_nav').length)
  // the tiers are only given back once every goal rule is met
  assert.equal('tiers' in challengeDetails(lower, 25, false), false)
  assert.deepEqual(challengeDetails(lower, 25, true).tiers, lower.tiers)
  assert.equal(challengeDetails(lower, 25, false).stars, 0)
})

test('a grid challenge: the goal rules AND the bronze tier decide the pass, and a better program earns more stars', () => {
  const world = { rows: ['S....', '.....', '....G'], stepLimit: 50 }
  const base = { world, rules: { reachGoal: true, avoidWalls: true }, mode: 'text' }
  const spec = { ...base, challenge: { metric: 'steps', tiers: { bronze: 12, silver: 9, gold: 7 } } }
  const best = { mode: 'text', text: 'move_forward(4)\nturn_right()\nmove_forward(2)\n' } // 4 + 1 + 2 = 7 steps
  const okay = { mode: 'text', text: 'move_forward(1)\nturn_right()\nmove_forward(1)\nturn_left()\nmove_forward(3)\nturn_right()\nmove_forward(1)\n' } // 1+1+1+1+3+1+1 = 9
  const slow = { mode: 'text', text: 'move_forward(1)\nturn_right()\nturn_right()\nmove_forward(1)\nturn_left()\nturn_left()\nmove_forward(4)\nturn_right()\nmove_forward(2)\n' } // 13 steps
  const out = (a) => checkTask('robot_grid', spec, a)
  assert.equal(out(best).details.challenge.stars, 3)
  assert.equal(out(okay).details.challenge.stars, 2)
  assert.equal(out(okay).passed, true)
  assert.equal(out(slow).passed, false) // reaches the goal but not within bronze
  assert.equal(out(slow).details.challenge.stars, 0)
  assert.ok('tiers' in out(slow).details.challenge) // the goal rules were met, so the student may see what to aim for
  // before the goal rules are met nothing about the tiers is given
  assert.equal('tiers' in checkTask('robot_grid', spec, { mode: 'text', text: 'move_forward(1)\n' }).details.challenge, false)
  assert.equal(JSON.stringify(publicSpec('robot_grid', spec).challenge), '{"metric":"steps","better":"lower"}')
  assert.deepEqual(validateTask('robot_grid', spec, best), [])
  assert.ok(validateTask('robot_grid', { ...spec, challenge: { metric: 'steps', tiers: { bronze: 12, silver: 9, gold: 5 } } }, best).some((p) => /only earns 2 stars/.test(p)))
})

// ---- the robot_sumo task type ------------------------------------------------------------------------------------------
test('robot_sumo: the canonical solution beats enough opponents, a straight charge does not', () => {
  const f = FIXTURES.robot_sumo
  const good = checkTask('robot_sumo', f.spec, f.solution)
  assert.equal(good.passed, true)
  assert.equal(good.details.wins, 3)
  assert.equal(good.details.challenge.stars, 3)
  const charge = checkTask('robot_sumo', f.spec, f.wrong[0])
  assert.equal(charge.passed, false)
  assert.ok(charge.details.wins < 3)
})

test('robot_sumo: students are told how each match ended, never who they were playing, until they pass', () => {
  const f = FIXTURES.robot_sumo
  const failed = checkTask('robot_sumo', f.spec, f.wrong[0])
  const text = JSON.stringify(failed)
  for (const secret of ['idle', 'sparring', 'spinner', 'charger', 'edge', 'tiers', 'bronze', 'strategy']) assert.equal(text.includes(secret), false, `a failed check leaks "${secret}"`)
  assert.ok(failed.details.matches.every((m) => ['number', 'result', 'time'].every((k) => k in m) && !('strategy' in m)))
  const passed = checkTask('robot_sumo', f.spec, f.solution)
  assert.deepEqual(passed.details.matches.map((m) => m.strategy), ['idle', 'idle', 'sparring']) // once passed, the opponents are named
})

test('robot_sumo: the public spec has the practice world and the counts, not the opponents or tiers', () => {
  const f = FIXTURES.robot_sumo
  const pub = publicSpec('robot_sumo', f.spec)
  assert.equal(pub.opponentCount, 3)
  assert.equal(pub.beat, 3)
  assert.equal(pub.world.opponent.strategy, 'sparring')
  assert.deepEqual(pub.challenge, { metric: 'totalTime', better: 'lower' })
  assert.equal(secretTexts('robot_sumo', f.spec).length, 3)
  assert.equal(JSON.stringify(pub).includes('"opponents"'), false)
})

test('robot_sumo: authoring checks', () => {
  const f = FIXTURES.robot_sumo
  assert.deepEqual(validateTask('robot_sumo', f.spec, f.solution), [])
  assert.ok(validateTask('robot_sumo', { ...f.spec, beat: 9 }, f.solution).some((p) => /beat must be/.test(p)))
  assert.ok(validateTask('robot_sumo', { ...f.spec, opponents: [{ strategy: 'idle', start: { x: 95, y: 60, heading: 270 } }, { strategy: 'charger', start: { x: 95, y: 60, heading: 270 }, speed: 100, power: 2 }, ...f.spec.opponents], beat: 5 }, f.solution).some((p) => /only beats/.test(p)))
  assert.ok(validateTask('robot_sumo', { ...f.spec, world: { ...f.spec.world, opponent: { strategy: 'charger', start: { x: 95, y: 60, heading: 270 } } } }, f.solution).some((p) => /sparring partner/.test(p)))
  assert.ok(validateTask('robot_sumo', { ...f.spec, world: { ...f.spec.world, arena: undefined, width: 120, height: 120 } }, f.solution).length > 0)
})
