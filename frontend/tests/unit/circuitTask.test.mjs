import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkTask, emptyAnswer, hasAnswer, publicSpec, secretTexts, validateTask } from '../../src/tasks/checkers/index.js'
import { FIXTURES } from './taskFixtures.mjs'

const battery = (volts = 4.5) => ({ id: 'battery1', type: 'battery', volts })
const wire = (a, b) => ({ a, b })
const loopOf = (parts, joins) => ({ parts, wires: joins.map(([a, b]) => wire(a, b)) })
const base = (extra) => ({ parts: { battery: 1, resistor: 2, led: 2, switch: 1, button: 1, buzzer: 1, bulb: 2, sensor: 1 }, ...extra })
const run = (spec, answer) => checkTask('circuit', spec, answer)

// a single LED with its resistor
const ledCircuit = (ohms = 220, volts = 4.5) => loopOf([battery(volts), { id: 'resistor1', type: 'resistor', ohms }, { id: 'led1', type: 'led' }], [['battery1.+', 'resistor1.1'], ['resistor1.2', 'led1.a'], ['led1.k', 'battery1.-']])

test('rule "LED lit and not burned out": a resistor keeps it safe, no resistor burns it', () => {
  const spec = base({ states: [{ label: 'On', expect: [{ part: 'led', state: 'on' }] }] })
  assert.equal(run(spec, ledCircuit()).passed, true)
  const bare = loopOf([battery(3), { id: 'led1', type: 'led' }], [['battery1.+', 'led1.a'], ['led1.k', 'battery1.-']])
  const res = run(spec, bare)
  assert.equal(res.passed, false)
  assert.equal(res.details.states[0].items.find((i) => i.code === 'none_burned').ok, false) // burned out, though it "lit" for a moment
  assert.deepEqual(res.details.states[0].burned, ['led1'])
})

test('rule "buzzer on only while the button is pressed": a table of two situations', () => {
  const spec = base({
    states: [
      { label: 'Button pressed', inputs: { button1: true }, expect: [{ part: 'buzzer', state: 'on' }] },
      { label: 'Button released', inputs: { button1: false }, expect: [{ part: 'buzzer', state: 'on', max: 0 }] },
    ],
  })
  const good = loopOf([battery(3), { id: 'button1', type: 'button' }, { id: 'buzzer1', type: 'buzzer' }], [['battery1.+', 'button1.1'], ['button1.2', 'buzzer1.1'], ['buzzer1.2', 'battery1.-']])
  assert.equal(run(spec, good).passed, true)
  const always = loopOf([battery(3), { id: 'button1', type: 'button' }, { id: 'buzzer1', type: 'buzzer' }], [['battery1.+', 'buzzer1.1'], ['buzzer1.2', 'battery1.-']])
  const res = run(spec, always)
  assert.equal(res.passed, false)
  assert.deepEqual(res.details.states.map((s) => s.ok), [true, false]) // sounds when pressed, but also when not
  assert.ok(res.score > 0 && res.score < 1)
  // a button that is not in the circuit at all
  const none = run(spec, loopOf([battery(3), { id: 'buzzer1', type: 'buzzer' }], [['battery1.+', 'buzzer1.1'], ['buzzer1.2', 'battery1.-']]))
  assert.equal(none.details.states[0].items[0].code, 'missing_part')
})

test('rule "both LEDs lit" and "LED brightness within a range (by current)"', () => {
  const both = base({ states: [{ label: 'On', expect: [{ part: 'led', state: 'on', min: 2 }, { metric: 'ledMa', min: 5, max: 15 }] }] })
  const parallel = loopOf([battery(4.5), { id: 'resistor1', type: 'resistor', ohms: 220 }, { id: 'resistor2', type: 'resistor', ohms: 220 }, { id: 'led1', type: 'led' }, { id: 'led2', type: 'led' }],
    [['battery1.+', 'resistor1.1'], ['battery1.+', 'resistor2.1'], ['resistor1.2', 'led1.a'], ['resistor2.2', 'led2.a'], ['led1.k', 'battery1.-'], ['led2.k', 'battery1.-']])
  assert.equal(run(both, parallel).passed, true) // 10.8 mA each
  assert.equal(run(both, ledCircuit()).passed, false) // only one LED
  const series = loopOf([battery(4.5), { id: 'resistor1', type: 'resistor', ohms: 220 }, { id: 'led1', type: 'led' }, { id: 'led2', type: 'led' }], [['battery1.+', 'resistor1.1'], ['resistor1.2', 'led1.a'], ['led1.k', 'led2.a'], ['led2.k', 'battery1.-']])
  const dimmer = run(both, series) // lit, 2 mA: lit but below the range
  assert.equal(dimmer.details.states[0].items[0].ok, true)
  assert.equal(dimmer.details.states[0].items[1].ok, false)
  const tooBright = base({ states: [{ label: 'On', expect: [{ part: 'led', state: 'on' }, { metric: 'ledMa', max: 8 }] }] })
  assert.equal(run(tooBright, ledCircuit(100, 4.5)).passed, false) // 22 mA burns it, and 100 ohm is too little anyway
  assert.equal(run(tooBright, ledCircuit(470, 4.5)).passed, true) // 5.3 mA is within the 8 mA limit
})

test('rule "total current below X mA"', () => {
  const spec = base({ states: [{ label: 'On', expect: [{ part: 'led', state: 'on' }, { metric: 'totalMa', max: 6 }] }] })
  assert.equal(run(spec, ledCircuit(470, 4.5)).passed, true) // 5.2 mA
  assert.equal(run(spec, ledCircuit(220, 4.5)).passed, false) // 10.9 mA
})

test('rule "uses at least one resistor in series with the LED" and "parallel branches count"', () => {
  const spec = base({ states: [{ label: 'On', expect: [{ part: 'led', state: 'on', min: 2 }] }], rules: [{ rule: 'parallel', type: 'led', min: 2 }, { rule: 'resistorInSeriesWithLed' }] })
  const shared = loopOf([battery(4.5), { id: 'resistor1', type: 'resistor', ohms: 220 }, { id: 'led1', type: 'led' }, { id: 'led2', type: 'led' }], [['battery1.+', 'resistor1.1'], ['resistor1.2', 'led1.a'], ['resistor1.2', 'led2.a'], ['led1.k', 'battery1.-'], ['led2.k', 'battery1.-']])
  const res = run(spec, shared)
  assert.equal(res.details.rules.find((r) => r.rule === 'parallel').ok, true)
  assert.equal(res.details.rules.find((r) => r.rule === 'resistorInSeriesWithLed').ok, false) // one resistor for the pair is not "in series with the LED"
  assert.equal(res.passed, false)
  const own = loopOf([battery(4.5), { id: 'resistor1', type: 'resistor', ohms: 220 }, { id: 'resistor2', type: 'resistor', ohms: 220 }, { id: 'led1', type: 'led' }, { id: 'led2', type: 'led' }],
    [['battery1.+', 'resistor1.1'], ['battery1.+', 'resistor2.1'], ['resistor1.2', 'led1.a'], ['resistor2.2', 'led2.a'], ['led1.k', 'battery1.-'], ['led2.k', 'battery1.-']])
  assert.equal(run(spec, own).passed, true)
  const uses = base({ states: [{ label: 'On', expect: [{ part: 'led', state: 'on' }] }], rules: [{ rule: 'uses', type: 'sensor' }] })
  assert.equal(run(uses, ledCircuit()).details.rules[0].ok, false)
})

test('rule "no short circuit": a short is never a pass, whatever else is true', () => {
  const spec = base({ states: [{ label: 'On', expect: [{ part: 'led', state: 'on' }] }] })
  const shorted = { parts: ledCircuit().parts, wires: [...ledCircuit().wires, wire('battery1.+', 'battery1.-')] }
  const res = run(spec, shorted)
  assert.equal(res.passed, false)
  assert.equal(res.details.states[0].items.find((i) => i.code === 'no_short').ok, false)
})

test('fixed parts cannot be changed or removed, and the part counts are limits', () => {
  const spec = base({ fixed: [battery(9)], batteryVolts: [3, 4.5, 9], states: [{ label: 'On', expect: [{ part: 'led', state: 'on' }] }] })
  assert.equal(run(spec, ledCircuit(470, 9)).passed, true)
  assert.equal(run(spec, ledCircuit(470, 4.5)).details.stage, 'invalid') // the 9 V battery was swapped
  const tooMany = { parts: [battery(9), { id: 'led1', type: 'led' }, { id: 'led2', type: 'led' }, { id: 'led3', type: 'led' }], wires: [] }
  assert.match(run(spec, tooMany).details.problems[0], /at most 2 LEDs/)
  assert.match(run(base({ batteryVolts: [3, 4.5], states: spec.states }), ledCircuit(470, 9)).details.problems[0], /volts/)
})

test('the public spec has the parts and the situations, never what must be true; starter circuits travel', () => {
  const f = FIXTURES.circuit
  const pub = publicSpec('circuit', f.spec)
  assert.deepEqual(pub.situations, [{ label: 'Switch open', inputs: { switch1: false } }, { label: 'Switch closed', inputs: { switch1: true } }])
  assert.equal(JSON.stringify(pub).includes('expect'), false)
  assert.equal(secretTexts('circuit', f.spec).length, 4 + 1)
  for (const secret of secretTexts('circuit', f.spec)) assert.equal(JSON.stringify(pub).includes(secret), false)
  const withStarter = { ...f.spec, starter: { parts: [battery(4.5), { id: 'led1', type: 'led' }], wires: [wire('battery1.+', 'led1.a'), wire('led1.k', 'battery1.-')] } }
  assert.equal(validateTask('circuit', withStarter, f.solution).filter((p) => !/empty answer/.test(p)).length, 0)
  assert.deepEqual(emptyAnswer('circuit', publicSpec('circuit', withStarter)).parts.map((p) => p.id), ['battery1', 'led1'])
  assert.equal(hasAnswer('circuit', withStarter, emptyAnswer('circuit', withStarter)), false)
})

test('the schema finds the usual authoring mistakes', () => {
  const f = FIXTURES.circuit
  const v = (patch, solution = f.solution) => validateTask('circuit', { ...f.spec, ...patch }, solution)
  assert.ok(v({ states: [] }).some((p) => /1 to 8 situations/.test(p)))
  assert.ok(v({ states: [{ label: 'x', expect: [{ part: 'led', state: 'glowing' }] }] }).some((p) => /cannot be "glowing"/.test(p)))
  assert.ok(v({ states: [{ label: 'x', inputs: { switch9: true }, expect: [{ part: 'led', state: 'on' }] }] }).some((p) => /no such part/.test(p)))
  assert.ok(v({ rules: [{ rule: 'magic' }] }).some((p) => /must be one of/.test(p)))
  assert.ok(v({ parts: { led: 99 } }).some((p) => /whole number from 0 to 12/.test(p)))
  assert.ok(v({ batteryVolts: [12] }).some((p) => /can only use/.test(p)))
  assert.ok(v({}, { parts: f.solution.parts, wires: [] }).some((p) => /does not pass/.test(p)))
  assert.ok(v({}, { parts: [], wires: [] }).some((p) => /no such part/.test(p)))
  assert.ok(v({ extra: 1 }).some((p) => /unknown field "extra"/.test(p)))
  assert.ok(v({ starter: f.solution }).some((p) => /empty answer passes/.test(p)))
})

test('hostile circuits are a failed answer, never an exception', () => {
  const f = FIXTURES.circuit
  const wires = Array.from({ length: 500 }, () => wire('battery1.+', 'battery1.-'))
  for (const bad of [{ parts: [{ id: '__proto__', type: 'led' }], wires: [] }, { parts: f.solution.parts, wires }, { parts: [{ id: 'led1', type: 'led', x: Infinity }], wires: [] }, { parts: Array.from({ length: 60 }, (_, i) => ({ id: `led${i}`, type: 'led' })), wires: [] }]) {
    const res = run(f.spec, bad)
    assert.equal(res.passed, false)
  }
})
