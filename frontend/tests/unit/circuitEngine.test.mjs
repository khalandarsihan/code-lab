import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MODEL, analyse, circuitProblems, solveCircuit } from '../../src/tasks/checkers/circuit/index.js'

// Hand calculations use the model's own numbers: battery internal resistance 0.2 ohm, LED 2.0 V + 10 ohm, bulb 15 ohm.
const RB = MODEL.batteryInternalOhms
const near = (actual, expected, tolerance, what = '') => assert.ok(Math.abs(actual - expected) <= tolerance, `${what} expected ${expected} but got ${actual}`)

const battery = (id, volts) => ({ id, type: 'battery', volts })
const res = (id, ohms) => ({ id, type: 'resistor', ohms })
const w = (a, b) => ({ a, b })
const loop = (parts, ...chain) => {
  // joins refs in a ring: chain = ['b1.+', 'r1.1', ...] pairs [x, y] joined by a wire
  return { parts, wires: chain.map(([a, b]) => w(a, b)) }
}

test('series resistors: I = V / (R1 + R2 + battery resistance), voltages share in proportion', () => {
  const c = loop([battery('battery1', 9), res('resistor1', 100), res('resistor2', 200)], ['battery1.+', 'resistor1.1'], ['resistor1.2', 'resistor2.1'], ['resistor2.2', 'battery1.-'])
  const r = solveCircuit(c)
  const I = 9 / (300 + RB)
  near(r.parts.resistor1.amps, I, 1e-9, 'current')
  near(r.parts.resistor2.amps, I, 1e-9)
  near(r.parts.resistor1.volts, 100 * I, 1e-6, 'V across 100')
  near(r.parts.resistor2.volts, 200 * I, 1e-6, 'V across 200')
  near(r.totalMa, I * 1000, 1e-6)
  assert.equal(r.short, false)
})

test('parallel resistors: each branch gets the full voltage; the currents add up', () => {
  const c = loop([battery('battery1', 9), res('resistor1', 100), res('resistor2', 100)],
    ['battery1.+', 'resistor1.1'], ['battery1.+', 'resistor2.1'], ['resistor1.2', 'battery1.-'], ['resistor2.2', 'battery1.-'])
  const r = solveCircuit(c)
  const total = 9 / (50 + RB)
  const V = 9 - RB * total
  near(r.totalMa, total * 1000, 1e-6, 'total')
  near(r.parts.resistor1.volts, V, 1e-6, 'branch voltage')
  near(r.parts.resistor1.amps, V / 100, 1e-9)
  near(r.parts.resistor2.amps, V / 100, 1e-9)
})

test('LED with a resistor: I = (V - 2) / (R + 10 + battery resistance); the LED lights', () => {
  const c = loop([battery('battery1', 4.5), res('resistor1', 220), { id: 'led1', type: 'led' }], ['battery1.+', 'resistor1.1'], ['resistor1.2', 'led1.a'], ['led1.k', 'battery1.-'])
  const r = solveCircuit(c)
  const I = (4.5 - MODEL.ledForwardVolts) / (220 + MODEL.ledDynamicOhms + RB)
  near(r.parts.led1.amps, I, 1e-9, 'LED current')
  near(r.parts.led1.volts, MODEL.ledForwardVolts + MODEL.ledDynamicOhms * I, 1e-6, 'LED voltage')
  assert.equal(r.parts.led1.state, 'bright') // 10.9 mA
  assert.deepEqual(r.burned, [])
  assert.equal(r.explain.find((e) => e.part === 'led1').code, 'led_bright')
  // 3 V and 220 ohm: 4.3 mA, lit but dim
  const dim = solveCircuit({ ...c, parts: [battery('battery1', 3), res('resistor1', 220), { id: 'led1', type: 'led' }] })
  assert.equal(dim.parts.led1.state, 'lit')
  near(dim.parts.led1.mA, (1 / (220 + 10 + RB)) * 1000, 1e-6)
})

test('LED without a resistor burns out and the explanation says why', () => {
  const c = loop([battery('battery1', 3), { id: 'led1', type: 'led' }], ['battery1.+', 'led1.a'], ['led1.k', 'battery1.-'])
  const r = solveCircuit(c)
  assert.equal(r.parts.led1.state, 'burned')
  near(r.parts.led1.peakMa, (1 / (10 + RB)) * 1000, 1e-6, 'the current it carried: 98 mA')
  assert.deepEqual(r.burned, ['led1'])
  const e = r.explain.find((x) => x.part === 'led1')
  assert.equal(e.code, 'led_burned')
  assert.match(e.text, /burned out! It carried 98 mA, but an LED can only take about 20 mA/)
  // a 9 V battery with a 220 ohm resistor is still too much: 30 mA
  const nine = solveCircuit(loop([battery('battery1', 9), res('resistor1', 220), { id: 'led1', type: 'led' }], ['battery1.+', 'resistor1.1'], ['resistor1.2', 'led1.a'], ['led1.k', 'battery1.-']))
  assert.equal(nine.parts.led1.state, 'burned')
  // ... and a 470 ohm one is fine: 14.5 mA
  const safe = solveCircuit(loop([battery('battery1', 9), res('resistor1', 470), { id: 'led1', type: 'led' }], ['battery1.+', 'resistor1.1'], ['resistor1.2', 'led1.a'], ['led1.k', 'battery1.-']))
  assert.equal(safe.parts.led1.state, 'bright')
  near(safe.parts.led1.mA, (7 / (470 + 10 + RB)) * 1000, 1e-6)
})

test('short circuit: flagged, finite, capped, never NaN', () => {
  const c = loop([battery('battery1', 9)], ['battery1.+', 'battery1.-'])
  const r = solveCircuit(c)
  assert.equal(r.short, true)
  assert.deepEqual(r.shortBatteries, ['battery1'])
  assert.ok(r.totalMa <= MODEL.shortCapAmps * 1000)
  for (const p of Object.values(r.parts)) for (const v of [p.volts, p.amps, p.mA]) assert.ok(Number.isFinite(v))
  assert.equal(r.explain[0].code, 'short')
  // a wire across the battery with an LED in series behind a resistor: still a short for the battery
  const c2 = loop([battery('battery1', 9), res('resistor1', 220)], ['battery1.+', 'resistor1.1'], ['resistor1.2', 'battery1.-'], ['battery1.+', 'battery1.-'])
  assert.equal(solveCircuit(c2).short, true)
})

test('open circuit: no current, the LED is off and says there is no complete loop', () => {
  const c = loop([battery('battery1', 4.5), res('resistor1', 220), { id: 'led1', type: 'led' }], ['battery1.+', 'resistor1.1'], ['resistor1.2', 'led1.a']) // the way back is missing
  const r = solveCircuit(c)
  assert.equal(r.parts.led1.state, 'off')
  near(r.totalMa, 0, 1e-6)
  assert.equal(r.explain.find((e) => e.part === 'led1').code, 'off_no_path')
})

test('two LEDs in series need about 4 V: off on 3 V, lit on 4.5 V', () => {
  const parts = (volts) => [battery('battery1', volts), res('resistor1', 220), { id: 'led1', type: 'led' }, { id: 'led2', type: 'led' }]
  const wires = [['battery1.+', 'resistor1.1'], ['resistor1.2', 'led1.a'], ['led1.k', 'led2.a'], ['led2.k', 'battery1.-']]
  const three = solveCircuit(loop(parts(3), ...wires))
  assert.equal(three.parts.led1.state, 'off')
  assert.equal(three.explain.find((e) => e.part === 'led1').code, 'off_low_voltage')
  const four = solveCircuit(loop(parts(4.5), ...wires))
  const I = (4.5 - 2 * MODEL.ledForwardVolts) / (220 + 2 * MODEL.ledDynamicOhms + RB)
  near(four.parts.led1.amps, I, 1e-9)
  near(four.parts.led2.amps, I, 1e-9)
  assert.equal(four.parts.led1.state, 'lit')
})

test('two LEDs in parallel: one shared resistor, or one resistor each', () => {
  const shared = solveCircuit(loop([battery('battery1', 4.5), res('resistor1', 220), { id: 'led1', type: 'led' }, { id: 'led2', type: 'led' }],
    ['battery1.+', 'resistor1.1'], ['resistor1.2', 'led1.a'], ['resistor1.2', 'led2.a'], ['led1.k', 'battery1.-'], ['led2.k', 'battery1.-']))
  const total = (4.5 - 2) / (220 + RB + MODEL.ledDynamicOhms / 2)
  near(shared.parts.resistor1.amps, total, 1e-9)
  near(shared.parts.led1.amps, total / 2, 1e-9)
  near(shared.parts.led2.amps, total / 2, 1e-9)
  const own = solveCircuit(loop([battery('battery1', 4.5), res('resistor1', 220), res('resistor2', 220), { id: 'led1', type: 'led' }, { id: 'led2', type: 'led' }],
    ['battery1.+', 'resistor1.1'], ['battery1.+', 'resistor2.1'], ['resistor1.2', 'led1.a'], ['resistor2.2', 'led2.a'], ['led1.k', 'battery1.-'], ['led2.k', 'battery1.-']))
  const branches = (4.5 - 2) / (230 + 2 * RB)
  near(own.parts.led1.amps, branches, 1e-9)
  near(own.parts.led2.amps, branches, 1e-9)
  assert.equal(own.parts.led1.state, 'bright')
})

test('switches and buttons: open stops the current, closed lets it through; the reason is named', () => {
  const c = loop([battery('battery1', 3), { id: 'switch1', type: 'switch', closed: false }, { id: 'buzzer1', type: 'buzzer' }],
    ['battery1.+', 'switch1.1'], ['switch1.2', 'buzzer1.1'], ['buzzer1.2', 'battery1.-'])
  const open = solveCircuit(c)
  assert.equal(open.parts.buzzer1.state, 'off')
  assert.equal(open.parts.switch1.state, 'open')
  assert.equal(open.explain.find((e) => e.part === 'buzzer1').text, 'Buzzer 1 is off because Switch 1 is open.')
  const closed = solveCircuit(c, { switch1: true })
  assert.equal(closed.parts.buzzer1.state, 'on')
  near(closed.parts.buzzer1.amps, 3 / (MODEL.buzzerOhms + MODEL.switchClosedOhms + RB), 1e-9)
  const button = loop([battery('battery1', 3), { id: 'button1', type: 'button' }, { id: 'buzzer1', type: 'buzzer' }], ['battery1.+', 'button1.1'], ['button1.2', 'buzzer1.1'], ['buzzer1.2', 'battery1.-'])
  assert.equal(solveCircuit(button).parts.buzzer1.state, 'off')
  assert.match(solveCircuit(button).explain.find((e) => e.part === 'buzzer1').text, /Push button 1 is not pressed/)
  assert.equal(solveCircuit(button, { button1: true }).parts.buzzer1.state, 'on')
})

test('an LED the wrong way round stays off and the explanation says so', () => {
  const c = loop([battery('battery1', 4.5), res('resistor1', 220), { id: 'led1', type: 'led' }], ['battery1.+', 'resistor1.1'], ['resistor1.2', 'led1.k'], ['led1.a', 'battery1.-'])
  const r = solveCircuit(c)
  assert.equal(r.parts.led1.state, 'off')
  assert.equal(r.explain.find((e) => e.part === 'led1').code, 'off_reversed')
})

test('bulbs: series shares the voltage (dim), parallel gives each the full voltage (bright), 9 V burns one out', () => {
  const series = solveCircuit(loop([battery('battery1', 3), { id: 'bulb1', type: 'bulb' }, { id: 'bulb2', type: 'bulb' }], ['battery1.+', 'bulb1.1'], ['bulb1.2', 'bulb2.1'], ['bulb2.2', 'battery1.-']))
  near(series.parts.bulb1.amps, 3 / (2 * MODEL.bulbOhms + RB), 1e-9)
  assert.equal(series.parts.bulb1.state, 'lit')
  assert.equal(series.parts.bulb2.state, 'lit')
  const parallel = solveCircuit(loop([battery('battery1', 3), { id: 'bulb1', type: 'bulb' }, { id: 'bulb2', type: 'bulb' }], ['battery1.+', 'bulb1.1'], ['battery1.+', 'bulb2.1'], ['bulb1.2', 'battery1.-'], ['bulb2.2', 'battery1.-']))
  const total = 3 / (MODEL.bulbOhms / 2 + RB)
  near(parallel.parts.bulb1.amps, total / 2, 1e-9)
  assert.equal(parallel.parts.bulb1.state, 'bright')
  assert.ok(parallel.parts.bulb1.amps > series.parts.bulb1.amps)
  const nine = solveCircuit(loop([battery('battery1', 9), { id: 'bulb1', type: 'bulb' }], ['battery1.+', 'bulb1.1'], ['bulb1.2', 'battery1.-']))
  assert.equal(nine.parts.bulb1.state, 'burned')
})

test('the light sensor: bright light = low resistance, dark = high; wired across an LED it makes a night light', () => {
  const night = (light) => solveCircuit(loop([battery('battery1', 4.5), res('resistor1', 330), { id: 'led1', type: 'led' }, { id: 'sensor1', type: 'sensor' }],
    ['battery1.+', 'resistor1.1'], ['resistor1.2', 'led1.a'], ['resistor1.2', 'sensor1.1'], ['led1.k', 'battery1.-'], ['sensor1.2', 'battery1.-']), { light })
  assert.equal(night(100).parts.led1.state, 'off') // bright room: the sensor lets the current by
  assert.notEqual(night(0).parts.led1.state, 'off') // dark: the LED lights
  assert.ok(night(0).parts.sensor1.ohms > 100000)
  near(night(100).parts.sensor1.ohms, MODEL.sensorBrightOhms, 1e-9)
})

test('a fuse blows above 500 mA and opens the circuit', () => {
  const c = loop([battery('battery1', 9), { id: 'fuse1', type: 'fuse' }, { id: 'bulb1', type: 'bulb' }, { id: 'bulb2', type: 'bulb' }], ['battery1.+', 'fuse1.1'], ['fuse1.2', 'bulb1.1'], ['fuse1.2', 'bulb2.1'], ['bulb1.2', 'battery1.-'], ['bulb2.2', 'battery1.-'])
  const r = solveCircuit(c)
  assert.equal(r.parts.fuse1.state, 'blown')
  near(r.totalMa, 0, 1e-6)
  assert.ok(r.explain.some((e) => e.code === 'fuse_blown'))
})

test('numeric stability: nothing connected, floating parts, opposing batteries, extreme values, no NaN', () => {
  const finiteAll = (r) => {
    for (const p of Object.values(r.parts)) for (const v of [p.volts, p.amps, p.mA]) assert.ok(Number.isFinite(v), `${p.id} ${v}`)
    assert.ok(Number.isFinite(r.totalMa))
  }
  finiteAll(solveCircuit({ parts: [], wires: [] }))
  finiteAll(solveCircuit({ parts: [battery('battery1', 9)], wires: [] }))
  const floating = solveCircuit({ parts: [battery('battery1', 9), res('resistor1', 100), { id: 'led1', type: 'led' }], wires: [{ a: 'resistor1.2', b: 'led1.a' }] })
  finiteAll(floating)
  assert.equal(floating.parts.led1.state, 'off')
  // two batteries pushing against each other: their difference drives a tiny current through their own resistance
  const opposing = solveCircuit(loop([battery('battery1', 9), battery('battery2', 9), res('resistor1', 1000)], ['battery1.+', 'battery2.+'], ['battery1.-', 'resistor1.1'], ['resistor1.2', 'battery2.-']))
  finiteAll(opposing)
  // huge and tiny resistors
  const extreme = solveCircuit(loop([battery('battery1', 9), res('resistor1', 100000), res('resistor2', 10)], ['battery1.+', 'resistor1.1'], ['resistor1.2', 'resistor2.1'], ['resistor2.2', 'battery1.-']))
  near(extreme.parts.resistor1.amps, 9 / (100010 + RB), 1e-10)
  // a second, separate loop with its own battery is solved on its own
  const two = solveCircuit({ parts: [battery('battery1', 3), res('resistor1', 100), battery('battery2', 9), res('resistor2', 300)], wires: [w('battery1.+', 'resistor1.1'), w('resistor1.2', 'battery1.-'), w('battery2.+', 'resistor2.1'), w('resistor2.2', 'battery2.-')] })
  near(two.parts.resistor1.amps, 3 / (100 + RB), 1e-9)
  near(two.parts.resistor2.amps, 9 / (300 + RB), 1e-9)
  // many parts in a long chain
  const parts = [battery('battery1', 9)]
  const wires = []
  let prev = 'battery1.+'
  for (let i = 1; i <= 30; i++) { parts.push(res(`resistor${i}`, 10)); wires.push(w(prev, `resistor${i}.1`)); prev = `resistor${i}.2` }
  wires.push(w(prev, 'battery1.-'))
  near(solveCircuit({ parts, wires }).parts.resistor1.amps, 9 / (300 + RB), 1e-9)
})

test('determinism: the same circuit and inputs give exactly the same result', () => {
  const c = loop([battery('battery1', 4.5), { id: 'switch1', type: 'switch' }, res('resistor1', 220), { id: 'led1', type: 'led' }], ['battery1.+', 'switch1.1'], ['switch1.2', 'resistor1.1'], ['resistor1.2', 'led1.a'], ['led1.k', 'battery1.-'])
  assert.equal(JSON.stringify(solveCircuit(c, { switch1: true })), JSON.stringify(solveCircuit(c, { switch1: true })))
})

test('fuzz: random wiring never throws and never gives NaN', () => {
  let seed = 99
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
  const kinds = [['resistor', 'resistor1'], ['led', 'led1'], ['bulb', 'bulb1'], ['buzzer', 'buzzer1'], ['switch', 'switch1'], ['sensor', 'sensor1'], ['fuse', 'fuse1'], ['button', 'button1']]
  for (let n = 0; n < 300; n++) {
    const parts = [battery('battery1', [3, 4.5, 9][Math.floor(rnd() * 3)])]
    if (rnd() < 0.3) parts.push(battery('battery2', 4.5))
    for (const [type, id] of kinds) if (rnd() < 0.6) parts.push(type === 'resistor' ? res(id, [10, 220, 100000][Math.floor(rnd() * 3)]) : { id, type })
    const refs = parts.flatMap((p) => (p.type === 'battery' ? [`${p.id}.+`, `${p.id}.-`] : p.type === 'led' ? [`${p.id}.a`, `${p.id}.k`] : [`${p.id}.1`, `${p.id}.2`]))
    const wires = []
    for (let i = 0; i < 2 + Math.floor(rnd() * 12); i++) { const a = refs[Math.floor(rnd() * refs.length)]; const b = refs[Math.floor(rnd() * refs.length)]; if (a !== b && !wires.some((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a))) wires.push(w(a, b)) }
    const c = { parts, wires }
    assert.deepEqual(circuitProblems(c), [])
    const r = solveCircuit(c, { switch1: rnd() < 0.5, button1: rnd() < 0.5, light: rnd() * 100 })
    for (const p of Object.values(r.parts)) for (const v of [p.volts, p.amps, p.mA]) assert.ok(Number.isFinite(v), JSON.stringify(c))
    assert.ok(Array.isArray(r.explain))
  }
})

test('circuitProblems refuses bad shapes and never throws', () => {
  for (const bad of [null, 1, {}, { parts: 1, wires: [] }, { parts: [{}], wires: [] }, { parts: [{ id: 'led1', type: 'led' }], wires: [{ a: 'led1.x', b: 'led1.a' }] }]) assert.ok(circuitProblems(bad).length > 0)
  assert.ok(circuitProblems({ parts: [{ id: 'battery1', type: 'battery', volts: 12 }], wires: [] }).some((p) => /volts/.test(p)))
  assert.ok(circuitProblems({ parts: [{ id: 'led1', type: 'led' }, { id: 'led1', type: 'led' }], wires: [] }).some((p) => /twice/.test(p)))
  assert.ok(circuitProblems({ parts: Array.from({ length: 41 }, (_, i) => ({ id: `led${i}`, type: 'led' })), wires: [] }).length > 0)
})

test('arrangement: series chains and parallel branches come from the wiring', () => {
  const series = analyse(loop([battery('battery1', 4.5), res('resistor1', 220), { id: 'led1', type: 'led' }], ['battery1.+', 'resistor1.1'], ['resistor1.2', 'led1.a'], ['led1.k', 'battery1.-']))
  assert.equal(series.seriesLedResistor, true)
  assert.equal(series.parallel('led'), 1)
  const parallel = analyse(loop([battery('battery1', 4.5), res('resistor1', 220), res('resistor2', 220), { id: 'led1', type: 'led' }, { id: 'led2', type: 'led' }],
    ['battery1.+', 'resistor1.1'], ['battery1.+', 'resistor2.1'], ['resistor1.2', 'led1.a'], ['resistor2.2', 'led2.a'], ['led1.k', 'battery1.-'], ['led2.k', 'battery1.-']))
  assert.equal(parallel.parallel('led'), 2)
  assert.equal(parallel.seriesLedResistor, true)
  const sharedResistor = analyse(loop([battery('battery1', 4.5), res('resistor1', 220), { id: 'led1', type: 'led' }, { id: 'led2', type: 'led' }],
    ['battery1.+', 'resistor1.1'], ['resistor1.2', 'led1.a'], ['resistor1.2', 'led2.a'], ['led1.k', 'battery1.-'], ['led2.k', 'battery1.-']))
  assert.equal(sharedResistor.parallel('led'), 2)
  assert.equal(sharedResistor.seriesLedResistor, false) // the resistor is in series with the pair, not with one LED
  const noResistor = analyse(loop([battery('battery1', 3), { id: 'led1', type: 'led' }], ['battery1.+', 'led1.a'], ['led1.k', 'battery1.-']))
  assert.equal(noResistor.seriesLedResistor, false)
})

test('no eval and no Function constructor in the circuit package', async () => {
  const { readdirSync, readFileSync } = await import('node:fs')
  const dir = new URL('../../src/tasks/checkers/circuit/', import.meta.url)
  for (const f of readdirSync(dir)) {
    const code = readFileSync(new URL(f, dir), 'utf8').replace(/\/\/.*$/gm, '')
    assert.ok(!/\beval\s*\(|new\s+Function|\bFunction\s*\(/.test(code), `${f}`)
  }
})

test('a wire across an LED bypasses it, and the explanation says so', () => {
  const c = loop([battery('battery1', 4.5), res('resistor1', 220), { id: 'led1', type: 'led' }], ['battery1.+', 'resistor1.1'], ['resistor1.2', 'led1.a'], ['led1.k', 'battery1.-'], ['led1.a', 'led1.k'])
  const r = solveCircuit(c)
  assert.equal(r.parts.led1.state, 'off')
  assert.equal(r.explain.find((e) => e.part === 'led1').code, 'off_bypassed')
  assert.equal(r.short, false) // the resistor still limits the current: this is not a short circuit
})
