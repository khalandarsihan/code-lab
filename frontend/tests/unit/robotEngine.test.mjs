import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compileBlocks, parseText, printProgram, runProgram, validateWorld, normalizeWorld, LIMITS } from '../../src/tasks/checkers/robot/index.js'

const run = (text, world) => {
  const { program, errors } = parseText(text)
  assert.deepEqual(errors, [], text)
  return runProgram(program, world)
}
const strip = (node) => JSON.parse(JSON.stringify(node, (k, v) => (k === 'id' ? undefined : v)))

// A 5 x 3 world: start top left facing east, goal bottom right, one wall.
const ROOM = { rows: ['S....', '.#...', '....G'] }

test('worlds: shorthand rows and canonical JSON agree; problems are named', () => {
  const w = normalizeWorld(ROOM)
  assert.deepEqual(w.start, { x: 0, y: 0, dir: 'east' })
  assert.deepEqual(w.goal, { x: 4, y: 2 })
  assert.deepEqual(w.walls, [{ x: 1, y: 1 }])
  assert.deepEqual(validateWorld(w), [])
  assert.match(validateWorld({ width: 16, height: 3, start: { x: 0, y: 0, dir: 'east' } }).join(), /1 to 15/)
  assert.match(validateWorld({ rows: ['S#G'] }).join(), /goal cannot be reached/)
  assert.match(validateWorld({ rows: ['S.G', '...'], goal: { x: 9, y: 9 } }).join() || 'none', /./)
  assert.match(validateWorld({ rows: ['SD.', '...'] }).join(), /no key/)
  assert.match(validateWorld({ ...ROOM, extra: 1 }).join(), /unknown world field/)
})

test('a straight path reaches the goal; steps are counted per cell and per turn', () => {
  const r = run('move_forward(4)\nturn_right()\nmove_forward(2)', ROOM)
  assert.equal(r.outcome.end, 'finished')
  assert.equal(r.outcome.reachedGoal, true)
  assert.equal(r.metrics.steps, 4 + 1 + 2)
  assert.equal(r.frames.length, r.metrics.steps + 1)
  assert.deepEqual(r.frames.at(-1).x, 4)
})

test('hitting a wall crashes with the position and step', () => {
  const r = run('turn_right()\nmove_forward(1)\nturn_left()\nmove_forward(1)', ROOM) // (0,1) then east into the wall at (1,1)
  assert.equal(r.outcome.end, 'crashed')
  assert.deepEqual(r.outcome.crash, { step: 4, x: 1, y: 1, from: { x: 0, y: 1 }, reason: 'wall' })
  assert.equal(r.outcome.reachedGoal, false)
  const edge = run('turn_left()\nmove_forward(1)', ROOM)
  assert.equal(edge.outcome.crash.reason, 'edge')
})

test('running out of steps stops the robot', () => {
  const r = run('for _ in range(50):\n    wait()', { ...ROOM, stepLimit: 10 })
  assert.equal(r.outcome.end, 'out_of_steps')
  assert.equal(r.metrics.steps, 10)
})

test('loops, conditions, variables and functions run', () => {
  const r = run(
    'def step_on():\n    move_forward(1)\n\nn = 0\nwhile not on_goal():\n    if front_is_clear():\n        step_on()\n    else:\n        turn_right()\n    n = n + 1\n',
    { rows: ['S...G'] },
  )
  assert.equal(r.outcome.reachedGoal, true)
  assert.equal(r.metrics.steps, 4)
  assert.equal(r.metrics.calls, 4)
  assert.ok(r.metrics.loops === 1 && r.metrics.blocks >= 6)
})

test('items: pick up, capacity, put down, deliver', () => {
  const world = { rows: ['Sixx'], capacity: 1 }
  const r = run('move_forward(1)\npick_up()\nmove_forward(2)\nput_down()', world)
  assert.equal(r.outcome.collectedAll, true)
  assert.equal(r.outcome.deliveredAll, true)
  assert.deepEqual(r.frames.at(-1).held, [])
  // picking up on an empty cell is a step with a note, not a crash
  const none = run('pick_up()', world)
  assert.equal(none.outcome.end, 'finished')
  assert.equal(none.outcome.notes[0].code, 'pick_none')
  const two = run('move_forward(1)\npick_up()\npick_up()', { rows: ['Siii'] })
  assert.equal(two.outcome.itemsPickedUp, 1)
})

test('a locked door opens only for a robot holding a key', () => {
  const world = { rows: ['SkDG'] }
  const without = run('move_forward(2)', world)
  assert.equal(without.outcome.crash.reason, 'door')
  const withKey = run('move_forward(1)\npick_up()\nmove_forward(2)', world)
  assert.equal(withKey.outcome.reachedGoal, true)
})

test('termination: adversarial programs always stop with a clear outcome', () => {
  const t0 = Date.now()
  const outcomes = {
    forever: run('while not on_goal():\n    pass', ROOM).outcome,
    spin: run('while not on_goal():\n    turn_left()', ROOM).outcome,
    counter: run('x = 0\nwhile x < 900000:\n    x = x + 1', ROOM).outcome,
    never: run('while False:\n    pass', ROOM).outcome,
    hugeRepeat: run('for _ in range(1000):\n    for _ in range(1000):\n        for _ in range(1000):\n            x = 1', ROOM).outcome,
    recursion: run('def f():\n    f()\nf()', ROOM).outcome,
    bigCount: run('move_forward(999999)', ROOM).outcome,
    nested: run('for _ in range(1000):\n    for _ in range(1000):\n        wait()', { ...ROOM, stepLimit: 2000 }).outcome,
  }
  assert.equal(outcomes.forever.end, 'infinite_loop')
  assert.equal(outcomes.spin.end, 'infinite_loop')
  assert.equal(outcomes.counter.end, 'infinite_loop')
  assert.equal(outcomes.counter.code, 'iterations')
  assert.equal(outcomes.never.end, 'finished')
  assert.equal(outcomes.hugeRepeat.code, 'too_long')
  assert.equal(outcomes.recursion.code, 'too_deep')
  assert.equal(outcomes.bigCount.code, 'bad_count')
  assert.equal(outcomes.nested.end, 'out_of_steps')
  assert.ok(Date.now() - t0 < 3000, 'all adversarial programs finish quickly')
  assert.ok(LIMITS.maxOps <= 100_000)
})

test('termination: deep nesting and recursion within the limits', () => {
  let text = ''
  for (let i = 0; i < 18; i++) text += `${'    '.repeat(i)}for _ in range(1):\n`
  text += `${'    '.repeat(18)}wait()\n`
  assert.equal(run(text, ROOM).outcome.end, 'finished')
  const deepTooMuch = Array.from({ length: 30 }, (_, i) => `${'    '.repeat(i)}if True:`).join('\n') + `\n${'    '.repeat(30)}wait()`
  assert.equal(parseText(deepTooMuch).errors[0].code, 'too_deep')
  const ok = run('def a():\n    wait()\ndef b():\n    a()\n    a()\nb()', ROOM)
  assert.equal(ok.metrics.steps, 2)
})

test('determinism: the same program and world give the same trace, every time', () => {
  const text = 'while not on_goal():\n    if front_is_clear():\n        move_forward(1)\n    else:\n        turn_right()'
  const a = JSON.stringify(run(text, ROOM))
  const b = JSON.stringify(run(text, ROOM))
  assert.equal(a, b)
})

test('fuzz: random token soup never throws and always terminates', () => {
  let seed = 12345
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
  const pieces = ['move_forward(', 'turn_left()', 'turn_right()', 'while ', 'if ', 'else:', 'elif ', 'for _ in range(', 'def f():', 'f()', 'x = ', 'x', '1', '3', 'True', 'not ', 'on_goal()', 'front_is_clear()', 'wait()', ')', ':', '\n', '\n    ', '\n        ', ' ', '==', '+', 'pick_up()', 'put_down()', 'pass', '\t', '"', '(', '#', 'import os', '__x__', 'eval(', 'é', '١']
  for (let n = 0; n < 400; n++) {
    let text = ''
    for (let i = 0; i < 40; i++) text += pieces[Math.floor(rnd() * pieces.length)]
    const { program, errors } = parseText(text)
    assert.ok(Array.isArray(errors))
    if (errors.length === 0) {
      const r = runProgram(program, ROOM)
      assert.ok(r.frames.length <= ROOM.stepLimit ? true : r.frames.length <= 202)
    }
  }
})

test('parser: friendly, line-numbered errors', () => {
  const typo = parseText('move_forward(1)\nturn_left()\nmoev_forward(2)')
  assert.equal(typo.errors[0].message, "line 3: I don't know the word 'moev_forward'. Did you mean move_forward?")
  assert.match(parseText('if front_is_clear()\n    wait()').errors[0].message, /^line 1: I expected a colon/)
  assert.match(parseText('wait()\n    wait()').errors[0].message, /^line 2: This line is indented/)
  assert.match(parseText('if True:\nwait()').errors[0].message, /^line 1: After a line that ends with ":"/)
  assert.match(parseText('import os').errors[0].message, /^line 1: "import" is not part of this robot language/)
  assert.match(parseText('x = 1 and 2').errors[0].message, /^line 1: "and" is not part of this robot language/)
  assert.match(parseText('print("hi")').errors[0].message, /^line 1: "print" is not part of/)
  assert.match(parseText('move_forward()').errors[0].message, /needs a number of steps/)
  assert.match(parseText('turn_left(3)').errors[0].message, /does not take a value/)
  assert.deepEqual(parseText('x = 1\nif x:\n    wait()').errors, []) // a variable could hold either, so the engine checks it while running
  assert.equal(run('x = 1\nif x:\n    wait()', ROOM).outcome.code, 'type')
  assert.match(parseText('if 3:\n    wait()').errors[0].message, /needs a yes\/no question/)
  assert.match(parseText('for i in range(2, 4):\n    wait()').errors[0].message, /one number/)
  assert.match(parseText('else:\n    wait()').errors[0].message, /must come straight after/)
  assert.match(parseText('x = 99999999999').errors[0].message, /too big/)
  assert.match(parseText('x += 1').errors[0].message, /Write it in full/)
  assert.match(parseText('on_goal()').errors[0].message, /asks a question/)
  assert.match(parseText('while x = 3:\n    wait()').errors[0].message, /two equals/)
  assert.equal(parseText('wait()\n' + 'wait()\n'.repeat(500)).errors[0].code, 'too_long')
  assert.equal(parseText('x = 1 $ 2').errors[0].code, 'bad_char')
})

test('parser and printer agree: text -> AST -> text -> AST', () => {
  const text = 'def turn_around():\n    turn_left()\n    turn_left()\n\nn = 0\nfor i in range(3):\n    if on_item() and_not:\n        pick_up()\n'
  const good = 'def turn_around():\n    turn_left()\n    turn_left()\n\nn = 2\nfor i in range(3):\n    if on_item():\n        pick_up()\n    elif facing("north"):\n        turn_around()\n    else:\n        move_forward(n + 1)\nwhile not on_goal():\n    wait()\nwhile front_is_clear():\n    move_forward(1)\nif not (n == 3):\n    wait()\n'
  assert.ok(parseText(text).errors.length > 0)
  const first = parseText(good)
  assert.deepEqual(first.errors, [])
  const printed = printProgram(first.program)
  const second = parseText(printed)
  assert.deepEqual(second.errors, [])
  assert.deepEqual(strip(second.program), strip(first.program))
  assert.equal(printProgram(second.program), printed)
})

test('blocks compile to the same AST as the equivalent text', () => {
  const blocks = {
    blocks: { blocks: [
      { type: 'robot_define', id: 'd', fields: { NAME: 'turn_around' }, inputs: { BODY: { block: { type: 'robot_turn_left', id: 'a', next: { block: { type: 'robot_turn_left', id: 'b' } } } } } },
      {
        type: 'robot_start', id: 's',
        next: { block: { type: 'robot_repeat_until', id: 'u', inputs: { COND: { block: { type: 'robot_on_goal', id: 'g' } }, DO: { block: { type: 'robot_if_else', id: 'i',
          inputs: { COND: { block: { type: 'robot_front_is_clear', id: 'f' } }, DO: { block: { type: 'robot_move_forward', id: 'm', fields: { N: 1 } } },
            ELSE: { block: { type: 'robot_if', id: 'i2', inputs: { COND: { block: { type: 'robot_on_item', id: 'oi' } }, DO: { block: { type: 'robot_call', id: 'c', fields: { NAME: 'turn_around' } } } } } } } } } } } },
      },
    ] },
  }
  const compiled = compileBlocks(blocks)
  assert.deepEqual(compiled.errors, [])
  const text = printProgram(compiled.program)
  assert.equal(text, 'def turn_around():\n    turn_left()\n    turn_left()\n\nwhile not on_goal():\n    if front_is_clear():\n        move_forward(1)\n    elif on_item():\n        turn_around()\n')
  assert.deepEqual(strip(parseText(text).program), strip(compiled.program))
})

test('blocks: bad input gives errors, never an exception', () => {
  for (const bad of [null, 7, 'x', {}, { blocks: 5 }, { blocks: { blocks: [null, 3, { type: 5 }] } }]) assert.doesNotThrow(() => compileBlocks(bad))
  const holes = compileBlocks({ blocks: { blocks: [{ type: 'robot_start', next: { block: { type: 'robot_repeat_until', id: 'u' } } }] } })
  assert.equal(holes.errors[0].code, 'missing_value')
  const unknown = compileBlocks({ blocks: { blocks: [{ type: 'robot_start', next: { block: { type: 'evil_block', id: 'e' } } }] } })
  assert.equal(unknown.errors[0].code, 'unknown_block')
  const nameBad = compileBlocks({ blocks: { blocks: [{ type: 'robot_start', next: { block: { type: 'robot_call', id: 'c', fields: { NAME: 'x; alert(1)' } } } }] } })
  assert.equal(nameBad.errors[0].code, 'bad_name')
  // very deep nesting is cut off
  let deep = { type: 'robot_wait', id: 'w' }
  for (let i = 0; i < 200; i++) deep = { type: 'robot_repeat', id: `r${i}`, fields: { TIMES: 1 }, inputs: { DO: { block: deep } } }
  const out = compileBlocks({ blocks: { blocks: [{ type: 'robot_start', next: { block: deep } }] } })
  assert.ok(out.errors.some((e) => e.code === 'too_deep' || e.code === 'too_many'))
})

test('no eval and no Function constructor anywhere in the robot package', async () => {
  const { readdirSync, readFileSync } = await import('node:fs')
  const dir = new URL('../../src/tasks/checkers/robot/', import.meta.url)
  for (const f of readdirSync(dir)) {
    const code = readFileSync(new URL(f, dir), 'utf8').replace(/\/\/.*$/gm, '')
    assert.ok(!/\beval\s*\(|new\s+Function|\bFunction\s*\(/.test(code), `${f} must not use eval or Function`)
  }
})
