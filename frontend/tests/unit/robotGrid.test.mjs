import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkTask, emptyAnswer, hasAnswer, publicSpec, secretTexts, validateTask } from '../../src/tasks/checkers/index.js'
import { convertAnswer } from '../../src/tasks/checkers/robot_grid.js'
import { compileAnswer, printProgram } from '../../src/tasks/checkers/robot/index.js'
import { programToBlocks } from '../../src/tasks/checkers/robot/blocksOut.js'
import { parseText } from '../../src/tasks/checkers/robot/index.js'
import { FIXTURES } from './taskFixtures.mjs'

const text = (t) => ({ mode: 'text', text: t })
const base = (rules, extra = {}) => ({
  world: { rows: ['S..G'], stepLimit: 30 },
  rules,
  ...extra,
})
const rulesOf = (res) => Object.fromEntries(res.details.rules.map((r) => [r.rule, r.ok]))

test('goal rule reachGoal: the program must END on the goal', () => {
  const spec = base({ reachGoal: true })
  assert.equal(checkTask('robot_grid', spec, text('move_forward(3)')).passed, true)
  assert.equal(checkTask('robot_grid', spec, text('move_forward(2)')).passed, false)
  // walking over the goal and on is not "reaching" it
  assert.equal(checkTask('robot_grid', { ...spec, world: { rows: ['S..G.'], stepLimit: 30 } }, text('move_forward(4)')).passed, false)
})

test('goal rule collectAll: every item must be picked up', () => {
  const spec = { world: { rows: ['Siii'], capacity: 3, stepLimit: 30 }, rules: { collectAll: true } }
  const all = 'for _ in range(3):\n    move_forward(1)\n    pick_up()'
  assert.equal(checkTask('robot_grid', spec, text(all)).passed, true)
  assert.equal(checkTask('robot_grid', spec, text('move_forward(1)\npick_up()')).passed, false)
  assert.ok(checkTask('robot_grid', spec, text('move_forward(1)\npick_up()')).score < 1)
})

test('goal rule deliverAll: items must lie on the drop zone', () => {
  const spec = { world: { rows: ['Six'], stepLimit: 30 }, rules: { deliverAll: true } }
  assert.equal(checkTask('robot_grid', spec, text('move_forward(1)\npick_up()\nmove_forward(1)\nput_down()')).passed, true)
  assert.equal(checkTask('robot_grid', spec, text('move_forward(1)\npick_up()\nmove_forward(1)')).passed, false) // still holding it
  assert.equal(checkTask('robot_grid', spec, text('move_forward(1)\npick_up()\nput_down()')).passed, false)
})

test('goal rule maxSteps: counts moves, turns and every other action', () => {
  const spec = base({ reachGoal: true, maxSteps: 3 })
  assert.equal(checkTask('robot_grid', spec, text('move_forward(3)')).passed, true)
  const slow = checkTask('robot_grid', spec, text('wait()\nmove_forward(3)'))
  assert.equal(slow.passed, false)
  assert.equal(rulesOf(slow).maxSteps, false)
  assert.equal(rulesOf(slow).reachGoal, true)
})

test('goal rule maxBlocks: a loop beats copy and paste', () => {
  const spec = base({ reachGoal: true, maxBlocks: 2 })
  assert.equal(checkTask('robot_grid', spec, text('for _ in range(3):\n    move_forward(1)')).passed, true) // 2 blocks
  const long = checkTask('robot_grid', spec, text('move_forward(1)\nmove_forward(1)\nmove_forward(1)'))
  assert.equal(long.passed, false)
  assert.equal(rulesOf(long).maxBlocks, false)
  assert.equal(long.details.metrics.blocks, 3)
})

test('goal rules mustUseLoop, mustUseConditional, mustUseFunction', () => {
  const spec = (rule) => base({ reachGoal: true, [rule]: true })
  assert.equal(checkTask('robot_grid', spec('mustUseLoop'), text('move_forward(3)')).passed, false)
  assert.equal(checkTask('robot_grid', spec('mustUseLoop'), text('for _ in range(3):\n    move_forward(1)')).passed, true)
  assert.equal(checkTask('robot_grid', spec('mustUseConditional'), text('move_forward(3)')).passed, false)
  assert.equal(checkTask('robot_grid', spec('mustUseConditional'), text('move_forward(3)\nif on_goal():\n    wait()')).passed, true)
  assert.equal(checkTask('robot_grid', spec('mustUseFunction'), text('move_forward(3)')).passed, false)
  assert.equal(checkTask('robot_grid', spec('mustUseFunction'), text('def go():\n    move_forward(3)\ngo()')).passed, true)
  // defining a function and never calling it is not "using" it
  assert.equal(checkTask('robot_grid', spec('mustUseFunction'), text('def go():\n    wait()\nmove_forward(3)')).passed, false)
})

test('goal rule avoidWalls: a crash fails even when the goal was reached first', () => {
  const lenient = base({ reachGoal: true })
  const strict = base({ reachGoal: true, avoidWalls: true })
  const crashy = text('move_forward(3)\nmove_forward(1)')
  assert.equal(checkTask('robot_grid', lenient, crashy).passed, true)
  const res = checkTask('robot_grid', strict, crashy)
  assert.equal(res.passed, false)
  assert.equal(res.details.worlds[0].crash.reason, 'edge')
})

test('hidden worlds: a program that only works on the visible world fails', () => {
  const f = FIXTURES.robot_grid
  const lucky = text('for _ in range(1):\n    move_forward(3)\nturn_right()\nmove_forward(2)')
  const res = checkTask('robot_grid', f.spec, lucky)
  assert.equal(res.passed, false)
  assert.equal(res.details.worlds[0].passed, true) // the world the student sees
  assert.deepEqual(res.details.worlds.map((w) => w.hidden), [false, true, true])
  assert.ok(res.details.worlds.slice(1).some((w) => !w.passed))
  assert.ok(res.score > 0 && res.score < 1)
  // hidden worlds say HOW they failed, never WHERE
  for (const w of res.details.worlds.slice(1)) {
    assert.equal(w.crash, undefined)
    assert.equal(w.position, undefined)
  }
  assert.equal(checkTask('robot_grid', f.spec, f.solution).passed, true)
})

test('the public spec has the visible world but never the hidden ones', () => {
  const f = FIXTURES.robot_grid
  const pub = publicSpec('robot_grid', f.spec)
  assert.equal(pub.hiddenCount, 2)
  assert.equal('hiddenWorlds' in pub, false)
  assert.equal(JSON.stringify(pub).includes('"S.",".G"'), false)
  assert.equal(secretTexts('robot_grid', f.spec).length, 2)
  for (const secret of secretTexts('robot_grid', f.spec)) assert.equal(JSON.stringify(pub).includes(secret), false)
})

test('allowed blocks: a program may only use what the task offers (text too)', () => {
  const spec = base({ reachGoal: true }, { allowedBlocks: ['move_forward'] })
  const used = checkTask('robot_grid', spec, text('for _ in range(3):\n    move_forward(1)'))
  assert.equal(used.passed, false)
  assert.deepEqual(used.details.notAllowed, ['repeat'])
  assert.equal(checkTask('robot_grid', spec, text('move_forward(3)')).passed, true)
})

test('compile errors are reported with the line and cost the whole score', () => {
  const res = checkTask('robot_grid', base({ reachGoal: true }), text('move_forward(1)\nmoev_forward(2)'))
  assert.equal(res.passed, false)
  assert.equal(res.score, 0)
  assert.equal(res.details.stage, 'invalid')
  assert.equal(res.details.errors[0].message, "line 2: I don't know the word 'moev_forward'. Did you mean move_forward?")
})

test('blocks answers are marked from the saved Blockly JSON, with the same result as the text', () => {
  const spec = base({ reachGoal: true })
  const program = parseText('for _ in range(3):\n    move_forward(1)').program
  const blocks = { mode: 'blocks', blocks: programToBlocks(program) }
  assert.equal(checkTask('robot_grid', spec, blocks).passed, true)
  assert.equal(printProgram(compileAnswer(blocks).program), printProgram(program))
  assert.equal(convertAnswer(blocks, 'text').text, 'for _ in range(3):\n    move_forward(1)\n')
  assert.deepEqual(convertAnswer(convertAnswer(blocks, 'text'), 'blocks'), blocks)
  // something blocks cannot show stays text
  assert.equal(convertAnswer(text('for i in range(3):\n    move_forward(1)'), 'blocks'), null)
})

test('the metrics the student reports are ignored: the server counts for itself', () => {
  const spec = base({ reachGoal: true, maxSteps: 3 })
  const lying = { ...text('wait()\nmove_forward(3)'), metrics: { steps: 1, blocks: 1 } }
  assert.equal(checkTask('robot_grid', spec, lying).passed, false)
})

test('starters: a text starter on a blocks task is shown as blocks; the unchanged starter is not an answer', () => {
  const f = FIXTURES.robot_grid
  const start = emptyAnswer('robot_grid', f.spec)
  assert.equal(start.mode, 'blocks')
  assert.equal(hasAnswer('robot_grid', f.spec, start), false)
  assert.equal(hasAnswer('robot_grid', f.spec, f.solution), true)
  assert.equal(hasAnswer('robot_grid', f.spec, text('   ')), false)
})

test('the schema finds the usual authoring mistakes', () => {
  const f = FIXTURES.robot_grid
  const v = (patch, solution = f.solution) => validateTask('robot_grid', { ...f.spec, ...patch }, solution)
  assert.ok(v({ rules: {} }).some((p) => /needs at least one goal/.test(p)))
  assert.ok(v({ rules: { reachGoal: true, maxSteps: 0 } }).some((p) => /maxSteps/.test(p)))
  assert.ok(v({ rules: { reachGoal: true, nonsense: true } }).some((p) => /unknown field "nonsense"/.test(p)))
  assert.ok(v({ allowedBlocks: ['move_forward', 'fly'] }).some((p) => /unknown block/.test(p)))
  assert.ok(v({ hiddenWorlds: [{ rows: ['S#G'] }] }).some((p) => /hiddenWorlds\[0\].*cannot be reached/.test(p)))
  assert.ok(v({ world: { rows: ['S...', '###.', '....'] } }).some((p) => /reachGoal needs a goal/.test(p)))
  assert.ok(v({}, text('move_forward(1)')).some((p) => /does not pass/.test(p)))
  assert.ok(v({ starter: { text: f.solution.text } }).some((p) => /empty answer passes/.test(p)))
  assert.ok(v({ mode: 'blocks' }, text('for i in range(3):\n    move_forward(1)')).some((p) => /cannot be shown as blocks/.test(p)))
  assert.ok(v({ extra: 1 }).some((p) => /unknown field "extra"/.test(p)))
  assert.ok(v({ hiddenWorlds: Array.from({ length: 6 }, () => ({ rows: ['SG'] })) }).some((p) => /at most 5/.test(p)))
})
